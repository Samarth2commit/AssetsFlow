import prisma from '../config/db.js';

const person = { select: { name: true } };
const words = (value) => value.replace(/_/g, ' ').toLowerCase();

const ALLOCATION_TITLES = {
  ALLOCATED: (m) => `Allocated to ${m.employeeName ?? 'an employee'}`,
  TRANSFER_REQUESTED: (m) => `Transfer to ${m.toHolder ?? 'someone else'} requested`,
  TRANSFER_APPROVED: (m) => (m.toHolder ? `Transferred from ${m.fromHolder} to ${m.toHolder}` : 'Transfer approved'),
  TRANSFER_REJECTED: () => 'Transfer declined',
  TRANSFERRED: () => 'Transferred',
  RETURN_REQUESTED: () => 'Return requested',
  RETURN_APPROVED: () => 'Returned',
  RETURN_REJECTED: () => 'Return declined',
  OVERDUE_FLAGGED: () => 'Return became overdue',
};

const REPAIR_TITLES = {
  MAINTENANCE_APPROVED: () => 'Repair approved',
  MAINTENANCE_REJECTED: () => 'Repair declined',
  MAINTENANCE_TECHNICIAN_ASSIGNED: (m) => `Repair assigned to ${m.technician}`,
  MAINTENANCE_RESOLVED: () => 'Repair finished',
};

const RECORD_TITLES = {
  ASSET_CREATED: 'Registered',
  ASSET_UPDATED: 'Details edited',
  ASSET_DUPLICATED: 'Created as a copy',
  ASSET_SOFT_DELETED: 'Deleted',
  ASSET_DOCUMENT_UPLOADED: 'File added',
};

/**
 * One history for an asset, newest first. The caller checks that the user may see the asset.
 * Employees get only the parts that involve them: other people's allocations are private.
 */
export const getAssetTimeline = async (assetId, user) => {
  const isEmployee = user.role === 'EMPLOYEE';
  const [events, repairs, audits, statuses, records] = await Promise.all([
    prisma.allocationEvent.findMany({
      where: { assetId, ...(isEmployee ? { allocation: { employeeId: user.uuid } } : {}) },
      include: { actor: person },
    }),
    prisma.maintenanceRequest.findMany({
      where: { assetId, ...(isEmployee ? { OR: [{ raisedById: user.uuid }, { technicianId: user.uuid }] } : {}) },
      include: { raisedBy: person },
    }),
    isEmployee ? [] : prisma.auditItem.findMany({
      where: { assetId, verifiedAt: { not: null } },
      include: { verifier: person, auditCycle: { select: { id: true, name: true } } },
    }),
    isEmployee ? [] : prisma.assetStatusHistory.findMany({ where: { assetId }, include: { changer: person } }),
    isEmployee ? [] : prisma.auditLog.findMany({
      where: { entityType: 'Asset', entityId: assetId, action: { in: Object.keys(RECORD_TITLES) } },
      include: { actor: person },
    }),
  ]);
  const repairSteps = await prisma.auditLog.findMany({
    where: {
      entityType: 'MaintenanceRequest',
      entityId: { in: repairs.map((r) => r.id) },
      action: { in: Object.keys(REPAIR_TITLES) },
    },
    include: { actor: person },
  });

  const entries = [
    ...events.map((e) => {
      const m = e.metadata ?? {};
      const condition = e.eventType.startsWith('RETURN') && m.condition ? `Condition: ${words(m.condition)}` : null;
      return {
        id: e.id, kind: 'ALLOCATION', at: e.createdAt, actor: e.actor.name,
        title: (ALLOCATION_TITLES[e.eventType] ?? (() => words(e.eventType)))(m),
        detail: [condition, m.reason ?? m.rejectedReason ?? m.notes].filter(Boolean).join('. ') || null,
      };
    }),
    ...repairs.map((r) => ({
      id: r.id, kind: 'REPAIR', at: r.createdAt, actor: r.raisedBy.name,
      title: `Problem reported, ${words(r.priority)} priority`, detail: r.description,
    })),
    ...repairSteps.map((s) => ({
      id: s.id, kind: 'REPAIR', at: s.createdAt, actor: s.actor.name,
      title: REPAIR_TITLES[s.action](s.metadata ?? {}), detail: s.metadata?.notes ?? s.metadata?.reason ?? null,
    })),
    ...audits.map((a) => ({
      id: a.id, kind: 'AUDIT', at: a.verifiedAt, actor: a.verifier?.name ?? null,
      title: `Audit: ${words(a.status)}`, detail: [a.auditCycle.name, a.remarks].filter(Boolean).join('. '),
      link: `/audits/${a.auditCycle.id}`,
    })),
    ...records.map((l) => ({
      id: l.id, kind: 'RECORD', at: l.createdAt, actor: l.actor.name, title: RECORD_TITLES[l.action], detail: null,
    })),
  ];

  // Most status changes are a side effect of something above. Show those on that entry instead of
  // repeating them, and keep the rest (changes made by hand) as entries of their own.
  for (const s of statuses) {
    const change = { from: s.fromStatus, to: s.toStatus };
    const cause = entries
      .filter((e) => !e.statusChange && e.actor === s.changer.name && Math.abs(e.at - s.createdAt) < 1000)
      .sort((a, b) => Math.abs(a.at - s.createdAt) - Math.abs(b.at - s.createdAt))[0];
    if (cause) cause.statusChange = change;
    else {
      entries.push({
        id: s.id, kind: 'STATUS', at: s.createdAt, actor: s.changer.name,
        title: 'Status changed', detail: s.reason, statusChange: change,
      });
    }
  }

  return entries.sort((a, b) => b.at - a.at);
};
