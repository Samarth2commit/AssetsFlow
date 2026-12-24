import prisma from '../config/db.js';
import { ApiError } from '../utils/apiError.js';
import { logAction } from '../utils/auditLogger.js';
import { OPEN_ALLOCATION } from './assetState.js';
import allocationService from './allocation.service.js';

/** Kits for people who join, and checklists for people who leave */

const TAKEN = ['UPCOMING', 'ONGOING'];
const OPEN_REPAIR = ['APPROVED', 'TECHNICIAN_ASSIGNED', 'IN_PROGRESS'];
const assetFields = { select: { id: true, name: true, assetTag: true, status: true } };
const person = { select: { uuid: true, name: true } };
const kitInclude = { items: { include: { category: { select: { id: true, name: true } } }, orderBy: { category: { name: 'asc' } } } };

export const listKits = () => prisma.kit.findMany({ include: kitInclude, orderBy: { name: 'asc' } });

const log = (actor, action, entityType, entityId, metadata) => logAction({ actorId: actor.uuid, action, entityType, entityId, metadata });

export const saveKit = async (id, { items, ...data }, actor) => {
  const known = await prisma.category.count({ where: { id: { in: items.map((i) => i.categoryId) } } });
  if (known !== items.length) throw new ApiError(400, 'One of the categories no longer exists');
  if (id && !(await prisma.kit.findUnique({ where: { id } }))) throw new ApiError(404, 'Kit not found');
  const kit = id
    ? await prisma.kit.update({ where: { id }, data: { ...data, items: { deleteMany: {}, create: items } }, include: kitInclude })
    : await prisma.kit.create({ data: { ...data, items: { create: items } }, include: kitInclude });
  await log(actor, id ? 'KIT_UPDATED' : 'KIT_CREATED', 'Kit', kit.id, { name: kit.name });
  return kit;
};

export const deleteKit = async (id, actor) => {
  const kit = await prisma.kit.findUnique({ where: { id } });
  if (!kit) throw new ApiError(404, 'Kit not found');
  await prisma.kit.delete({ where: { id } });
  await log(actor, 'KIT_DELETED', 'Kit', id, { name: kit.name });
};

const CONDITION_RANK = ['NEW', 'GOOD', 'FAIR', 'POOR', 'DAMAGED'];
const CHOICES = 100;

/** Free assets for each part of a kit. The person's own department and better condition come first. */
export const suggestKit = async (kitId, employeeId) => {
  const [kit, employee] = await Promise.all([
    prisma.kit.findUnique({ where: { id: kitId }, include: kitInclude }),
    prisma.user.findUnique({ where: { uuid: employeeId }, select: { departmentId: true, status: true } }),
  ]);
  if (!kit) throw new ApiError(404, 'Kit not found');
  if (employee?.status !== 'ACTIVE') throw new ApiError(400, 'Choose someone with an active account');

  const items = await Promise.all(kit.items.map(async ({ category, quantity }) => {
    const free = await prisma.asset.findMany({
      where: { categoryId: category.id, status: 'AVAILABLE', isBookable: false, deletedAt: null },
      select: { id: true, name: true, assetTag: true, condition: true, location: true, departmentId: true, department: { select: { name: true } } },
    });
    const place = (a) => (a.departmentId === employee.departmentId ? 0 : a.departmentId ? 2 : 1);
    free.sort((a, b) => place(a) - place(b) || CONDITION_RANK.indexOf(a.condition) - CONDITION_RANK.indexOf(b.condition) || a.assetTag.localeCompare(b.assetTag));
    // Damaged things can still be chosen by hand
    const suggested = free.filter((a) => a.condition !== 'DAMAGED').slice(0, quantity).map((a) => a.id);
    return { category, quantity, suggested, short: quantity - suggested.length, options: free.slice(0, CHOICES) };
  }));
  return { kit: { id: kit.id, name: kit.name }, items };
};

/** Give someone several assets. Either all of them are allocated or none are. */
export const onboard = async ({ employeeId, assetIds, expectedReturnDate }, actor) => {
  const employee = await allocationService.getRecipient(employeeId, actor);
  const allocations = await prisma.$transaction(async (tx) => {
    const made = [];
    // Always lock in the same order, so two managers cannot block each other
    for (const assetId of [...assetIds].sort()) {
      const { condition } = (await tx.asset.findUnique({ where: { id: assetId }, select: { condition: true } })) ?? {};
      made.push(await allocationService.allocateIn(tx, { assetId, employeeId, expectedReturnDate, conditionAtAllocation: condition }, employee, actor));
    }
    return made;
  }, { timeout: 30_000 });
  return allocations;
};

/** What a person still has, so nobody loses track of it when they leave. */
export const holdingsOf = (employeeId, tx = prisma) => Promise.all([
  tx.allocation.count({ where: { employeeId, status: { in: OPEN_ALLOCATION }, deletedAt: null } }),
  tx.booking.count({ where: { employeeId, status: { in: TAKEN }, endDateTime: { gt: new Date() } } }),
]).then(([assets, bookings]) => ({ assets, bookings }));

const stateOf = (allocation) => {
  if (OPEN_ALLOCATION.includes(allocation.status)) return allocation.returns.length ? 'RETURN_REQUESTED' : 'HELD';
  if (allocation.status === 'LOST') return 'LOST';
  return allocation.transfers.length ? 'TRANSFERRED' : 'RETURNED';
};

const allocationInclude = {
  asset: assetFields,
  transfers: { where: { status: { in: ['APPROVED', 'COMPLETED'] } }, select: { newHolder: person } },
  returns: { where: { status: 'REQUESTED' }, select: { id: true } },
};

const caseInclude = { employee: { select: { uuid: true, name: true, email: true, status: true, department: { select: { name: true } } } }, startedBy: person };

export const listOffboardings = async () => {
  const cases = await prisma.offboarding.findMany({
    include: { ...caseInclude, items: { select: { allocation: { select: { status: true } } } } }, orderBy: [{ completedAt: { sort: 'desc', nulls: 'first' } }, { createdAt: 'desc' }], take: 100,
  });
  return cases.map(({ items, ...c }) => ({ ...c, total: items.length, settled: items.filter((i) => !OPEN_ALLOCATION.includes(i.allocation.status)).length }));
};

/** The checklist. Everything is read from the live records, so a return made anywhere shows here. */
export const getOffboarding = async (id) => {
  const record = await prisma.offboarding.findUnique({ where: { id }, include: caseInclude });
  if (!record) throw new ApiError(404, 'Offboarding not found');
  const { employeeId } = record;

  if (!record.completedAt) {
    // Something handed over after the start belongs on the list too
    const held = await prisma.allocation.findMany({ where: { employeeId, status: { in: OPEN_ALLOCATION }, deletedAt: null }, select: { id: true } });
    await prisma.offboardingItem.createMany({ data: held.map((a) => ({ offboardingId: id, allocationId: a.id })), skipDuplicates: true });
  }
  const [items, bookings, transfers, repairs] = await Promise.all([
    prisma.offboardingItem.findMany({ where: { offboardingId: id }, include: { allocation: { include: allocationInclude } } }),
    record.completedAt ? [] : prisma.booking.findMany({
      where: { employeeId, status: { in: TAKEN }, endDateTime: { gt: new Date() } },
      select: { id: true, title: true, startDateTime: true, endDateTime: true, resource: { select: { name: true } } }, orderBy: { startDateTime: 'asc' },
    }),
    record.completedAt ? [] : prisma.transferRequest.findMany({
      where: { status: 'REQUESTED', OR: [{ requestedById: employeeId }, { newHolderId: employeeId }, { currentHolderId: employeeId }] },
      select: { id: true, asset: assetFields, currentHolder: person, newHolder: person }, orderBy: { createdAt: 'asc' },
    }),
    record.completedAt ? [] : prisma.maintenanceRequest.findMany({
      where: { OR: [{ technicianId: employeeId, status: { in: OPEN_REPAIR } }, { raisedById: employeeId, status: 'PENDING' }] },
      select: { id: true, asset: assetFields, status: true, technicianId: true }, orderBy: { createdAt: 'asc' },
    }),
  ]);
  const list = items.map(({ allocation: a }) => ({
    allocationId: a.id, asset: a.asset, state: stateOf(a), returnedDate: a.returnedDate, condition: a.conditionAtReturn, to: a.transfers[0]?.newHolder ?? null,
  })).sort((a, b) => a.asset.assetTag.localeCompare(b.asset.assetTag));
  return {
    ...record, items: list, bookings, transfers,
    repairs: repairs.map(({ technicianId, ...r }) => ({ ...r, isTechnician: technicianId === employeeId })),
    waiting: list.filter((i) => ['HELD', 'RETURN_REQUESTED'].includes(i.state)).length + bookings.length,
  };
};

export const startOffboarding = async ({ employeeId, lastDay }, actor) => {
  if (employeeId === actor.uuid) throw new ApiError(400, 'Ask another manager to offboard you');
  const employee = await prisma.user.findUnique({ where: { uuid: employeeId } });
  if (!employee) throw new ApiError(404, 'Employee not found');
  const open = await prisma.offboarding.findFirst({ where: { employeeId, completedAt: null } });
  if (open) throw new ApiError(409, `${employee.name} is already being offboarded`, [{ code: 'ALREADY_OPEN', id: open.id }]);
  const { id } = await prisma.offboarding.create({ data: { employeeId, startedById: actor.uuid, lastDay: lastDay ? new Date(lastDay) : null } });
  await log(actor, 'OFFBOARDING_STARTED', 'User', employeeId, { name: employee.name });
  return getOffboarding(id);
};

export const completeOffboarding = async (id, actor) => {
  const record = await getOffboarding(id);
  if (record.completedAt) throw new ApiError(400, 'This offboarding is already finished');
  if (record.waiting > 0) throw new ApiError(409, 'Recover every item and cancel their bookings first');
  await prisma.offboarding.update({ where: { id }, data: { completedAt: new Date() } });
  await log(actor, 'OFFBOARDING_COMPLETED', 'User', record.employeeId, { name: record.employee.name });
  return getOffboarding(id);
};

/** Started by mistake. Nothing has been changed for the person, so the record is removed. */
export const cancelOffboarding = async (id, actor) => {
  const record = await prisma.offboarding.findUnique({ where: { id }, include: { employee: person } });
  if (!record) throw new ApiError(404, 'Offboarding not found');
  if (record.completedAt) throw new ApiError(400, 'A finished offboarding is kept as a record');
  await prisma.offboarding.delete({ where: { id } });
  await log(actor, 'OFFBOARDING_CANCELLED', 'User', record.employeeId, { name: record.employee.name });
};
