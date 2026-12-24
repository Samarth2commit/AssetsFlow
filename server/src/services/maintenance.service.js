import prisma from '../config/db.js';
import { ApiError } from '../utils/apiError.js';
import { forViewer } from '../utils/employeeView.js';
import { listOrder } from '../utils/listOrder.js';
import { logAction } from '../utils/auditLogger.js';
import { findOpenAllocation, hasOpenRepair, lockAsset, setAssetStatus } from './assetState.js';

// The only allowed steps, and who may take them. Every repair endpoint goes through transition().
const STEPS = {
  APPROVED: { from: ['PENDING'], technician: false },
  REJECTED: { from: ['PENDING'], technician: false },
  TECHNICIAN_ASSIGNED: { from: ['APPROVED', 'TECHNICIAN_ASSIGNED'], technician: false },
  IN_PROGRESS: { from: ['TECHNICIAN_ASSIGNED'], technician: true },
  RESOLVED: { from: ['IN_PROGRESS'], technician: true },
};

const label = (status) => status.replace(/_/g, ' ').toLowerCase();

const assertCanMove = (request, toStatus, actor) => {
  const step = STEPS[toStatus];
  if (!step) {
    throw new ApiError(400, `A request cannot be moved to ${label(toStatus)}`);
  }
  const isManager = ['ADMIN', 'ASSET_MANAGER'].includes(actor.role);
  const isTechnician = step.technician && request.technicianId === actor.uuid;
  if (!isManager && !isTechnician) {
    throw new ApiError(403, `Access Denied: Only ${step.technician ? 'the assigned technician or a manager' : 'Admins or Asset Managers'} can do this`);
  }
  if (!step.from.includes(request.status)) {
    throw new ApiError(400, `A request that is ${label(request.status)} cannot be moved to ${label(toStatus)}`);
  }
};

const MAX_WAITING = 10; // for one Employee

class MaintenanceService {
  /**
   * Get paginated & filterable maintenance requests
   */
  async getRequests(query, user) {
    const page = parseInt(query.page) || 1;
    const limit = parseInt(query.limit) || 20;
    const skip = (page - 1) * limit;

    // Conditions are combined with AND, so search never widens what the role may see.
    const where = { AND: [] };

    // Role-based scoping
    if (user.role === 'EMPLOYEE') {
      where.AND.push({ OR: [{ raisedById: user.uuid }, { technicianId: user.uuid }] });
    } else if (user.role === 'DEPARTMENT_HEAD') {
      where.AND.push({
        OR: [
          { asset: { departmentId: user.departmentId ?? '' } },
          { raisedById: user.uuid },
          { technicianId: user.uuid },
        ],
      });
    }

    if (query.status) where.status = query.status;
    if (query.priority) where.priority = query.priority;
    if (query.assetId) where.assetId = query.assetId;
    if (query.technicianId) where.technicianId = query.technicianId;

    if (query.search) {
      const search = query.search.trim();
      where.AND.push({
        OR: [
          { description: { contains: search, mode: 'insensitive' } },
          { asset: { name: { contains: search, mode: 'insensitive' } } },
          { asset: { assetTag: { contains: search, mode: 'insensitive' } } },
        ],
      });
    }

    const [requests, totalCount] = await Promise.all([
      prisma.maintenanceRequest.findMany({
        where,
        include: {
          asset: {
            select: {
              id: true,
              name: true,
              assetTag: true,
              status: true,
              departmentId: true,
              location: true,
            },
          },
          raisedBy: { select: { uuid: true, name: true, email: true } },
          approvedBy: { select: { uuid: true, name: true } },
          technician: { select: { uuid: true, name: true, email: true } },
        },
        orderBy: listOrder('MaintenanceRequest', query, 'createdAt'),
        skip,
        take: limit,
      }),
      prisma.maintenanceRequest.count({ where }),
    ]);

    const totalPages = Math.ceil(totalCount / limit);

    return {
      data: requests,
      meta: {
        page,
        limit,
        total: totalCount,
        totalPages,
      },
    };
  }

  /**
   * Get single request details
   */
  async getRequestById(id, user) {
    const request = await prisma.maintenanceRequest.findUnique({
      where: { id },
      include: {
        asset: {
          include: {
            category: true,
            department: true,
          },
        },
        raisedBy: { select: { uuid: true, name: true, email: true } },
        approvedBy: { select: { uuid: true, name: true } },
        technician: { select: { uuid: true, name: true, email: true } },
      },
    });

    if (!request) {
      throw new ApiError(404, 'Maintenance request not found');
    }

    // Role-scoping validation
    const isInvolved = [request.raisedById, request.technicianId].includes(user.uuid);
    if (user.role === 'EMPLOYEE' && !isInvolved) {
      throw new ApiError(403, 'Access Denied: You cannot view this request');
    }
    if (user.role === 'DEPARTMENT_HEAD' && !isInvolved && request.asset.departmentId !== user.departmentId) {
      throw new ApiError(403, 'Access Denied: Asset does not belong to your department');
    }

    return { ...request, asset: forViewer(request.asset, user) };
  }

  /**
   * Raise maintenance request
   */
  async createRequest(data, actor) {
    const asset = await prisma.asset.findUnique({ where: { id: data.assetId } });
    if (!asset) {
      throw new ApiError(404, 'Asset not found');
    }

    if (asset.deletedAt) {
      throw new ApiError(400, 'Cannot raise maintenance for a soft-deleted asset');
    }

    // Each request alerts every manager, so one person cannot flood them
    if (actor.role === 'EMPLOYEE' && await prisma.maintenanceRequest.count({ where: { raisedById: actor.uuid, status: 'PENDING' } }) >= MAX_WAITING) {
      throw new ApiError(429, `You already have ${MAX_WAITING} reports waiting for review. Please wait for an answer first.`);
    }

    const request = await prisma.maintenanceRequest.create({
      data: {
        assetId: data.assetId,
        raisedById: actor.uuid,
        priority: data.priority || 'MEDIUM',
        description: data.description,
        photo: data.photo || null,
        status: 'PENDING',
      },
      include: {
        asset: true,
      },
    });

    // Notify Asset Managers / Admins
    const managers = await prisma.user.findMany({
      where: { role: { in: ['ADMIN', 'ASSET_MANAGER'] } },
      select: { uuid: true },
    });

    for (const mgr of managers) {
      await prisma.notification.create({
        data: {
          userId: mgr.uuid,
          type: 'MAINTENANCE_REQUESTED',
          message: `New Maintenance Request raised for ${asset.name} (${asset.assetTag}) - Priority: ${request.priority}`,
          relatedEntityId: request.id,
        },
      });
    }

    // Log action
    await logAction({
      actorId: actor.uuid,
      action: 'MAINTENANCE_REQUESTED',
      entityType: 'MaintenanceRequest',
      entityId: request.id,
      metadata: { assetTag: asset.assetTag, priority: request.priority },
    });

    return { ...request, asset: forViewer(request.asset, actor) };
  }

  /**
   * Move a request one step. Checks the role and order, updates the request, then runs
   * `changeAsset` in the same transaction. The asset lock keeps simultaneous steps in order.
   */
  async transition(id, toStatus, actor, data = {}, changeAsset = async () => {}) {
    const request = await prisma.maintenanceRequest.findUnique({ where: { id }, include: { asset: true } });
    if (!request) {
      throw new ApiError(404, 'Request not found');
    }

    const updated = await prisma.$transaction(async (tx) => {
      const asset = await lockAsset(tx, request.assetId);
      const current = await tx.maintenanceRequest.findUnique({ where: { id } });
      assertCanMove(current, toStatus, actor);
      const result = await tx.maintenanceRequest.update({
        where: { id },
        data: { ...data, status: toStatus },
        include: { technician: { select: { uuid: true, name: true } } },
      });
      await changeAsset(tx, asset);
      return result;
    });

    return { request, updated };
  }

  async notify(userId, type, message, relatedEntityId) {
    await prisma.notification.create({ data: { userId, type, message, relatedEntityId, link: '/maintenance' } });
  }

  async log(actor, action, request, metadata = {}) {
    await logAction({
      actorId: actor.uuid,
      action,
      entityType: 'MaintenanceRequest',
      entityId: request.id,
      metadata: { assetTag: request.asset.assetTag, ...metadata },
    });
  }

  /**
   * Approve a request. The asset is under maintenance from this point.
   */
  async approveRequest(id, actor) {
    const { request, updated } = await this.transition(id, 'APPROVED', actor, { approvedById: actor.uuid }, async (tx, asset) => {
      if (asset.deletedAt || ['LOST', 'RETIRED', 'DISPOSED'].includes(asset.status)) {
        throw new ApiError(400, `Cannot repair an asset that is ${asset.deletedAt ? 'deleted' : label(asset.status)}`);
      }
      await setAssetStatus(tx, asset, 'UNDER_MAINTENANCE', actor.uuid, `Maintenance request ${id} approved`);
    });

    await this.notify(request.raisedById, 'MAINTENANCE_APPROVED', `Your maintenance request for asset ${request.asset.name} has been APPROVED.`, id);
    await this.log(actor, 'MAINTENANCE_APPROVED', request);
    return updated;
  }

  /**
   * Reject a request
   */
  async rejectRequest(id, data, actor) {
    const reason = data.rejectedReason || 'Not specified';
    const { request, updated } = await this.transition(id, 'REJECTED', actor, { resolutionNotes: reason });

    await this.notify(request.raisedById, 'MAINTENANCE_REJECTED', `Your maintenance request for asset ${request.asset.name} has been REJECTED. Reason: ${reason}`, id);
    await this.log(actor, 'MAINTENANCE_REJECTED', request, { reason });
    return updated;
  }

  /**
   * Assign, or reassign, a technician
   */
  async assignTechnician(id, data, actor) {
    const technician = await prisma.user.findUnique({ where: { uuid: data.technicianId } });
    if (technician?.status !== 'ACTIVE') {
      throw new ApiError(400, 'The selected technician does not exist or is inactive');
    }
    const { request, updated } = await this.transition(id, 'TECHNICIAN_ASSIGNED', actor, { technicianId: technician.uuid });

    await this.notify(technician.uuid, 'TECHNICIAN_ASSIGNED', `You have been assigned to repair asset ${request.asset.name} (${request.asset.assetTag}).`, id);
    await this.log(actor, 'MAINTENANCE_TECHNICIAN_ASSIGNED', request, { technician: technician.name });
    return updated;
  }

  /**
   * Start work
   */
  async startMaintenance(id, actor) {
    const { request, updated } = await this.transition(id, 'IN_PROGRESS', actor);
    await this.notify(request.raisedById, 'MAINTENANCE_STARTED', `Repair work has started on asset ${request.asset.name}.`, id);
    return updated;
  }

  /**
   * Resolve a request. The asset goes back to its holder if it has one, otherwise to inventory.
   */
  async resolveRequest(id, data, actor) {
    const changes = { resolutionNotes: data.resolutionNotes, repairCost: data.repairCost ?? null, completedAt: new Date() };
    const { request, updated } = await this.transition(id, 'RESOLVED', actor, changes, async (tx, asset) => {
      // Leave it alone if another repair is open, or if it was marked lost or retired meanwhile.
      if (asset.status !== 'UNDER_MAINTENANCE' || (await hasOpenRepair(tx, asset.id))) return;
      const held = await findOpenAllocation(tx, asset.id);
      await setAssetStatus(tx, asset, held ? 'ALLOCATED' : 'AVAILABLE', actor.uuid, `Maintenance request ${id} resolved`);
    });

    await this.notify(request.raisedById, 'MAINTENANCE_COMPLETED', `Your maintenance request for asset ${request.asset.name} is RESOLVED. Notes: ${data.resolutionNotes}`, id);
    await this.log(actor, 'MAINTENANCE_RESOLVED', request, { notes: data.resolutionNotes });
    return updated;
  }

  /**
   * Generic status change used by the board. Same rules as the dedicated endpoints.
   */
  async updateRequestStatus(id, data, actor) {
    const request = await prisma.maintenanceRequest.findUnique({ where: { id } });
    if (!request) {
      throw new ApiError(404, 'Request not found');
    }
    assertCanMove(request, data.status, actor);

    switch (data.status) {
      case 'APPROVED':
        return this.approveRequest(id, actor);
      case 'REJECTED':
        return this.rejectRequest(id, data, actor);
      case 'TECHNICIAN_ASSIGNED':
        if (!data.technicianId) throw new ApiError(400, 'Choose a technician');
        return this.assignTechnician(id, data, actor);
      case 'IN_PROGRESS':
        return this.startMaintenance(id, actor);
      default: // RESOLVED, the only step left after assertCanMove
        if (!data.resolutionNotes) throw new ApiError(400, 'Resolution notes are required');
        return this.resolveRequest(id, data, actor);
    }
  }
}

export default new MaintenanceService();
