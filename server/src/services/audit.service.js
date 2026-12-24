import prisma from '../config/db.js';
import { ApiError } from '../utils/apiError.js';
import { findByCode, lockAsset, markAssetLost } from './assetState.js';

/** Who may open an audit: managers, its assigned auditors, and the head of the audited department. */
const assertCanView = (cycle, user) => {
  if (['ADMIN', 'ASSET_MANAGER'].includes(user.role)) return;
  if (cycle.assignments.some((a) => a.auditorId === user.uuid)) return;
  if (user.role === 'DEPARTMENT_HEAD' && user.departmentId && cycle.departmentId === user.departmentId) return;
  throw new ApiError(403, 'Access denied. You can only view audits assigned to you or your department.');
};

/** Lock the cycle so results cannot be recorded while it is being closed. */
const lockCycle = (tx, cycleId) => tx.$queryRaw`SELECT 1 FROM "audit_cycles" WHERE "id" = ${cycleId} FOR UPDATE`;

export const createAuditCycle = async (data, creatorUuid) => {
  return prisma.$transaction(async (tx) => {
    // 1. Create the Audit Cycle
    const cycle = await tx.auditCycle.create({
      data: {
        name: data.name,
        departmentId: data.departmentId || null,
        location: data.location || null,
        startDate: new Date(data.startDate),
        endDate: new Date(data.endDate),
        status: 'DRAFT',
        createdBy: creatorUuid,
      },
    });

    // 2. Query matching assets to perform snapshot
    const assetFilters = { deletedAt: null };
    if (data.departmentId) {
      assetFilters.departmentId = data.departmentId;
    }
    if (data.location) {
      assetFilters.location = { contains: data.location, mode: 'insensitive' };
    }

    const assets = await tx.asset.findMany({
      where: assetFilters,
      select: { id: true },
    });

    // 3. Populate snapshot items
    if (assets.length > 0) {
      const itemsData = assets.map((asset) => ({
        auditCycleId: cycle.id,
        assetId: asset.id,
        status: 'NOT_VERIFIED',
      }));

      await tx.auditItem.createMany({
        data: itemsData,
      });
    }

    return cycle;
  });
};

export const getAuditCycles = async ({ search = '', status, departmentId, location, limit = 20, page = 1 }, user) => {
  const where = {};

  if (status) {
    where.status = status;
  }

  if (departmentId) {
    where.departmentId = departmentId;
  }

  if (location) {
    where.location = { contains: location, mode: 'insensitive' };
  }

  if (search) {
    where.name = { contains: search, mode: 'insensitive' };
  }

  // RBAC scope filters
  if (user.role === 'EMPLOYEE') {
    // Employees can only see audits assigned to them
    where.assignments = {
      some: {
        auditorId: user.uuid,
      },
    };
  } else if (user.role === 'DEPARTMENT_HEAD') {
    // Department heads can see audits for their department, plus any they are assigned to
    where.AND = [{ OR: [{ departmentId: user.departmentId ?? '' }, { assignments: { some: { auditorId: user.uuid } } }] }];
  }

  const offset = (page - 1) * limit;

  const [items, total] = await Promise.all([
    prisma.auditCycle.findMany({
      where,
      include: {
        department: { select: { id: true, name: true, code: true } },
        creator: { select: { id: true, name: true, role: true } },
        closer: { select: { id: true, name: true } },
        assignments: {
          include: {
            auditor: { select: { id: true, name: true, email: true } },
          },
        },
        _count: {
          select: { items: true },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: Number(limit),
      skip: Number(offset),
    }),
    prisma.auditCycle.count({ where }),
  ]);

  return {
    items,
    pagination: {
      total,
      page: Number(page),
      limit: Number(limit),
      totalPages: Math.ceil(total / limit),
    },
  };
};

export const getAuditCycleById = async (id, user) => {
  const cycle = await prisma.auditCycle.findUnique({
    where: { id },
    include: {
      department: true,
      creator: { select: { id: true, name: true, email: true } },
      closer: { select: { id: true, name: true } },
      assignments: {
        include: {
          auditor: { select: { id: true, uuid: true, name: true, email: true } },
        },
      },
      _count: { select: { items: true } },
    },
  });
  if (!cycle) throw new ApiError(404, 'Audit Cycle not found');
  assertCanView(cycle, user);
  return cycle;
};

export const assignAuditors = async (cycleId, auditorIds, managerUuid) => {
  const cycle = await prisma.auditCycle.findUnique({ where: { id: cycleId } });
  if (!cycle) throw new ApiError(404, 'Audit Cycle not found');

  if (cycle.status === 'CLOSED') {
    throw new ApiError(400, 'Cannot assign auditors to a closed audit cycle');
  }

  const activeAuditors = await prisma.user.count({ where: { uuid: { in: auditorIds }, status: 'ACTIVE' } });
  if (activeAuditors !== new Set(auditorIds).size) {
    throw new ApiError(400, 'One or more selected auditors do not exist or are inactive');
  }

  return prisma.$transaction(async (tx) => {
    // 1. Remove old assignments
    await tx.auditAssignment.deleteMany({ where: { auditCycleId: cycleId } });

    // 2. Add new assignments
    const assignments = await Promise.all(
      auditorIds.map((auditorId) =>
        tx.auditAssignment.create({
          data: {
            auditCycleId: cycleId,
            auditorId,
            assignedBy: managerUuid,
          },
        })
      )
    );

    // 3. Update status to ACTIVE if it was in DRAFT
    if (cycle.status === 'DRAFT') {
      await tx.auditCycle.update({
        where: { id: cycleId },
        data: { status: 'ACTIVE' },
      });
    }

    // 4. Send Notifications
    for (const auditorId of auditorIds) {
      await tx.notification.create({
        data: {
          userId: auditorId,
          title: 'Audit Cycle Assignment',
          message: `You have been assigned as an auditor for the cycle: ${cycle.name}. Please verify the matching assets.`,
          type: 'Audit Assigned',
          priority: 'HIGH',
          link: `/audits/${cycle.id}`,
        },
      });
    }

    return assignments;
  });
};

export const getAuditItems = async (cycleId) => {
  return prisma.auditItem.findMany({
    where: { auditCycleId: cycleId },
    include: {
      asset: {
        select: {
          id: true,
          name: true,
          assetTag: true,
          location: true,
          status: true,
        },
      },
      verifier: { select: { name: true } },
    },
  });
};

/** Lock an audit for recording. Only an Admin or an assigned auditor may, and only while it is active. */
const openForResults = async (tx, cycleId, user) => {
  await lockCycle(tx, cycleId);
  const cycle = await tx.auditCycle.findUnique({ where: { id: cycleId }, include: { assignments: true } });
  if (!cycle) throw new ApiError(404, 'Audit Cycle not found');
  if (user.role !== 'ADMIN' && !cycle.assignments.some((a) => a.auditorId === user.uuid)) {
    throw new ApiError(403, 'Access denied. Only an assigned auditor can record results.');
  }
  if (cycle.status !== 'ACTIVE') {
    throw new ApiError(400, 'Verify operations are only allowed on ACTIVE audit cycles');
  }
  return cycle;
};

/** Active audits that include this asset and that this user may record results in */
export const openAuditsFor = async (assetId, user) => {
  const items = await prisma.auditItem.findMany({
    where: { assetId, auditCycle: { status: 'ACTIVE', ...(user.role === 'ADMIN' ? {} : { assignments: { some: { auditorId: user.uuid } } }) } },
    select: { id: true, status: true, auditCycle: { select: { id: true, name: true } } },
  });
  return items.map(({ auditCycle, ...item }) => ({ ...auditCycle, item }));
};

/**
 * Record one scanned code. The first scan verifies the asset, and so does finding one that was
 * marked missing. A result someone already recorded is left as it is.
 */
export const scanAuditItem = async (cycleId, code, user) => prisma.$transaction(async (tx) => {
  await openForResults(tx, cycleId, user);
  const found = await findByCode(code);
  const asset = found && { id: found.id, name: found.name, assetTag: found.assetTag, location: found.location };
  let item = found && await tx.auditItem.findFirst({ where: { auditCycleId: cycleId, assetId: found.id } });
  let result = 'VERIFIED';
  if (!found) result = 'UNKNOWN';
  else if (!item) result = 'OUTSIDE';
  else if (['VERIFIED', 'DAMAGED'].includes(item.status)) result = 'ALREADY';
  else item = await tx.auditItem.update({ where: { id: item.id }, data: { status: 'VERIFIED', verifiedAt: new Date(), verifiedBy: user.uuid } });

  const counts = await tx.auditItem.groupBy({ by: ['status'], where: { auditCycleId: cycleId }, _count: true });
  const total = counts.reduce((sum, c) => sum + c._count, 0);
  const waiting = counts.find((c) => c.status === 'NOT_VERIFIED')?._count ?? 0;
  return { result, asset, item: item && { id: item.id, status: item.status }, progress: { total, checked: total - waiting } };
});

export const updateAuditItem = async (itemId, data, user) => {
  const item = await prisma.auditItem.findUnique({ where: { id: itemId }, select: { auditCycleId: true } });
  if (!item) throw new ApiError(404, 'Audit Item record not found');

  return prisma.$transaction(async (tx) => {
    await openForResults(tx, item.auditCycleId, user);

    return tx.auditItem.update({
      where: { id: itemId },
      data: {
        status: data.status,
        remarks: data.remarks || null,
        photo: data.photo || null,
        verifiedAt: new Date(),
        verifiedBy: user.uuid,
      },
    });
  });
};

export const closeAuditCycle = async (cycleId, managerUuid) => {
  return prisma.$transaction(async (tx) => {
    await lockCycle(tx, cycleId);
    const cycle = await tx.auditCycle.findUnique({
      where: { id: cycleId },
      include: { items: { where: { status: { in: ['MISSING', 'DAMAGED'] } }, include: { asset: true }, orderBy: { assetId: 'asc' } } },
    });
    if (!cycle) throw new ApiError(404, 'Audit Cycle not found');
    if (cycle.status === 'CLOSED') {
      throw new ApiError(400, 'Audit cycle is already closed');
    }

    const managers = await tx.user.findMany({
      where: { role: { in: ['ADMIN', 'ASSET_MANAGER'] }, status: 'ACTIVE' },
      select: { uuid: true },
    });

    // 1. Process business rules for audit items
    for (const item of cycle.items) {
      if (item.status === 'MISSING') {
        // An asset that was sold or scrapped during the audit is expected to be gone
        const asset = await lockAsset(tx, item.assetId);
        if (asset.status === 'DISPOSED') continue;
        await markAssetLost(tx, asset, managerUuid, `Reported missing in audit: ${cycle.name}`);

        // Notify managers about missing asset
        for (const manager of managers) {
          await tx.notification.create({
            data: {
              userId: manager.uuid,
              title: 'Asset Discrepancy - Missing',
              message: `Asset ${item.asset.name} (${item.asset.assetTag}) was not found during audit: ${cycle.name} and is marked LOST.`,
              type: 'Asset Lost',
              priority: 'HIGH',
              link: `/assets/${item.assetId}`,
            },
          });
        }
      } else if (item.status === 'DAMAGED') {
        // Rule: Automatically raise maintenance request
        await tx.maintenanceRequest.create({
          data: {
            assetId: item.assetId,
            raisedById: managerUuid,
            priority: 'HIGH',
            description: `Auto-generated from Audit Cycle: ${cycle.name}. Remarks: ${item.remarks || 'No notes provided.'}`,
            photo: item.photo || null,
            status: 'PENDING',
          },
        });

        // Notify managers
        for (const manager of managers) {
          await tx.notification.create({
            data: {
              userId: manager.uuid,
              title: 'Asset Discrepancy - Damaged',
              message: `Asset ${item.asset.name} (${item.asset.assetTag}) was reported DAMAGED in audit cycle: ${cycle.name}. A high-priority maintenance ticket has been generated.`,
              type: 'Asset Damaged',
              priority: 'HIGH',
              link: `/maintenance`,
            },
          });
        }
      }
    }

    // 2. Mark cycle as CLOSED
    const updatedCycle = await tx.auditCycle.update({
      where: { id: cycleId },
      data: {
        status: 'CLOSED',
        closedBy: managerUuid,
        closedAt: new Date(),
      },
    });

    // 3. Send Notification to Creator
    await tx.notification.create({
      data: {
        userId: cycle.createdBy,
        title: 'Audit Cycle Closed',
        message: `Audit cycle: ${cycle.name} has been reviewed and closed. Review the generated discrepancies report.`,
        type: 'Audit Completed',
        priority: 'MEDIUM',
        link: `/audits/${cycle.id}/report`,
      },
    });

    return updatedCycle;
  }, { timeout: 60_000 }); // large audits touch many assets
};

export const getDiscrepancyReport = async (cycleId, user) => {
  const cycle = await prisma.auditCycle.findUnique({
    where: { id: cycleId },
    include: {
      department: true,
      creator: { select: { name: true, role: true } },
      closer: { select: { name: true } },
      assignments: {
        include: { auditor: { select: { name: true, email: true } } },
      },
      items: {
        include: {
          asset: {
            select: {
              name: true,
              assetTag: true,
              serialNumber: true,
              location: true,
              status: true,
            },
          },
          verifier: { select: { name: true } },
        },
      },
    },
  });

  if (!cycle) throw new ApiError(404, 'Audit Cycle not found');
  assertCanView(cycle, user);

  const missing = cycle.items.filter((i) => i.status === 'MISSING');
  const damaged = cycle.items.filter((i) => i.status === 'DAMAGED');
  const verified = cycle.items.filter((i) => i.status === 'VERIFIED');
  const notVerified = cycle.items.filter((i) => i.status === 'NOT_VERIFIED');

  return {
    cycleName: cycle.name,
    department: cycle.department?.name || 'All Departments',
    location: cycle.location || 'All Locations',
    startDate: cycle.startDate,
    endDate: cycle.endDate,
    status: cycle.status,
    createdBy: cycle.creator.name,
    closedBy: cycle.closer?.name || null,
    closedAt: cycle.closedAt,
    auditors: cycle.assignments.map((a) => a.auditor.name),
    summary: {
      totalItems: cycle.items.length,
      verifiedCount: verified.length,
      missingCount: missing.length,
      damagedCount: damaged.length,
      unverifiedCount: notVerified.length,
    },
    missingAssets: missing.map((item) => ({
      name: item.asset.name,
      tag: item.asset.assetTag,
      location: item.asset.location,
      remarks: item.remarks,
      verifier: item.verifier?.name || 'Unassigned',
      verifiedAt: item.verifiedAt,
    })),
    damagedAssets: damaged.map((item) => ({
      name: item.asset.name,
      tag: item.asset.assetTag,
      location: item.asset.location,
      remarks: item.remarks,
      photo: item.photo,
      verifier: item.verifier?.name || 'Unassigned',
      verifiedAt: item.verifiedAt,
    })),
    allAuditedItems: cycle.items.map((item) => ({
      name: item.asset.name,
      tag: item.asset.assetTag,
      status: item.status,
      remarks: item.remarks,
      verifier: item.verifier?.name || 'Unassigned',
      verifiedAt: item.verifiedAt,
    })),
  };
};
