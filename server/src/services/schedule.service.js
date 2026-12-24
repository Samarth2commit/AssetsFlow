import prisma from '../config/db.js';
import { ApiError } from '../utils/apiError.js';
import { logAction } from '../utils/auditLogger.js';
import { overdueCutoff } from './assetState.js';

/** Service that repeats. A daily job turns each due date into a repair ticket. */

const OPEN_TICKET = ['PENDING', 'APPROVED', 'TECHNICIAN_ASSIGNED', 'IN_PROGRESS'];
export const OUT_OF_SERVICE = ['LOST', 'RETIRED', 'DISPOSED'];
export const inService = { deletedAt: null, status: { notIn: OUT_OF_SERVICE } };

/** The nth due date, always counted from the start, so 31 January stays at the end of each month. */
export const dueDateAt = (start, count, unit, n) => {
  const date = new Date(start);
  if (unit === 'DAY' || unit === 'WEEK') {
    date.setUTCDate(date.getUTCDate() + n * count * (unit === 'WEEK' ? 7 : 1));
    return date;
  }
  const months = n * count * (unit === 'YEAR' ? 12 : 1);
  const wanted = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(wanted, lastDay));
  return date;
};

export const nextAfter = ({ startDate, intervalCount, intervalUnit }, day) => {
  let n = 1;
  while (dueDateAt(startDate, intervalCount, intervalUnit, n) <= day) n += 1;
  return dueDateAt(startDate, intervalCount, intervalUnit, n);
};

/**
 * Make tickets for one schedule. The row lock stops two servers doing it together, and a unique
 * index on schedule, asset and date refuses a duplicate even if that failed. If the server was
 * off for several intervals, each asset gets one ticket, not one for each date missed.
 */
const runOne = (id, today) => prisma.$transaction(async (tx) => {
  const locked = await tx.$queryRaw`
    SELECT id FROM maintenance_schedules WHERE id = ${id} AND "isActive" AND "nextDueDate" <= ${today.toISOString().slice(0, 10)}::text::date FOR UPDATE SKIP LOCKED`;
  if (locked.length === 0) return 0;

  const schedule = await tx.maintenanceSchedule.findUnique({ where: { id }, include: { category: { select: { name: true } } } });
  const dueDate = schedule.nextDueDate;
  const assets = await tx.asset.findMany({
    where: {
      ...inService,
      ...(schedule.assetId ? { id: schedule.assetId } : { categoryId: schedule.categoryId }),
      // The last service is still waiting, so another ticket would only repeat it
      maintenanceRequests: { none: { scheduleId: id, status: { in: OPEN_TICKET } } },
    },
    select: { id: true, name: true, assetTag: true },
  });
  const { count } = await tx.maintenanceRequest.createMany({
    data: assets.map((asset) => ({
      assetId: asset.id, raisedById: schedule.createdById, scheduleId: id, dueDate, priority: schedule.priority,
      description: [`Planned service: ${schedule.title}`, schedule.instructions].filter(Boolean).join('\n'),
    })),
    skipDuplicates: true,
  });
  await tx.maintenanceSchedule.update({ where: { id }, data: { nextDueDate: nextAfter(schedule, today) } });

  if (count > 0) {
    // One message for each manager, however many assets the category has
    const what = schedule.assetId ? `${assets[0].name} (${assets[0].assetTag})` : `${count} in ${schedule.category.name}`;
    const managers = await tx.user.findMany({ where: { role: { in: ['ADMIN', 'ASSET_MANAGER'] }, status: 'ACTIVE' }, select: { uuid: true } });
    for (const { uuid } of managers) {
      await tx.notification.create({
        data: { userId: uuid, type: 'MAINTENANCE_REQUESTED', title: 'Service due', message: `Service due: ${schedule.title}, for ${what}.`, relatedEntityId: id, link: '/maintenance' },
      });
    }
  }
  return count;
}, { timeout: 60_000 });

export const createDueTickets = async (today = overdueCutoff()) => {
  const due = await prisma.maintenanceSchedule.findMany({ where: { isActive: true, nextDueDate: { lte: today } }, select: { id: true } });
  let made = 0;
  for (const { id } of due) made += await runOne(id, today);
  if (made > 0) console.log(`[Scheduler] Created ${made} planned service tickets.`);
  return made;
};

const include = {
  asset: { select: { id: true, name: true, assetTag: true } },
  category: { select: { id: true, name: true, _count: { select: { assets: { where: inService } } } } },
};
const present = ({ category, ...schedule }) => ({
  ...schedule,
  category: category && { id: category.id, name: category.name },
  assetCount: category ? category._count.assets : 1,
});

export const listSchedules = async () => (await prisma.maintenanceSchedule.findMany({ include, orderBy: [{ isActive: 'desc' }, { nextDueDate: 'asc' }] })).map(present);

const assertTarget = async ({ assetId, categoryId }) => {
  const found = assetId
    ? await prisma.asset.findFirst({ where: { id: assetId, ...inService }, select: { id: true } })
    : await prisma.category.findUnique({ where: { id: categoryId }, select: { id: true } });
  if (!found) throw new ApiError(400, assetId ? 'Choose an asset that is in service' : 'Choose a category');
};

const log = (actor, action, schedule) =>
  logAction({ actorId: actor.uuid, action, entityType: 'MaintenanceSchedule', entityId: schedule.id, metadata: { title: schedule.title } });

const save = async (write, actor, action) => {
  const saved = await write();
  await log(actor, action, saved);
  await runOne(saved.id, overdueCutoff()); // a service due today should not wait for tonight
  return present(await prisma.maintenanceSchedule.findUnique({ where: { id: saved.id }, include }));
};

const toRow = ({ nextDueDate, ...data }) => ({
  ...data, assetId: data.assetId ?? null, categoryId: data.categoryId ?? null, nextDueDate: new Date(nextDueDate),
});

export const createSchedule = async (data, actor) => {
  await assertTarget(data);
  return save(() => prisma.maintenanceSchedule.create({ data: { ...toRow(data), startDate: new Date(data.nextDueDate), createdById: actor.uuid } }), actor, 'SERVICE_SCHEDULE_CREATED');
};

const find = async (id) => {
  const schedule = await prisma.maintenanceSchedule.findUnique({ where: { id } });
  if (!schedule) throw new ApiError(404, 'Service schedule not found');
  return schedule;
};

export const updateSchedule = async (id, data, actor) => {
  const before = await find(id);
  await assertTarget(data);
  const row = toRow(data);
  // Count again from the new date, unless only the wording changed
  const sameTiming = +before.nextDueDate === +row.nextDueDate && before.intervalCount === row.intervalCount && before.intervalUnit === row.intervalUnit;
  return save(() => prisma.maintenanceSchedule.update({ where: { id }, data: { ...row, startDate: sameTiming ? before.startDate : row.nextDueDate } }), actor, 'SERVICE_SCHEDULE_UPDATED');
};

/** Tickets it already made stay, as part of each asset's history. */
export const deleteSchedule = async (id, actor) => {
  const schedule = await find(id);
  await prisma.maintenanceSchedule.delete({ where: { id } });
  await log(actor, 'SERVICE_SCHEDULE_DELETED', schedule);
};

/** Schedules that cover one asset, soonest first */
export const schedulesFor = (asset) => (OUT_OF_SERVICE.includes(asset.status) ? [] : prisma.maintenanceSchedule.findMany({
  where: { isActive: true, OR: [{ assetId: asset.id }, { categoryId: asset.categoryId }] },
  select: { id: true, title: true, nextDueDate: true, intervalCount: true, intervalUnit: true },
  orderBy: { nextDueDate: 'asc' },
}));

/** For a manager's home page */
export const upcomingService = async (until) => (await prisma.maintenanceSchedule.findMany({
  where: { isActive: true, nextDueDate: { lt: until } }, include, orderBy: { nextDueDate: 'asc' }, take: 10,
})).map(present).filter((s) => s.assetCount > 0);
