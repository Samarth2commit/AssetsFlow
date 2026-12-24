import { Prisma } from '@prisma/client';
import prisma from '../config/db.js';
import { ApiError } from '../utils/apiError.js';
import { assetHealth, isRecentRepair } from './assetHealth.js';
import { OPEN_ALLOCATION, overdueCutoff } from './assetState.js';

/**
 * Every figure is worked out in PostgreSQL. The screen, the records behind a chart and the
 * exports all read the rows returned here, so they cannot disagree.
 */

const { sql, raw, join, empty } = Prisma;
const OUT_OF_SERVICE = ['LOST', 'RETIRED', 'DISPOSED'];
const RECORD_LIMIT = 200;
export const RULES = { idleDays: 30, repairs: 3, warrantyDays: 60, lifeDays: 180, serviceDays: 90 };

const todayIn = (tz) => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date());
const shift = (date, days) => new Date(new Date(date).getTime() + days * 86_400_000).toISOString().slice(0, 10);

/** Dates, scope and time zone for one request. A Department Head is held to their own department. */
const contextFor = (user, query) => {
  if (!['ADMIN', 'ASSET_MANAGER', 'DEPARTMENT_HEAD'].includes(user.role)) throw new ApiError(403, 'Reports are for managers and department heads');
  const tz = query.tz ?? 'UTC';
  const today = todayIn(tz);
  const to = query.to && query.to < today ? query.to : today;
  const from = query.from ?? shift(to, -364);
  if (from > to) throw new ApiError(400, 'The start date is in the future');
  return { tz, today, from, to, departmentId: user.role === 'DEPARTMENT_HEAD' ? user.departmentId ?? '' : query.departmentId, categoryId: query.categoryId };
};

// Timestamps are stored in UTC without a zone. Days, weekdays and hours are the reader's.
const local = (ctx, column) => sql`(${raw(column)} AT TIME ZONE 'UTC' AT TIME ZONE ${ctx.tz}::text)`;
const day = (ctx, column) => sql`${local(ctx, column)}::date`;
const period = (ctx) => sql`daterange(${ctx.from}::text::date, ${ctx.to}::text::date, '[]')`;
const inPeriod = (ctx, column) => sql`${period(ctx)} @> ${day(ctx, column)}`;
const oneOf = (values) => join(values);

const departmentIs = (ctx, column) => {
  if (ctx.departmentId === undefined) return empty;
  return ctx.departmentId === 'none' ? sql`AND ${raw(column)} IS NULL` : sql`AND ${raw(column)} = ${ctx.departmentId}`;
};
const categoryIs = (ctx) => (ctx.categoryId ? sql`AND a."categoryId" = ${ctx.categoryId}` : empty);
const assetScope = (ctx) => sql`a."deletedAt" IS NULL ${departmentIs(ctx, 'a."departmentId"')} ${categoryIs(ctx)}`;

/** The last day of an allocation: today while it is open */
const allocationEnd = (ctx) => sql`CASE WHEN l."returnedDate" IS NOT NULL THEN ${day(ctx, 'l."returnedDate"')}
  WHEN l.status::text IN (${oneOf(OPEN_ALLOCATION)}) THEN ${ctx.today}::text::date ELSE ${day(ctx, 'l."updatedAt"')} END`;
const allocationDays = (ctx) => sql`daterange(${day(ctx, 'l."allocatedDate"')}, greatest(${allocationEnd(ctx)}, ${day(ctx, 'l."allocatedDate"')}), '[]')`;

/** svc: each asset with the days it was in service. used: the days it was allocated, overlaps merged. */
const usageTables = (ctx) => sql`
  svc AS (
    SELECT a.id, a."assetTag", a.name, a.status::text AS status, a."departmentId", d.name AS department, c.name AS category,
      daterange(${day(ctx, 'a."createdAt"')}, greatest(${day(ctx, 'a."createdAt"')},
        CASE WHEN a.status::text IN (${oneOf(OUT_OF_SERVICE)}) THEN coalesce(${day(ctx, 'h."createdAt"')}, ${day(ctx, 'a."updatedAt"')})
        ELSE ${ctx.today}::text::date END), '[]') AS service
    FROM assets a
    JOIN categories c ON c.id = a."categoryId"
    LEFT JOIN departments d ON d.id = a."departmentId"
    LEFT JOIN LATERAL (
      SELECT s."createdAt" FROM asset_status_histories s
      WHERE s."assetId" = a.id AND s."toStatus" IN (${oneOf(OUT_OF_SERVICE)}) AND coalesce(s."fromStatus", '') NOT IN (${oneOf(OUT_OF_SERVICE)})
      ORDER BY s."createdAt" DESC LIMIT 1) h ON true
    WHERE ${assetScope(ctx)}),
  used AS (
    SELECT l."assetId", range_agg(${allocationDays(ctx)}) AS days
    FROM allocations l JOIN svc ON svc.id = l."assetId" WHERE l."deletedAt" IS NULL GROUP BY 1)`;

const serviceDays = (range) => sql`coalesce(upper(svc.service * ${range}) - lower(svc.service * ${range}), 0)`;
const usedDays = (range) => sql`coalesce((SELECT sum(upper(r) - lower(r)) FROM unnest(used.days * datemultirange(svc.service * ${range})) r), 0)`;
const share = (used, service) => (service ? Math.round((used / service) * 1000) / 1000 : null);
const withShare = (rows) => rows.map((r) => ({ ...r, utilization: share(r.usedDays, r.serviceDays) }));

const unitFor = ({ from, to }) => {
  const days = (new Date(to) - new Date(from)) / 86_400_000 + 1;
  if (days <= 31) return 'day';
  return days <= 100 ? 'week' : 'month';
};

const utilizationOverTime = async (ctx) => withShare(await prisma.$queryRaw`
  WITH ${usageTables(ctx)},
  b AS (
    SELECT daterange(s::date, (s + ${`1 ${unitFor(ctx)}`}::text::interval)::date) * ${period(ctx)} AS span
    FROM generate_series(date_trunc(${unitFor(ctx)}::text, ${ctx.from}::text::timestamp), ${ctx.to}::text::timestamp, ${`1 ${unitFor(ctx)}`}::text::interval) s)
  SELECT to_char(lower(b.span), 'YYYY-MM-DD') AS "from", to_char(upper(b.span) - 1, 'YYYY-MM-DD') AS "to",
    coalesce(sum(${usedDays(sql`b.span`)}), 0)::int AS "usedDays", coalesce(sum(${serviceDays(sql`b.span`)}), 0)::int AS "serviceDays"
  FROM b LEFT JOIN svc ON true LEFT JOIN used ON used."assetId" = svc.id
  GROUP BY b.span ORDER BY b.span`);

const utilizationByDepartment = async (ctx) => withShare(await prisma.$queryRaw`
  WITH ${usageTables(ctx)}
  SELECT svc."departmentId" AS id, coalesce(svc.department, 'No department') AS department, count(*)::int AS assets,
    sum(${usedDays(period(ctx))})::int AS "usedDays", sum(${serviceDays(period(ctx))})::int AS "serviceDays"
  FROM svc LEFT JOIN used ON used."assetId" = svc.id
  WHERE svc.service && ${period(ctx)}
  GROUP BY 1, 2 ORDER BY sum(${usedDays(period(ctx))}) / sum(${serviceDays(period(ctx))}) DESC, 2`);

const assetUsage = async (ctx) => withShare(await prisma.$queryRaw`
  WITH ${usageTables(ctx)}
  SELECT svc.id, svc."assetTag", svc.name, svc.category, coalesce(svc.department, 'No department') AS department, svc.status,
    ${usedDays(period(ctx))}::int AS "usedDays", ${serviceDays(period(ctx))}::int AS "serviceDays",
    (SELECT count(*)::int FROM allocations l WHERE l."assetId" = svc.id AND l."deletedAt" IS NULL AND ${allocationDays(ctx)} && ${period(ctx)}) AS allocations
  FROM svc LEFT JOIN used ON used."assetId" = svc.id
  WHERE svc.service && ${period(ctx)}
  ORDER BY 7 DESC, 2`);

/** Available today and untouched for a while. The last use is an allocation or a booking. */
const idleAssets = (ctx) => prisma.$queryRaw`
  WITH ${usageTables(ctx)},
  last AS (
    SELECT svc.*, greatest(
      (SELECT upper(used.days) - 1),
      (SELECT max(${day(ctx, 'b."endDateTime"')}) FROM bookings b JOIN resources r ON r.id = b."resourceId"
        WHERE r."assetId" = svc.id AND b.status <> 'CANCELLED' AND b."startDateTime" <= now() AT TIME ZONE 'UTC')) AS at
    FROM svc LEFT JOIN used ON used."assetId" = svc.id WHERE svc.status = 'AVAILABLE')
  SELECT id, "assetTag", name, category, coalesce(department, 'No department') AS department, to_char(at, 'YYYY-MM-DD') AS "lastUsed",
    (${ctx.today}::text::date - coalesce(at, lower(service)))::int AS "idleDays"
  FROM last WHERE ${ctx.today}::text::date - coalesce(at, lower(service)) >= ${RULES.idleDays}::int
  ORDER BY 7 DESC, 2`;

const daysToFix = sql`round(avg(extract(epoch FROM m."completedAt" - m."createdAt") / 86400) FILTER (WHERE m.status = 'RESOLVED'), 1)::float8 AS "daysToFix"`;
// A ticket with a due date is a planned service, not a repair
const repairScope = (ctx) => sql`${assetScope(ctx)} AND m.status <> 'REJECTED' AND m."dueDate" IS NULL AND ${inPeriod(ctx, 'm."createdAt"')}`;

const repairsByAsset = (ctx) => prisma.$queryRaw`
  SELECT a.id, a."assetTag", a.name, c.name AS category, count(*)::int AS repairs,
    (count(*) FILTER (WHERE m.status = 'RESOLVED'))::int AS finished, ${daysToFix}, sum(m."repairCost")::float8 AS cost
  FROM maintenance_requests m JOIN assets a ON a.id = m."assetId" JOIN categories c ON c.id = a."categoryId"
  WHERE ${repairScope(ctx)} GROUP BY a.id, c.name ORDER BY 5 DESC, 2`;

const repairsByCategory = async (ctx) => (await prisma.$queryRaw`
  SELECT c.id, c.name AS category, (SELECT count(*)::int FROM assets a WHERE a."categoryId" = c.id AND ${assetScope(ctx)}) AS assets,
    count(*)::int AS repairs, (count(*) FILTER (WHERE m.status = 'RESOLVED'))::int AS finished, ${daysToFix}
  FROM maintenance_requests m JOIN assets a ON a.id = m."assetId" JOIN categories c ON c.id = a."categoryId"
  WHERE ${repairScope(ctx)} GROUP BY c.id ORDER BY 4 DESC, 2`).map((r) => ({ ...r, perAsset: Math.round((r.repairs / r.assets) * 100) / 100 }));

const attention = async (ctx) => {
  const rows = await prisma.$queryRaw`
    WITH s AS (
      SELECT a.id, a."assetTag", a.name, c.name AS category, coalesce(d.name, 'No department') AS department, a.condition::text AS condition,
        a."warrantyExpiry"::date - ${ctx.today}::text::date AS warranty,
        CASE WHEN c."depreciationYears" > 0 THEN (a."acquisitionDate" + make_interval(years => c."depreciationYears"))::date END AS life,
        (SELECT count(*)::int FROM maintenance_requests m WHERE m."assetId" = a.id AND m.status <> 'REJECTED' AND m."dueDate" IS NULL
          AND ${day(ctx, 'm."createdAt"')} > ${ctx.today}::text::date - 365) AS repairs
      FROM assets a JOIN categories c ON c.id = a."categoryId" LEFT JOIN departments d ON d.id = a."departmentId"
      WHERE ${assetScope(ctx)} AND a.status::text NOT IN (${oneOf(OUT_OF_SERVICE)}))
    SELECT id, "assetTag", name, category, department, condition, repairs, warranty::int AS warranty,
      to_char(life, 'YYYY-MM-DD') AS "endOfLife", (life - ${ctx.today}::text::date)::int AS "lifeLeft"
    FROM s
    WHERE condition IN ('POOR', 'DAMAGED') OR repairs >= ${RULES.repairs}::int
      OR warranty BETWEEN 0 AND ${RULES.warrantyDays}::int OR life <= ${ctx.today}::text::date + ${RULES.lifeDays}::int
    ORDER BY life NULLS LAST, "assetTag"`;
  return rows.map(({ condition, warranty, lifeLeft, repairs, ...r }) => {
    const service = [
      ['POOR', 'DAMAGED'].includes(condition) && `Condition is ${condition.toLowerCase()}`,
      repairs >= RULES.repairs && `${repairs} repairs in 12 months`,
      warranty !== null && warranty >= 0 && warranty <= RULES.warrantyDays && `Warranty ends in ${warranty} days`,
    ].filter(Boolean);
    const retire = lifeLeft !== null && lifeLeft <= RULES.lifeDays;
    return {
      ...r,
      need: [service.length && 'Service', retire && 'Retirement'].filter(Boolean).join(' and '),
      reasons: [...service, retire && (lifeLeft < 0 ? 'Past its expected life' : `Expected life ends in ${lifeLeft} days`)].filter(Boolean).join('; '),
    };
  });
};

/** One row for each asset a schedule covers */
const upcomingService = (ctx) => prisma.$queryRaw`
  SELECT a.id, s.id AS "scheduleId", to_char(s."nextDueDate", 'YYYY-MM-DD') AS due, s.title AS service, a."assetTag", a.name, c.name AS category,
    coalesce(d.name, 'No department') AS department, initcap(s.priority::text) AS priority
  FROM maintenance_schedules s JOIN assets a ON a.id = s."assetId" OR a."categoryId" = s."categoryId"
  JOIN categories c ON c.id = a."categoryId" LEFT JOIN departments d ON d.id = a."departmentId"
  WHERE s."isActive" AND s."nextDueDate" <= ${ctx.today}::text::date + ${RULES.serviceDays}::int
    AND ${assetScope(ctx)} AND a.status::text NOT IN (${oneOf(OUT_OF_SERVICE)})
  ORDER BY s."nextDueDate", s.title, a."assetTag"`;

const healthScores = async (ctx) => {
  const assets = await prisma.asset.findMany({
    where: {
      deletedAt: null, status: { notIn: OUT_OF_SERVICE }, categoryId: ctx.categoryId,
      departmentId: ctx.departmentId === 'none' ? null : ctx.departmentId,
    },
    select: {
      id: true, assetTag: true, name: true, status: true, condition: true, acquisitionDate: true, warrantyExpiry: true,
      category: { select: { name: true, depreciationYears: true } }, department: { select: { name: true } },
      maintenanceRequests: { where: { status: { not: 'REJECTED' }, dueDate: null }, select: { priority: true, createdAt: true } },
    },
  });
  return assets.map(({ category, department, maintenanceRequests, ...a }) => {
    const { score, suggestion, reasons, missing } = assetHealth({ ...a, lifeYears: category.depreciationYears, repairs: maintenanceRequests.filter(isRecentRepair()) });
    return {
      id: a.id, assetTag: a.assetTag, name: a.name, category: category.name, department: department?.name ?? 'No department',
      score, suggestion, reasons: reasons.map((r) => r.reason).join('; '), missing: missing.join('; '),
    };
  }).filter((r) => r.suggestion !== 'Healthy').sort((a, b) => a.score - b.score || a.assetTag.localeCompare(b.assetTag));
};

const allocationsByDepartment = (ctx) => prisma.$queryRaw`
  SELECT d.id, d.name AS department,
    (count(*) FILTER (WHERE l.status::text IN (${oneOf(OPEN_ALLOCATION)})))::int AS held,
    (count(DISTINCT l."employeeId") FILTER (WHERE l.status::text IN (${oneOf(OPEN_ALLOCATION)})))::int AS people,
    (count(*) FILTER (WHERE l.status::text IN (${oneOf(OPEN_ALLOCATION)}) AND l."expectedReturnDate" < ${overdueCutoff()}))::int AS overdue,
    (count(*) FILTER (WHERE ${inPeriod(ctx, 'l."allocatedDate"')}))::int AS given,
    (count(*) FILTER (WHERE ${inPeriod(ctx, 'l."returnedDate"')}))::int AS returned
  FROM allocations l JOIN departments d ON d.id = l."departmentId" JOIN assets a ON a.id = l."assetId"
  WHERE l."deletedAt" IS NULL AND a."deletedAt" IS NULL ${departmentIs(ctx, 'l."departmentId"')} ${categoryIs(ctx)}
  GROUP BY d.id
  HAVING bool_or(l.status::text IN (${oneOf(OPEN_ALLOCATION)}) OR ${inPeriod(ctx, 'l."allocatedDate"')} OR ${inPeriod(ctx, 'l."returnedDate"')})
  ORDER BY 3 DESC, 2`;

/** One row per booking and hour it covers, in the reader's time zone */
const bookedHours = (ctx) => sql`
  SELECT b.id, h FROM bookings b JOIN resources r ON r.id = b."resourceId" LEFT JOIN assets a ON a.id = r."assetId"
  CROSS JOIN LATERAL generate_series(date_trunc('hour', ${local(ctx, 'b."startDateTime"')}), ${local(ctx, 'b."endDateTime"')} - interval '1 second', interval '1 hour') h
  WHERE b.status <> 'CANCELLED' AND ${period(ctx)} @> h::date ${departmentIs(ctx, 'b."departmentId"')} ${categoryIs(ctx)}`;

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const bookingHeatmap = async (ctx) => (await prisma.$queryRaw`
  SELECT extract(isodow FROM h)::int AS weekday, extract(hour FROM h)::int AS hour, count(DISTINCT id)::int AS bookings
  FROM (${bookedHours(ctx)}) x GROUP BY 1, 2 ORDER BY 1, 2`).map((r) => ({ ...r, day: WEEKDAYS[r.weekday - 1], time: `${String(r.hour).padStart(2, '0')}:00` }));

const totals = async (ctx) => {
  const [[assets], [repairs], [bookings]] = await Promise.all([
    prisma.$queryRaw`
      WITH ${usageTables(ctx)}
      SELECT (count(*) FILTER (WHERE status NOT IN (${oneOf(OUT_OF_SERVICE)})))::int AS "inService",
        coalesce(sum(${usedDays(period(ctx))}), 0)::int AS "usedDays", coalesce(sum(${serviceDays(period(ctx))}), 0)::int AS "serviceDays"
      FROM svc LEFT JOIN used ON used."assetId" = svc.id`,
    prisma.$queryRaw`SELECT count(*)::int AS n FROM maintenance_requests m JOIN assets a ON a.id = m."assetId" WHERE ${repairScope(ctx)}`,
    prisma.$queryRaw`SELECT count(DISTINCT id)::int AS n FROM (${bookedHours(ctx)}) x`,
  ]);
  return { inService: assets.inService, utilization: share(assets.usedDays, assets.serviceDays), repairs: repairs.n, bookings: bookings.n };
};

const c = (key, label, type = 'text') => ({ key, label, type });
const TAG = c('assetTag', 'Tag'), NAME = c('name', 'Asset'), CATEGORY = c('category', 'Category'), DEPARTMENT = c('department', 'Department');
const USE = [c('usedDays', 'Days allocated', 'number'), c('serviceDays', 'Days in service', 'number'), c('utilization', 'Utilization', 'percent')];

export const SECTIONS = {
  utilization: {
    title: 'Utilization over time', run: utilizationOverTime, columns: [c('from', 'From', 'date'), c('to', 'To', 'date'), ...USE],
    about: 'Days allocated divided by days in service. An asset is in service from the day it was registered until it is lost, retired or disposed of. Bookings are not counted.',
  },
  departments: {
    title: 'Utilization by department', run: utilizationByDepartment, columns: [DEPARTMENT, c('assets', 'Assets', 'number'), ...USE],
    about: 'Days allocated divided by days in service, grouped by the department that owns the asset today.',
  },
  'most-used': {
    title: 'Most-used assets', run: async (ctx) => (await assetUsage(ctx)).filter((r) => r.usedDays > 0), columns: [TAG, NAME, CATEGORY, DEPARTMENT, c('allocations', 'Allocations', 'number'), ...USE],
    about: 'Assets with the most days allocated in the period.',
  },
  idle: {
    title: 'Idle assets', run: idleAssets, asOfToday: true, columns: [TAG, NAME, CATEGORY, DEPARTMENT, c('lastUsed', 'Last used', 'date'), c('idleDays', 'Idle days', 'number')],
    about: `Available now, and not allocated or booked for ${RULES.idleDays} days or more. If never used, days are counted from registration.`,
  },
  'repairs-by-category': {
    title: 'Repairs by category', run: repairsByCategory, columns: [CATEGORY, c('repairs', 'Repairs', 'number'), c('finished', 'Finished', 'number'), c('assets', 'Assets', 'number'), c('perAsset', 'Repairs per asset', 'number'), c('daysToFix', 'Average days to fix', 'number')],
    about: 'Problems reported in the period, leaving out declined ones and planned services. Days to fix run from the report to the finished repair.',
  },
  'repairs-by-asset': {
    title: 'Repairs by asset', run: repairsByAsset, columns: [TAG, NAME, CATEGORY, c('repairs', 'Repairs', 'number'), c('finished', 'Finished', 'number'), c('daysToFix', 'Average days to fix', 'number'), c('cost', 'Recorded cost', 'number')],
    about: 'Assets with the most problems reported in the period, leaving out declined ones and planned services. Recorded cost adds up the repairs that have one.',
  },
  attention: {
    title: 'Due for service or near retirement', sheet: 'Service and retirement', run: attention, asOfToday: true, columns: [TAG, NAME, CATEGORY, DEPARTMENT, c('need', 'Needs'), c('reasons', 'Why'), c('endOfLife', 'Expected life ends', 'date')],
    about: `Service: poor or damaged condition, ${RULES.repairs} or more repairs in 12 months, or a warranty ending within ${RULES.warrantyDays} days. Retirement: the purchase date plus the category's expected life is past or within ${RULES.lifeDays} days.`,
  },
  health: {
    title: 'Asset health', run: healthScores, asOfToday: true, columns: [TAG, NAME, CATEGORY, DEPARTMENT, c('score', 'Score', 'number'), c('suggestion', 'Suggestion'), c('reasons', 'Why'), c('missing', 'Not recorded')],
    about: 'Assets that score below 75 out of 100. Points come off for age, condition, repairs in 12 months, critical repairs in 6 months and an ended warranty. Watch is 50 to 74, Plan replacement 30 to 49, Replace below 30.',
  },
  service: {
    title: 'Upcoming service', run: upcomingService, asOfToday: true, columns: [c('due', 'Due', 'date'), c('service', 'Service'), TAG, NAME, CATEGORY, DEPARTMENT, c('priority', 'Priority')],
    about: `The next planned service for each asset, for the next ${RULES.serviceDays} days.`,
  },
  allocations: {
    title: 'Allocations by department', run: allocationsByDepartment, columns: [DEPARTMENT, c('held', 'Held now', 'number'), c('people', 'People holding', 'number'), c('overdue', 'Overdue now', 'number'), c('given', 'Given out', 'number'), c('returned', 'Returned', 'number')],
    about: "Grouped by the holder's department at the time of the allocation. Held and overdue are as of today; given out and returned are for the period.",
  },
  bookings: {
    title: 'Busiest booking times', run: bookingHeatmap, columns: [c('day', 'Weekday'), c('time', 'Hour'), c('bookings', 'Bookings', 'number')],
    about: 'Bookings in use during each hour of the week, added up over the period. Cancelled bookings are left out. A two-hour booking counts in both hours.',
  },
};

const runSection = async (id, ctx) => {
  const { run, ...section } = SECTIONS[id];
  return { id, ...section, rows: await run(ctx) };
};

const describe = async (ctx) => {
  const [department, category] = await Promise.all([
    ctx.departmentId && ctx.departmentId !== 'none' ? prisma.department.findUnique({ where: { id: ctx.departmentId }, select: { name: true } }) : null,
    ctx.categoryId ? prisma.category.findUnique({ where: { id: ctx.categoryId }, select: { name: true } }) : null,
  ]);
  const everyone = ctx.departmentId === undefined ? 'All departments' : 'No department';
  return { from: ctx.from, to: ctx.to, tz: ctx.tz, unit: unitFor(ctx), department: department?.name ?? everyone, category: category?.name ?? 'All categories' };
};

export const getReport = async (user, query) => {
  const ctx = contextFor(user, query);
  const [filters, summary, ...sections] = await Promise.all([describe(ctx), totals(ctx), ...Object.keys(SECTIONS).map((id) => runSection(id, ctx))]);
  return { filters, summary, sections: Object.fromEntries(sections.map((s) => [s.id, s])) };
};

/** One section, or all of them, for a file */
export const getExport = async (user, query) => {
  if (query.section && !Object.hasOwn(SECTIONS, query.section)) throw new ApiError(404, 'There is no such report');
  const ctx = contextFor(user, query);
  const ids = query.section ? [query.section] : Object.keys(SECTIONS);
  const [filters, ...sections] = await Promise.all([describe(ctx), ...ids.map((id) => runSection(id, ctx))]);
  return { filters, sections };
};

/** The rows behind one mark on a chart. Each kind uses the same conditions as its chart. */
const RECORDS = {
  allocations: (ctx) => sql`
    SELECT l.id, l."assetId", a."assetTag", a.name, u.name AS person, l."allocatedDate" AS "start", l."returnedDate" AS "end", l.status::text AS status,
      (upper(${allocationDays(ctx)} * ${period(ctx)}) - lower(${allocationDays(ctx)} * ${period(ctx)}))::int AS days
    FROM allocations l JOIN assets a ON a.id = l."assetId" JOIN users u ON u.uuid = l."employeeId"
    WHERE l."deletedAt" IS NULL AND ${assetScope(ctx)} AND ${allocationDays(ctx)} && ${period(ctx)}
    ORDER BY l."allocatedDate" DESC`,
  'department-allocations': (ctx, { state }) => sql`
    SELECT l.id, l."assetId", a."assetTag", a.name, u.name AS person, l."allocatedDate" AS "start", l."returnedDate" AS "end", l.status::text AS status, l."expectedReturnDate" AS due
    FROM allocations l JOIN assets a ON a.id = l."assetId" JOIN users u ON u.uuid = l."employeeId"
    WHERE l."deletedAt" IS NULL AND a."deletedAt" IS NULL ${departmentIs(ctx, 'l."departmentId"')} ${categoryIs(ctx)}
      AND ${{
    given: inPeriod(ctx, 'l."allocatedDate"'),
    returned: sql`coalesce(${inPeriod(ctx, 'l."returnedDate"')}, false)`,
    held: sql`l.status::text IN (${oneOf(OPEN_ALLOCATION)})`,
    overdue: sql`l.status::text IN (${oneOf(OPEN_ALLOCATION)}) AND l."expectedReturnDate" < ${overdueCutoff()}`,
  }[state ?? 'held']}
    ORDER BY l."allocatedDate" DESC`,
  repairs: (ctx, { assetId }) => sql`
    SELECT m.id, a.id AS "assetId", a."assetTag", a.name, m.description, m.priority::text AS priority, m.status::text AS status, m."createdAt" AS "start", m."completedAt" AS "end"
    FROM maintenance_requests m JOIN assets a ON a.id = m."assetId"
    WHERE ${repairScope(ctx)} ${assetId ? sql`AND a.id = ${assetId}` : empty} ORDER BY m."createdAt" DESC`,
  bookings: (ctx, { weekday, hour }) => sql`
    SELECT b.id, r.name, b.title, u.name AS person, b."startDateTime" AS "start", b."endDateTime" AS "end", b.status::text AS status
    FROM bookings b JOIN resources r ON r.id = b."resourceId" JOIN users u ON u.uuid = b."employeeId"
    WHERE b.id IN (SELECT id FROM (${bookedHours(ctx)}) x WHERE true
      ${weekday ? sql`AND extract(isodow FROM h) = ${weekday}::int` : empty} ${hour !== undefined ? sql`AND extract(hour FROM h) = ${hour}::int` : empty})
    ORDER BY b."startDateTime" DESC`,
};

export const getRecords = async (user, kind, query) => {
  const ctx = contextFor(user, query);
  if (kind === 'assets') {
    const rows = await assetUsage(ctx);
    return { total: rows.length, rows: rows.slice(0, RECORD_LIMIT) };
  }
  if (!Object.hasOwn(RECORDS, kind)) throw new ApiError(404, 'There are no such records');
  const records = RECORDS[kind](ctx, query);
  const [rows, [{ total }]] = await Promise.all([
    prisma.$queryRaw`${records} LIMIT ${RECORD_LIMIT}`,
    prisma.$queryRaw`SELECT count(*)::int AS total FROM (${records}) x`,
  ]);
  return { total, rows };
};
