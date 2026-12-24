import prisma from '../config/db.js';
import { IN_REPAIR, OPEN_ALLOCATION, overdueCutoff } from './assetState.js';

const DAY = 24 * 60 * 60 * 1000;
const UPCOMING_DAYS = 7;
const LIST_LIMIT = 25;

const MANAGERS = ['ADMIN', 'ASSET_MANAGER'];
const assetFields = { select: { id: true, name: true, assetTag: true } };
const person = { select: { uuid: true, name: true } };
const daysBetween = (from, to) => Math.floor((to - from) / DAY);

/**
 * What each role may count, matching the scope of the list pages.
 * A Department Head with no department sees nothing, never everything.
 */
const scopesFor = (user) => {
  if (MANAGERS.includes(user.role)) {
    return { asset: {}, allocation: {}, repair: {}, booking: {}, transfer: {}, returned: {} };
  }
  if (user.role === 'DEPARTMENT_HEAD') {
    const departmentId = user.departmentId ?? '';
    return {
      asset: { departmentId },
      allocation: { departmentId },
      repair: { asset: { departmentId } },
      booking: { departmentId },
      transfer: { OR: [{ allocation: { departmentId } }, { newHolder: { departmentId } }] },
      returned: { allocation: { departmentId } },
    };
  }
  return {
    asset: { allocatedToId: user.uuid },
    allocation: { employeeId: user.uuid },
    repair: { OR: [{ raisedById: user.uuid }, { technicianId: user.uuid }] },
    booking: { employeeId: user.uuid },
    transfer: { OR: [{ requestedById: user.uuid }, { requestedToId: user.uuid }] },
    returned: { requestedById: user.uuid },
  };
};

/** Requests waiting for a decision, oldest first. */
const getQueue = async (scope, user) => {
  const isManager = MANAGERS.includes(user.role);
  const page = { orderBy: { createdAt: 'asc' }, take: LIST_LIMIT };
  const transferWhere = { AND: [scope.transfer], status: 'REQUESTED' };
  const returnWhere = { AND: [scope.returned], status: 'REQUESTED' };
  const repairWhere = { AND: [scope.repair], status: 'PENDING' };

  // Department Heads decide transfers only; returns and repairs are for managers.
  const [transfers, returns, repairs, transferCount, returnCount, repairCount] = await Promise.all([
    prisma.transferRequest.findMany({
      where: transferWhere,
      include: { asset: assetFields, requestedBy: person, currentHolder: person, newHolder: person },
      ...page,
    }),
    isManager ? prisma.returnRequest.findMany({ where: returnWhere, include: { asset: assetFields, requestedBy: person }, ...page }) : [],
    isManager ? prisma.maintenanceRequest.findMany({ where: repairWhere, include: { asset: assetFields, raisedBy: person }, ...page }) : [],
    prisma.transferRequest.count({ where: transferWhere }),
    isManager ? prisma.returnRequest.count({ where: returnWhere }) : 0,
    isManager ? prisma.maintenanceRequest.count({ where: repairWhere }) : 0,
  ]);

  const items = [
    ...transfers.map((t) => ({
      type: 'TRANSFER', id: t.id, asset: t.asset, requestedBy: t.requestedBy, createdAt: t.createdAt,
      from: t.currentHolder, to: t.newHolder, note: t.reason,
    })),
    ...returns.map((r) => ({
      type: 'RETURN', id: r.id, asset: r.asset, requestedBy: r.requestedBy, createdAt: r.createdAt,
      condition: r.condition, photoUrl: r.photoUrl, note: r.notes,
    })),
    ...repairs.map((r) => ({
      type: 'REPAIR', id: r.id, asset: r.asset, requestedBy: r.raisedBy, createdAt: r.createdAt,
      priority: r.priority, photoUrl: r.photo, note: r.description,
    })),
  ].sort((a, b) => a.createdAt - b.createdAt).slice(0, LIST_LIMIT);

  return { total: transferCount + returnCount + repairCount, items };
};

export const getHome = async (user) => {
  const scope = scopesFor(user);
  const isEmployee = user.role === 'EMPLOYEE';
  const today = overdueCutoff();
  const upcomingEnd = new Date(today.getTime() + UPCOMING_DAYS * DAY);

  const open = { AND: [scope.allocation], status: { in: OPEN_ALLOCATION }, deletedAt: null };
  const overdueWhere = { ...open, expectedReturnDate: { lt: today } };
  const upcomingWhere = { ...open, expectedReturnDate: { gte: today, lt: upcomingEnd } };
  const inRepairWhere = { AND: [scope.repair], status: { in: IN_REPAIR } };
  const assetWhere = { AND: [scope.asset], deletedAt: null };
  const allocationList = {
    include: { asset: assetFields, employee: person },
    orderBy: { expectedReturnDate: 'asc' },
    take: LIST_LIMIT,
  };

  const [
    available, allocated, maintenanceToday, activeBookings, pendingTransfers, upcomingReturns, overdueReturns,
    overdue, upcoming, inRepair, inRepairCount, queue,
  ] = await Promise.all([
    isEmployee ? null : prisma.asset.count({ where: { ...assetWhere, status: 'AVAILABLE' } }),
    prisma.asset.count({ where: { ...assetWhere, status: 'ALLOCATED' } }),
    // In repair now, or finished today
    prisma.maintenanceRequest.count({
      where: { AND: [scope.repair, { OR: [{ status: { in: IN_REPAIR } }, { status: 'RESOLVED', completedAt: { gte: today } }] }] },
    }),
    prisma.booking.count({
      where: { AND: [scope.booking], status: { in: ['UPCOMING', 'ONGOING'] }, endDateTime: { gt: new Date() } },
    }),
    prisma.transferRequest.count({ where: { AND: [scope.transfer], status: 'REQUESTED' } }),
    prisma.allocation.count({ where: upcomingWhere }),
    prisma.allocation.count({ where: overdueWhere }),
    prisma.allocation.findMany({ where: overdueWhere, ...allocationList }),
    prisma.allocation.findMany({ where: upcomingWhere, ...allocationList }),
    prisma.maintenanceRequest.findMany({
      where: inRepairWhere,
      include: { asset: assetFields, technician: person },
      orderBy: { createdAt: 'asc' },
      take: LIST_LIMIT,
    }),
    prisma.maintenanceRequest.count({ where: inRepairWhere }),
    isEmployee ? { total: 0, items: [] } : getQueue(scope, user),
  ]);

  const due = (a) => ({
    id: a.id, asset: a.asset, holder: a.employee, dueDate: a.expectedReturnDate,
    daysUntilDue: daysBetween(today, a.expectedReturnDate),
  });

  return {
    figures: {
      ...(isEmployee ? {} : { available }),
      allocated, maintenanceToday, activeBookings, pendingTransfers, upcomingReturns, overdueReturns,
    },
    queue,
    overdue: overdue.map(due),
    upcoming: upcoming.map(due),
    inRepair: {
      total: inRepairCount,
      items: inRepair.map((r) => ({
        id: r.id, asset: r.asset, status: r.status, priority: r.priority, technician: r.technician,
        description: r.description, daysOpen: daysBetween(r.createdAt, new Date()),
      })),
    },
  };
};
