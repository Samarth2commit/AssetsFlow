import test from 'node:test';
import assert from 'node:assert/strict';
import { inflateRawSync } from 'node:zlib';
import { prisma, call, makeOrg, makeAsset, makeResource, makeUser, DAY } from './helpers.js';

const org = await makeOrg();
const other = await prisma.category.create({ data: { name: `=Risky ${org.category.name}`, depreciationYears: 3 } });
const ago = (days, hour = 12) => { const d = new Date(Date.now() - days * DAY); d.setUTCHours(hour, 0, 0, 0); return d; };
const iso = (days) => ago(days).toISOString().slice(0, 10);
const get = async (user, path, status = 200) => {
  const res = await call(user, 'GET', path);
  assert.equal(res.status, status, JSON.stringify(res.body).slice(0, 300));
  return res.body.data;
};
const only = `categoryId=${org.category.id}`;
const range = `from=${iso(59)}&to=${iso(0)}&${only}`;

const old = { createdAt: ago(400) };
const [twice, half, newer, lost, unused, gone] = await Promise.all([
  makeAsset(org, { ...old, name: '=HYPERLINK("http://x","y")' }), makeAsset(org, { ...old, departmentId: org.otherDept.id }), makeAsset(org, { createdAt: ago(20) }),
  makeAsset(org, { ...old, status: 'LOST' }), makeAsset(org, { ...old, condition: 'POOR' }), makeAsset(org, { ...old, deletedAt: new Date() }),
]);
const allocation = (asset, employee, from, to, data = {}) => prisma.allocation.create({
  data: { assetId: asset.id, employeeId: employee.uuid, departmentId: employee.departmentId, allocatedById: org.manager.uuid, allocatedDate: ago(from), returnedDate: to === null ? null : ago(to), status: to === null ? 'ACTIVE' : 'RETURNED', ...data },
});
await allocation(twice, org.priya, 80, 40);
await allocation(twice, org.raj, 40, 30); // handed over on the day it came back
await allocation(twice, org.raj, 10, null, { expectedReturnDate: ago(3, 0) });
await allocation(half, org.outsider, 29, null);
await allocation(newer, org.priya, 15, 15);
await allocation(gone, org.priya, 50, 10);
await allocation(lost, org.priya, 55, 45);
await prisma.assetStatusHistory.create({ data: { assetId: lost.id, fromStatus: 'AVAILABLE', toStatus: 'LOST', changedBy: org.manager.uuid, createdAt: ago(35) } });

const repair = (asset, days, status = 'RESOLVED', fix = 4) => prisma.maintenanceRequest.create({
  data: { assetId: asset.id, raisedById: org.priya.uuid, description: '@SUM(A1)', status, createdAt: ago(days), completedAt: status === 'RESOLVED' ? ago(days - fix) : null },
});
for (const args of [[twice, 50, 'RESOLVED', 2], [twice, 30], [twice, 5, 'PENDING'], [half, 20], [half, 19, 'REJECTED'], [newer, 200]]) await repair(...args);

/** The slow, obvious way: look at every asset on every day. */
const countDays = async (from, to, departmentId = null) => {
  const [row] = await prisma.$queryRaw`
    SELECT count(*)::int AS service, (count(*) FILTER (WHERE EXISTS (
      SELECT 1 FROM allocations l WHERE l."assetId" = a.id AND l."deletedAt" IS NULL
        AND d::date BETWEEN l."allocatedDate"::date AND coalesce(l."returnedDate", now() AT TIME ZONE 'UTC')::date)))::int AS used
    FROM assets a CROSS JOIN generate_series(${from}::text::timestamp, ${to}::text::timestamp, '1 day') d
    WHERE a."categoryId" = ${org.category.id} AND a."deletedAt" IS NULL AND (${departmentId}::text IS NULL OR a."departmentId" = ${departmentId})
      AND d::date >= a."createdAt"::date
      AND (a.status <> 'LOST' OR d::date <= (SELECT max(h."createdAt")::date FROM asset_status_histories h WHERE h."assetId" = a.id AND h."toStatus" = 'LOST'))`;
  return row;
};
const sum = (rows, key) => rows.reduce((n, r) => n + r[key], 0);

test('reports: utilization matches a day-by-day count, in total, by department and by asset', async () => {
  const { sections, summary } = await get(org.manager, `/api/reports?${range}`);
  const direct = await countDays(iso(59), iso(0));
  // twice: 20 days, then 10, then 11 and the shared day counts once; half: 30; newer: 1; lost: 11
  assert.deepEqual(direct, { used: 41 + 30 + 1 + 11, service: 60 * 3 + 21 + 25 });
  for (const id of ['utilization', 'departments', 'most-used']) assert.equal(sum(sections[id].rows, 'usedDays'), direct.used, id);
  for (const id of ['utilization', 'departments']) assert.equal(sum(sections[id].rows, 'serviceDays'), direct.service, id);
  assert.equal(summary.utilization, Math.round((direct.used / direct.service) * 1000) / 1000);
  assert.equal(summary.inService, 4, 'lost and deleted assets are not in service');
  for (const row of sections.utilization.rows) {
    const d = await countDays(row.from, row.to);
    assert.deepEqual([row.usedDays, row.serviceDays], [d.used, d.service], row.from);
  }
  const mine = sections.departments.rows.find((r) => r.id === org.dept.id);
  const d = await countDays(iso(59), iso(0), org.dept.id);
  assert.deepEqual([mine.usedDays, mine.serviceDays], [d.used, d.service]);
  assert.ok(sections['most-used'].rows.every((r) => r.utilization <= 1));
});

test('reports: idle, repairs, attention and allocation figures match direct counts', async () => {
  const { sections, summary } = await get(org.manager, `/api/reports?${range}`);
  assert.deepEqual(sections.idle.rows.map((r) => [r.id, r.idleDays, r.lastUsed]), [[unused.id, 400, null]], 'used 15 days ago is not idle');
  const where = { asset: { categoryId: org.category.id }, status: { not: 'REJECTED' }, createdAt: { gte: new Date(iso(59)) } };
  assert.equal(await prisma.maintenanceRequest.count({ where }), 4);
  assert.equal(summary.repairs, 4);
  assert.equal(sum(sections['repairs-by-asset'].rows, 'repairs'), 4);
  assert.deepEqual(sections['repairs-by-asset'].rows.map((r) => [r.id, r.repairs, r.finished, r.daysToFix]), [[twice.id, 3, 2, 3], [half.id, 1, 1, 4]]);
  assert.deepEqual(sections['repairs-by-category'].rows.map((r) => [r.repairs, r.assets, r.perAsset]), [[4, 5, 0.8]]);
  assert.deepEqual(sections.attention.rows.map((r) => [r.id, r.need, r.reasons]).sort(), [[twice.id, 'Service', '3 repairs in 12 months'], [unused.id, 'Service', 'Condition is poor']].sort());
  const row = sections.allocations.rows.find((r) => r.id === org.dept.id);
  assert.deepEqual([row.held, row.people, row.overdue, row.given, row.returned], [1, 1, 1, 4, 4]);
});

test('reports: the expected life and warranty rules use the category', async () => {
  const bought = (years, days) => { const d = new Date(); d.setUTCFullYear(d.getUTCFullYear() - years); return new Date(d.getTime() + days * DAY); };
  const [past, soon] = await Promise.all([
    makeAsset(org, { categoryId: other.id, acquisitionDate: bought(3, -10) }),
    makeAsset(org, { categoryId: other.id, acquisitionDate: bought(3, 100), warrantyExpiry: new Date(Date.now() + 30 * DAY) }),
    makeAsset(org, { categoryId: other.id, acquisitionDate: bought(1, 0) }),
  ]);
  const { sections } = await get(org.manager, `/api/reports?categoryId=${other.id}`);
  assert.deepEqual(sections.attention.rows.map((r) => [r.id, r.need]), [[past.id, 'Retirement'], [soon.id, 'Service and Retirement']]);
  assert.equal(sections.attention.rows[0].reasons, 'Past its expected life');
});

test('reports: the heatmap uses the reader’s time zone, and its records agree', async () => {
  const asset = await makeAsset(org, old);
  const resource = await prisma.resource.create({ data: { name: 'Shared', category: 'x', departmentId: org.dept.id, assetId: asset.id } });
  const book = (days, hour, hours, data = {}) => prisma.booking.create({
    data: { resourceId: resource.id, employeeId: org.priya.uuid, departmentId: org.dept.id, createdBy: org.priya.uuid, title: '+cmd', purpose: 'x', startDateTime: ago(days, hour), endDateTime: new Date(+ago(days, hour) + hours * 3_600_000), status: 'COMPLETED', ...data },
  });
  await book(7, 20, 2); await book(14, 20, 1); await book(7, 9, 1, { status: 'CANCELLED' });
  const weekday = ago(7).getUTCDay() || 7;
  const at = async (tz) => (await get(org.manager, `/api/reports?${range}&tz=${tz}`)).sections.bookings.rows.map((r) => [r.weekday, r.hour, r.bookings]);
  assert.deepEqual(await at('UTC'), [[weekday, 20, 2], [weekday, 21, 1]]);
  // 20:00 UTC is 01:30 the next day in India, so a two-hour booking touches 1, 2 and 3 o'clock.
  assert.deepEqual(await at('Asia/Kolkata'), [1, 2, 3].map((h) => [(weekday % 7) + 1, h, h === 3 ? 1 : 2]));
  const { total, rows } = await get(org.manager, `/api/reports/records/bookings?${range}&weekday=${weekday}&hour=20`);
  assert.deepEqual([total, rows.length, rows[0].person], [2, 2, 'Priya']);
  assert.equal((await get(org.manager, `/api/reports?${range}`)).summary.bookings, 2);
});

test('reports: every chart opens as many records as it shows', async () => {
  const { sections } = await get(org.manager, `/api/reports?${range}`);
  const records = (kind, extra) => get(org.manager, `/api/reports/records/${kind}?${range}&${extra}`);
  for (const r of sections['repairs-by-asset'].rows) assert.equal((await records('repairs', `assetId=${r.id}`)).total, r.repairs);
  for (const r of sections.departments.rows) {
    const { rows } = await records('assets', `departmentId=${r.id}`);
    assert.deepEqual([rows.length, sum(rows, 'usedDays')], [r.assets, r.usedDays]);
  }
  for (const r of sections.allocations.rows) {
    for (const state of ['held', 'overdue', 'given', 'returned']) assert.equal((await records('department-allocations', `departmentId=${r.id}&state=${state}`)).total, r[state], state);
  }
  const bucket = sections.utilization.rows.at(-1);
  const { rows } = await get(org.manager, `/api/reports/records/allocations?${only}&from=${bucket.from}&to=${bucket.to}`);
  assert.equal(sum(rows, 'days'), bucket.usedDays, 'no shared days in the last bucket');
});

test('reports: Department Heads stay in their department and Employees are refused', async () => {
  const all = await get(org.head, `/api/reports?${range}&departmentId=${org.otherDept.id}`);
  assert.deepEqual(all.sections.departments.rows.map((r) => r.id), [org.dept.id], 'asking for another department changes nothing');
  assert.deepEqual(all.sections.allocations.rows.map((r) => r.id), [org.dept.id]);
  assert.ok(all.sections['most-used'].rows.every((r) => r.id !== half.id));
  assert.equal(all.summary.repairs, 3);
  const records = await get(org.head, `/api/reports/records/assets?${range}&departmentId=${org.otherDept.id}`);
  assert.ok(records.rows.length && records.rows.every((r) => r.id !== half.id));
  const file = await call(org.head, 'GET', `/api/reports/export?format=csv&section=departments&${range}`);
  assert.doesNotMatch(file.body, new RegExp(org.otherDept.name));

  const lone = await makeUser('DEPARTMENT_HEAD');
  const nothing = await get(lone, '/api/reports');
  assert.equal(nothing.summary.inService + nothing.summary.bookings + nothing.summary.repairs, 0);
  assert.equal(nothing.summary.utilization, null);
  for (const [id, s] of Object.entries(nothing.sections)) if (id !== 'utilization') assert.equal(s.rows.length, 0, id);

  for (const path of ['', '/export?format=xlsx', '/records/repairs']) {
    await get(org.priya, `/api/reports${path}`, 403);
    await get(null, `/api/reports${path}`, 401);
  }
  assert.doesNotMatch(JSON.stringify(await get(org.manager, '/api/reports')), /@test\.local|password/);
});

/** Text of each cell, by sheet, from a real .xlsx file */
const readXlsx = (file) => {
  const files = {};
  for (let i = 0; file.readUInt32LE(i) === 0x04034b50;) {
    const [size, name] = [file.readUInt32LE(i + 18), file.readUInt16LE(i + 26)];
    files[file.toString('utf8', i + 30, i + 30 + name)] = inflateRawSync(file.subarray(i + 30 + name, i + 30 + name + size)).toString();
    i += 30 + name + size;
  }
  return files;
};

test('reports: exports match the screen and cannot run formulas', async () => {
  const { sections } = await get(org.manager, `/api/reports?${range}`);
  const csv = (await call(org.manager, 'GET', `/api/reports/export?format=csv&section=most-used&${range}`));
  assert.match(csv.headers.get('content-type'), /text\/csv/);
  assert.match(csv.headers.get('content-disposition'), /assetflow-most-used-.*\.csv/);
  const lines = csv.body.trim().split('\r\n');
  assert.equal(lines.length, sections['most-used'].rows.length + 1);
  const row = sections['most-used'].rows.find((r) => r.id === twice.id);
  const line = lines.find((l) => l.includes(twice.assetTag));
  assert.ok(line.includes(`"'=HYPERLINK(""http://x"",""y"")"`), line);
  assert.ok(line.endsWith(`${row.usedDays},${row.serviceDays},${(row.utilization * 100).toFixed(1)}%`), line);

  const { tokenFor, baseUrl } = await import('./helpers.js');
  const res = await fetch(`${baseUrl}/api/reports/export?format=xlsx&${range}`, { headers: { Authorization: `Bearer ${tokenFor(org.manager)}` } });
  const files = readXlsx(Buffer.from(await res.arrayBuffer()));
  const sheets = Object.keys(files).filter((n) => n.startsWith('xl/worksheets/'));
  assert.equal(sheets.length, Object.keys(sections).length + 1);
  Object.values(sections).forEach((s, i) => assert.equal(files[`xl/worksheets/sheet${i + 2}.xml`].match(/<row /g).length, s.rows.length + 1, s.id));
  assert.ok(Object.values(files).every((text) => !text.includes('<f>')));
  assert.ok(files['xl/worksheets/sheet4.xml'].includes('s="4" t="inlineStr"><is><t xml:space="preserve">=HYPERLINK(&quot;'));
});

test('reports: bad filters are explained', async () => {
  for (const query of ['from=yesterday', `from=${iso(1)}&to=${iso(9)}`, 'from=1990-01-01&to=2026-01-01', 'tz=Mars/Base', 'departmentId=x']) await get(org.manager, `/api/reports?${query}`, 400);
  await get(org.manager, `/api/reports?from=${iso(-5)}`, 400);
  await get(org.manager, '/api/reports/export?format=csv', 400);
  await get(org.manager, '/api/reports/export?format=csv&section=constructor', 404);
  await get(org.manager, '/api/reports/records/constructor', 404);
});
