import prisma from '../config/db.js';
import { ApiError } from '../utils/apiError.js';
import { forViewer } from '../utils/employeeView.js';
import { listOrder } from '../utils/listOrder.js';
import {
  OPEN_ALLOCATION, closeAllocation, findOpenAllocation, hasOpenRepair, isOverdue, lockAsset, setAssetStatus,
} from './assetState.js';

const assertDepartment = (actor, departmentId, message) => {
  if (actor.role === 'DEPARTMENT_HEAD' && (!actor.departmentId || departmentId !== actor.departmentId)) {
    throw new ApiError(403, `Access Denied: ${message}`);
  }
};

const heldBy = (allocation) =>
  new ApiError(409, `This asset is currently held by ${allocation.employee.name}. You can request a transfer instead.`, [
    { code: 'ASSET_HELD', allocationId: allocation.id, holderId: allocation.employee.uuid, holderName: allocation.employee.name },
  ]);

class AllocationService {
  /**
   * Fetch Allocations list (Paginated, Searchable, Filtered)
   */
  async getAllocations(query, user) {
    const page = parseInt(query.page) || 1;
    const limit = parseInt(query.limit) || 10;
    const skip = (page - 1) * limit;


    // Construct filters
    // Every condition goes into AND, so a search or filter can only narrow what the role may see.
    const where = { deletedAt: null, AND: [] };

    // Search mapping
    if (query.search) {
      const contains = { contains: query.search, mode: 'insensitive' };
      where.AND.push({
        OR: [
          { asset: { name: contains } },
          { asset: { assetTag: contains } },
          { asset: { serialNumber: contains } },
          { asset: { qrCode: contains } },
          { employee: { name: contains } },
          { department: { name: contains } },
        ],
      });
    }

    // Role-based Read Scope
    if (user.role === 'DEPARTMENT_HEAD') {
      // Scoped to allocations within their department OR allocated by them
      where.AND.push({ OR: [{ departmentId: user.departmentId ?? '' }, { allocatedById: user.uuid }] });
    } else if (user.role === 'EMPLOYEE') {
      where.AND.push({ employeeId: user.uuid });
    }

    // Apply filters
    if (query.departmentId) {
      where.departmentId = query.departmentId;
    }
    if (query.employeeId) {
      where.employeeId = query.employeeId;
    }
    if (query.status) {
      where.status = query.status;
    }
    if (query.categoryId) {
      where.asset = { ...where.asset, categoryId: query.categoryId };
    }
    if (query.assetStatus) {
      where.asset = { ...where.asset, status: query.assetStatus };
    }

    if (query.startDate || query.endDate) {
      where.allocatedDate = {};
      if (query.startDate) {
        where.allocatedDate.gte = new Date(query.startDate);
      }
      if (query.endDate) {
        where.allocatedDate.lte = new Date(query.endDate);
      }
    }

    // Query DB
    const [allocations, totalCount] = await Promise.all([
      prisma.allocation.findMany({
        where,
        include: {
          asset: {
            include: {
              category: { select: { id: true, name: true } },
            },
          },
          employee: { select: { uuid: true, name: true, email: true, role: true } },
          department: { select: { id: true, name: true, code: true } },
          allocatedBy: { select: { uuid: true, name: true, email: true } },
        },
        orderBy: listOrder('Allocation', query, 'createdAt'),
        skip,
        take: limit,
      }),
      prisma.allocation.count({ where }),
    ]);

    // Map allocations to calculate isOverdue dynamically
    const formatted = allocations.map((alloc) => ({ ...alloc, asset: forViewer(alloc.asset, user), isOverdue: isOverdue(alloc) }));

    const totalPages = Math.ceil(totalCount / limit);

    return {
      data: formatted,
      meta: {
        page,
        limit,
        total: totalCount,
        totalPages,
      },
    };
  }

  /**
   * Fetch Single Allocation details
   */
  async getAllocationById(id, user) {
    const alloc = await prisma.allocation.findUnique({
      where: { id },
      include: {
        asset: {
          include: {
            category: { select: { id: true, name: true } },
          },
        },
        employee: { select: { uuid: true, name: true, email: true, role: true, departmentId: true } },
        department: { select: { id: true, name: true, code: true } },
        allocatedBy: { select: { uuid: true, name: true, email: true } },
        transfers: {
          include: {
            requestedBy: { select: { uuid: true, name: true } },
            requestedTo: { select: { uuid: true, name: true } },
          },
          orderBy: { requestedAt: 'desc' },
        },
        returns: {
          include: {
            requestedBy: { select: { uuid: true, name: true } },
          },
          orderBy: { requestedAt: 'desc' },
        },
      },
    });

    if (!alloc) {
      throw new ApiError(404, 'Allocation details not found');
    }

    // Role-based Read Scope check
    if (user.role === 'DEPARTMENT_HEAD' && alloc.departmentId !== user.departmentId && alloc.allocatedById !== user.uuid) {
      throw new ApiError(403, 'Access Denied: Allocation belongs to a different department');
    } else if (user.role === 'EMPLOYEE' && alloc.employeeId !== user.uuid) {
      throw new ApiError(403, 'Access Denied: You can only view your own allocations');
    }

    return { ...alloc, asset: forViewer(alloc.asset, user), isOverdue: isOverdue(alloc) };
  }

  /** The person receiving an asset, if this user may allocate to them */
  async getRecipient(employeeId, actor) {
    // Fetch employee to capture departmentId snapshot
    const employee = await prisma.user.findUnique({
      where: { uuid: employeeId },
      include: { department: true },
    });

    if (!employee || employee.status !== 'ACTIVE') {
      throw new ApiError(400, 'Selected employee user is inactive or does not exist');
    }

    // Department Head boundary check — can only allocate to their own dept's employees
    if (actor.role === 'DEPARTMENT_HEAD') {
      if (!actor.departmentId) {
        throw new ApiError(403, 'Access Denied: Department Head must belong to a department to allocate assets');
      }
      if (employee.departmentId !== actor.departmentId) {
        throw new ApiError(403, 'Access Denied: Department Head can only allocate assets to employees within their own department');
      }
    }
    return employee;
  }

  /**
   * Allocate an Asset (Admin / Asset Manager only)
   */
  async allocate(data, actor) {
    const employee = await this.getRecipient(data.employeeId, actor);
    return prisma.$transaction((tx) => this.allocateIn(tx, data, employee, actor));
  }

  /** Allocate inside a transaction the caller has started, so several can succeed or fail together. */
  async allocateIn(tx, data, employee, actor) {
    const snapshotDeptId = employee.departmentId || data.departmentId;
    if (!snapshotDeptId) {
      throw new ApiError(400, 'Allocation department must be specified (employee does not belong to a department)');
    }

    const asset = await lockAsset(tx, data.assetId);
    if (asset.deletedAt) {
      throw new ApiError(400, 'Cannot allocate a soft-deleted asset');
    }
    if (asset.departmentId) {
      assertDepartment(actor, asset.departmentId, 'Department Head can only allocate assets from their own department');
    }
    const held = await findOpenAllocation(tx, asset.id);
    if (held) throw heldBy(held);
    if (asset.isBookable) {
      throw new ApiError(409, 'This asset is shared through Bookings. Turn off "Bookable" on the asset before allocating it to one person.');
    }
    if (asset.status !== 'AVAILABLE') {
      throw new ApiError(409, `This asset cannot be allocated while it is ${asset.status.replace(/_/g, ' ').toLowerCase()}.`);
    }

    // 1. Create Allocation row
    const allocation = await tx.allocation.create({
      data: {
        assetId: data.assetId,
        employeeId: data.employeeId,
        departmentId: snapshotDeptId,
        allocatedById: actor.uuid,
        expectedReturnDate: data.expectedReturnDate ? new Date(data.expectedReturnDate) : null,
        conditionAtAllocation: data.conditionAtAllocation || 'NEW',
        status: 'ACTIVE',
        returnNotes: data.remarks || null,
      },
    });

    // 2. Flip Asset status
    await tx.asset.update({ where: { id: asset.id }, data: { allocatedToId: data.employeeId } });
    await setAssetStatus(tx, asset, 'ALLOCATED', actor.uuid, `Allocated to ${employee.name}`);

    // 3. Log Event
    await tx.allocationEvent.create({
      data: {
        assetId: data.assetId,
        allocationId: allocation.id,
        eventType: 'ALLOCATED',
        actorId: actor.uuid,
        metadata: {
          employeeId: data.employeeId,
          employeeName: employee.name,
          condition: data.conditionAtAllocation || 'NEW',
          expectedReturnDate: data.expectedReturnDate || null,
        },
      },
    });

    // 4. Log Audit
    await tx.auditLog.create({
      data: {
        actorId: actor.uuid,
        action: 'ASSET_ALLOCATED',
        entityType: 'Allocation',
        entityId: allocation.id,
        metadata: { assetId: data.assetId, employeeId: data.employeeId, tag: asset.assetTag },
      },
    });

    // 5. Send Notification
    await tx.notification.create({
      data: {
        userId: data.employeeId,
        type: 'ASSET_ALLOCATED',
        message: `Asset ${asset.name} (${asset.assetTag}) has been allocated to you. Expected return: ${data.expectedReturnDate ? new Date(data.expectedReturnDate).toLocaleDateString() : 'None'}`,
        relatedEntityId: allocation.id,
      },
    });

    return allocation;
  }

  /**
   * Edit allocation settings (expected return, notes)
   */
  async updateAllocation(id, data, actor) {
    const alloc = await prisma.allocation.findUnique({ where: { id } });
    if (!alloc) {
      throw new ApiError(404, 'Allocation details not found');
    }
    assertDepartment(actor, alloc.departmentId, 'Allocation belongs to a different department');

    if (!OPEN_ALLOCATION.includes(alloc.status)) {
      throw new ApiError(400, 'Cannot edit closed allocation records');
    }

    const expectedReturnDate = data.expectedReturnDate ? new Date(data.expectedReturnDate) : alloc.expectedReturnDate;
    // Extending the date clears the overdue flag; the scheduler sets it again if the new date passes.
    const status = alloc.status === 'OVERDUE' && !isOverdue({ ...alloc, expectedReturnDate }) ? 'ACTIVE' : alloc.status;

    return prisma.allocation.update({
      where: { id },
      data: { expectedReturnDate, status, returnNotes: data.notes !== undefined ? data.notes : alloc.returnNotes },
    });
  }

  /**
   * Request Transfer of an allocated asset
   */
  async requestTransfer(data, actor) {
    const alloc = await prisma.allocation.findUnique({
      where: { id: data.allocationId },
      include: { asset: true, employee: true },
    });

    if (!alloc) {
      throw new ApiError(404, 'Source allocation record not found');
    }

    if (alloc.status !== 'ACTIVE' && alloc.status !== 'OVERDUE') {
      throw new ApiError(400, 'Transfer requests can only be initiated on ACTIVE or OVERDUE allocations');
    }

    // Role check: Employee can only request transfers of assets currently allocated to themselves
    if (actor.role === 'EMPLOYEE' && alloc.employeeId !== actor.uuid) {
      throw new ApiError(403, 'Access Denied: You cannot request a transfer for an asset allocated to someone else');
    }

    const targetUser = await prisma.user.findUnique({
      where: { uuid: data.requestedToId },
      include: { department: true },
    });

    if (!targetUser || targetUser.status !== 'ACTIVE') {
      throw new ApiError(400, 'Target proposed employee does not exist or is inactive');
    }

    if (actor.role === 'DEPARTMENT_HEAD' && alloc.departmentId !== actor.departmentId) {
      assertDepartment(actor, targetUser.departmentId, 'The transfer must involve your own department');
    }

    if (alloc.employeeId === targetUser.uuid) {
      throw new ApiError(400, 'Cannot transfer an asset to the current holder');
    }

    return await prisma.$transaction(async (tx) => {
      await lockAsset(tx, alloc.assetId);
      const current = await findOpenAllocation(tx, alloc.assetId);
      if (current?.id !== alloc.id || current.status === 'TRANSFER_PENDING') {
        throw new ApiError(409, 'This allocation changed a moment ago. Refresh and try again.');
      }

      // 1. Create TransferRequest
      const req = await tx.transferRequest.create({
        data: {
          allocationId: data.allocationId,
          assetId: alloc.assetId,
          requestedById: actor.uuid,
          requestedToId: data.requestedToId,
          currentHolderId: alloc.employeeId,
          newHolderId: data.requestedToId,
          reason: data.reason || null,
          status: 'REQUESTED',
        },
      });

      // 2. Set source Allocation state to TRANSFER_PENDING
      await tx.allocation.update({
        where: { id: data.allocationId },
        data: { status: 'TRANSFER_PENDING' },
      });

      // 3. Write event
      await tx.allocationEvent.create({
        data: {
          assetId: alloc.assetId,
          allocationId: alloc.id,
          eventType: 'TRANSFER_REQUESTED',
          actorId: actor.uuid,
          metadata: {
            transferRequestId: req.id,
            fromHolder: alloc.employee.name,
            toHolder: targetUser.name,
            reason: data.reason,
          },
        },
      });

      // 4. Send Notifications
      // To target proposed new holder
      await tx.notification.create({
        data: {
          userId: targetUser.uuid,
          type: 'TRANSFER_REQUESTED',
          message: `Asset ${alloc.asset.name} (${alloc.asset.assetTag}) transfer request raised to you by ${actor.name}.`,
          relatedEntityId: req.id,
        },
      });

      // If there is a department head for the target or source department, we'll notify them too
      if (targetUser.department?.headId) {
        await tx.notification.create({
          data: {
            userId: targetUser.department.headId,
            type: 'TRANSFER_REQUESTED',
            message: `Transfer request pending approval: ${alloc.asset.name} from ${alloc.employee.name} to ${targetUser.name}.`,
            relatedEntityId: req.id,
          },
        });
      }

      return req;
    });
  }

  /**
   * Approve Transfer request (Admin / Manager / Scoped Department Head)
   */
  async approveTransfer(id, actor) {
    const req = await prisma.transferRequest.findUnique({
      where: { id },
      include: {
        allocation: { include: { employee: true } },
        asset: true,
        requestedBy: true,
        requestedTo: { include: { department: true } },
      },
    });

    if (!req) {
      throw new ApiError(404, 'Transfer request not found');
    }

    if (req.status !== 'REQUESTED') {
      throw new ApiError(400, 'This transfer request is already processed');
    }

    // Role checking
    if (actor.role === 'DEPARTMENT_HEAD') {
      // Must belong to head's department (either current holder or proposed new holder)
      const currentDeptId = req.allocation.departmentId;
      const targetDeptId = req.requestedTo.departmentId;
      if (currentDeptId !== actor.departmentId && targetDeptId !== actor.departmentId) {
        throw new ApiError(403, 'Access Denied: Department Head can only approve transfers related to their own department');
      }
    }

    if (!req.requestedTo.departmentId) {
      throw new ApiError(400, 'Target employee must be assigned to a department to receive transfers');
    }

    return await prisma.$transaction(async (tx) => {
      const now = new Date();

      await lockAsset(tx, req.assetId);
      const { count } = await tx.transferRequest.updateMany({
        where: { id, status: 'REQUESTED' },
        data: { status: 'COMPLETED', completedAt: now, approvedAt: now, approvedById: actor.uuid },
      });
      if (count === 0) throw new ApiError(400, 'This transfer request is already processed');

      // 1. Close old Allocation
      await closeAllocation(tx, req.allocation, {
        status: 'RETURNED', returnedDate: now, conditionAtReturn: req.allocation.conditionAtAllocation,
      }, actor.uuid, 'The asset was transferred to someone else');

      // 2. Create new Allocation row
      const newAllocation = await tx.allocation.create({
        data: {
          assetId: req.assetId,
          employeeId: req.newHolderId,
          departmentId: req.requestedTo.departmentId,
          allocatedById: actor.uuid,
          allocatedDate: now,
          conditionAtAllocation: req.allocation.conditionAtAllocation || 'NEW',
          status: 'ACTIVE',
        },
      });

      // 4. Update Asset currently allocated holder (stays ALLOCATED)
      await tx.asset.update({
        where: { id: req.assetId },
        data: {
          allocatedToId: req.newHolderId,
        },
      });

      // 5. Add timeline event
      await tx.allocationEvent.create({
        data: {
          assetId: req.assetId,
          allocationId: newAllocation.id,
          eventType: 'TRANSFER_APPROVED',
          actorId: actor.uuid,
          metadata: {
            transferRequestId: id,
            fromHolder: req.allocation.employee.name,
            toHolder: req.requestedTo.name,
          },
        },
      });

      // 6. Write Audit Log
      await tx.auditLog.create({
        data: {
          actorId: actor.uuid,
          action: 'TRANSFER_APPROVED',
          entityType: 'TransferRequest',
          entityId: id,
          metadata: { assetId: req.assetId, from: req.currentHolderId, to: req.newHolderId },
        },
      });

      // 7. Write Notifications
      // Notify old holder
      await tx.notification.create({
        data: {
          userId: req.currentHolderId,
          type: 'TRANSFER_COMPLETED',
          message: `Asset ${req.asset.name} has been transferred and registered to ${req.requestedTo.name}.`,
          relatedEntityId: newAllocation.id,
        },
      });

      // Notify new holder
      await tx.notification.create({
        data: {
          userId: req.newHolderId,
          type: 'TRANSFER_COMPLETED',
          message: `Asset ${req.asset.name} has been successfully transferred to you and is now active.`,
          relatedEntityId: newAllocation.id,
        },
      });

      return newAllocation;
    });
  }

  /**
   * Reject Transfer request (Admin / Manager / Scoped Department Head)
   */
  async rejectTransfer(id, reason, actor) {
    const req = await prisma.transferRequest.findUnique({
      where: { id },
      include: {
        allocation: { include: { employee: true } },
        asset: true,
      },
    });

    if (!req) {
      throw new ApiError(404, 'Transfer request not found');
    }

    if (req.status !== 'REQUESTED') {
      throw new ApiError(400, 'This transfer request is already processed');
    }

    // Role check
    if (actor.role === 'DEPARTMENT_HEAD') {
      const currentDeptId = req.allocation.departmentId;
      if (currentDeptId !== actor.departmentId) {
        throw new ApiError(403, 'Access Denied: Department Head can only reject transfers related to their own department');
      }
    }

    return await prisma.$transaction(async (tx) => {
      await lockAsset(tx, req.assetId);
      const current = await tx.transferRequest.findUnique({ where: { id } });
      if (current.status !== 'REQUESTED') throw new ApiError(400, 'This transfer request is already processed');

      // 1. Reopen the allocation, still overdue if its date has passed
      await tx.allocation.update({
        where: { id: req.allocationId },
        data: { status: isOverdue(req.allocation) ? 'OVERDUE' : 'ACTIVE' },
      });

      // 2. Reject Transfer Request
      const updatedReq = await tx.transferRequest.update({
        where: { id },
        data: {
          status: 'REJECTED',
          rejectedReason: reason || 'Transfer request rejected by manager',
        },
      });

      // 3. Write event log
      await tx.allocationEvent.create({
        data: {
          assetId: req.assetId,
          allocationId: req.allocationId,
          eventType: 'TRANSFER_REJECTED',
          actorId: actor.uuid,
          metadata: {
            transferRequestId: id,
            rejectedReason: reason,
          },
        },
      });

      // 4. Notify requester
      await tx.notification.create({
        data: {
          userId: req.requestedById,
          type: 'TRANSFER_REJECTED',
          message: `Transfer request for asset ${req.asset.name} was rejected. Reason: ${reason || 'None provided'}`,
          relatedEntityId: req.id,
        },
      });

      return updatedReq;
    });
  }

  /**
   * Request Return of an allocated asset
   */
  async requestReturn(data, actor, photoUrl) {
    const alloc = await prisma.allocation.findUnique({
      where: { id: data.allocationId },
      include: { asset: true, employee: true },
    });

    if (!alloc) {
      throw new ApiError(404, 'Allocation record not found');
    }

    if (alloc.status !== 'ACTIVE' && alloc.status !== 'OVERDUE') {
      throw new ApiError(400, 'Return requests can only be made on ACTIVE or OVERDUE allocations');
    }

    if (alloc.employeeId !== actor.uuid) {
      assertDepartment(actor, alloc.departmentId, 'Allocation belongs to a different department');
    }

    // Employees can only request return of assets allocated to themselves
    if (actor.role === 'EMPLOYEE' && alloc.employeeId !== actor.uuid) {
      throw new ApiError(403, 'Access Denied: You cannot request to return someone else\'s asset');
    }

    return await prisma.$transaction(async (tx) => {
      await lockAsset(tx, alloc.assetId);
      if (await tx.returnRequest.count({ where: { allocationId: alloc.id, status: 'REQUESTED' } })) {
        throw new ApiError(409, 'A return request for this asset is already waiting for review');
      }

      // 1. Create ReturnRequest
      const req = await tx.returnRequest.create({
        data: {
          allocationId: data.allocationId,
          assetId: alloc.assetId,
          requestedById: actor.uuid,
          condition: data.condition || 'GOOD',
          notes: data.notes || null,
          photoUrl: photoUrl || null,
          status: 'REQUESTED',
        },
      });

      // 2. Add Timeline event
      await tx.allocationEvent.create({
        data: {
          assetId: alloc.assetId,
          allocationId: alloc.id,
          eventType: 'RETURN_REQUESTED',
          actorId: actor.uuid,
          metadata: {
            returnRequestId: req.id,
            condition: data.condition,
            notes: data.notes,
          },
        },
      });

      // 3. Write Notification to system managers
      const managers = await tx.user.findMany({
        where: { role: { in: ['ADMIN', 'ASSET_MANAGER'] } },
      });

      for (const mgr of managers) {
        await tx.notification.create({
          data: {
            userId: mgr.uuid,
            type: 'RETURN_REQUESTED',
            message: `Return request pending review for asset ${alloc.asset.name} from employee ${alloc.employee.name}.`,
            relatedEntityId: req.id,
          },
        });
      }

      return req;
    });
  }

  /**
   * Approve Return request (Admin / Manager only)
   */
  async approveReturn(id, actor) {
    const req = await prisma.returnRequest.findUnique({
      where: { id },
      include: {
        allocation: { include: { employee: true } },
        asset: true,
      },
    });

    if (!req) {
      throw new ApiError(404, 'Return request not found');
    }

    if (req.status !== 'REQUESTED') {
      throw new ApiError(400, 'This return request is already processed');
    }

    return await prisma.$transaction((tx) => this.completeReturn(tx, req, actor));
  }

  /**
   * Take an asset back in one step, for managers who have it in hand.
   */
  async returnNow(allocationId, data, actor) {
    const allocation = await prisma.allocation.findUnique({
      where: { id: allocationId },
      include: { employee: true, asset: true },
    });
    if (!allocation) {
      throw new ApiError(404, 'Allocation record not found');
    }

    return await prisma.$transaction(async (tx) => {
      await lockAsset(tx, allocation.assetId);
      if (await tx.returnRequest.count({ where: { allocationId, status: 'REQUESTED' } })) {
        throw new ApiError(409, 'A return request is already waiting. Review it under Return Requests.');
      }
      const req = await tx.returnRequest.create({
        data: {
          allocationId, assetId: allocation.assetId, requestedById: actor.uuid,
          condition: data.condition, notes: data.notes || null,
        },
      });
      return this.completeReturn(tx, { ...req, allocation, asset: allocation.asset }, actor);
    });
  }

  /**
   * Close the allocation behind a return and decide what happens to the asset next.
   */
  async completeReturn(tx, req, actor) {
    const now = new Date();
    const asset = await lockAsset(tx, req.assetId);
    const open = await findOpenAllocation(tx, req.assetId);
    if (open?.id !== req.allocationId) {
      throw new ApiError(400, 'This allocation is already closed, so the return no longer applies');
    }

    const { count } = await tx.returnRequest.updateMany({
      where: { id: req.id, status: 'REQUESTED' },
      data: { status: 'APPROVED', reviewedById: actor.uuid, reviewedAt: now },
    });
    if (count === 0) throw new ApiError(400, 'This return request is already processed');

    await closeAllocation(tx, open, {
      status: 'RETURNED', returnedDate: now, conditionAtReturn: req.condition,
    }, actor.uuid, 'The asset was returned');

    // A damaged return needs a ticket, or nothing would ever bring the asset back into use.
    // Accepting the return is the manager's approval of the repair.
    const damaged = ['DAMAGED', 'NEEDS_REPAIR'].includes(req.condition);
    let inRepair = await hasOpenRepair(tx, req.assetId);
    if (damaged && !inRepair) {
      await tx.maintenanceRequest.create({
        data: {
          assetId: req.assetId,
          raisedById: req.requestedById,
          approvedById: actor.uuid,
          priority: 'HIGH',
          status: 'APPROVED',
          description: `Returned ${req.condition === 'DAMAGED' ? 'damaged' : 'needing repair'}. ${req.notes || 'No notes were given.'}`,
          photo: req.photoUrl || null,
        },
      });
      inRepair = true;
    }

    const resolvedAssetStatus = inRepair ? 'UNDER_MAINTENANCE' : 'AVAILABLE';
    await setAssetStatus(tx, asset, resolvedAssetStatus, actor.uuid, `Returned by ${req.allocation.employee.name}`);

    await tx.allocationEvent.create({
      data: {
        assetId: req.assetId,
        allocationId: req.allocationId,
        eventType: 'RETURN_APPROVED',
        actorId: actor.uuid,
        metadata: { returnRequestId: req.id, condition: req.condition, resolvedAssetStatus },
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: actor.uuid,
        action: 'RETURN_APPROVED',
        entityType: 'ReturnRequest',
        entityId: req.id,
        metadata: { assetId: req.assetId, employeeId: req.allocation.employeeId, resolvedStatus: resolvedAssetStatus },
      },
    });

    await tx.notification.create({
      data: {
        userId: req.allocation.employeeId,
        type: 'RETURN_COMPLETED',
        message: `Your return of ${req.asset.name} has been approved.`,
        relatedEntityId: req.allocationId,
      },
    });

    return tx.returnRequest.findUnique({ where: { id: req.id } });
  }

  /**
   * Reject Return request (Admin / Manager only)
   */
  async rejectReturn(id, reason, actor) {
    const req = await prisma.returnRequest.findUnique({
      where: { id },
      include: {
        allocation: { include: { employee: true } },
        asset: true,
      },
    });

    if (!req) {
      throw new ApiError(404, 'Return request not found');
    }

    if (req.status !== 'REQUESTED') {
      throw new ApiError(400, 'This return request is already processed');
    }

    return await prisma.$transaction(async (tx) => {
      // 1. Mark ReturnRequest as REJECTED
      await lockAsset(tx, req.assetId);
      const current = await tx.returnRequest.findUnique({ where: { id } });
      if (current.status !== 'REQUESTED') throw new ApiError(400, 'This return request is already processed');
      const updatedReq = await tx.returnRequest.update({
        where: { id },
        data: {
          status: 'REJECTED',
          rejectedReason: reason || 'Inspection rejected',
          reviewedById: actor.uuid,
          reviewedAt: new Date(),
        },
      });

      // 2. Add event log
      await tx.allocationEvent.create({
        data: {
          assetId: req.assetId,
          allocationId: req.allocationId,
          eventType: 'RETURN_REJECTED',
          actorId: actor.uuid,
          metadata: {
            returnRequestId: id,
            rejectedReason: reason,
          },
        },
      });

      // 3. Notify requester
      await tx.notification.create({
        data: {
          userId: req.requestedById,
          type: 'RETURN_REJECTED',
          message: `Return request for asset ${req.asset.name} was rejected: ${reason || 'None provided'}`,
          relatedEntityId: req.id,
        },
      });

      return updatedReq;
    });
  }

  /**
   * Fetch chronological unified history timeline
   */
  async getAllocationHistory(query, user) {
    // Conditions are combined with AND, so a filter can never replace what the role may see.
    const where = { AND: [] };

    // Scopes
    if (user.role === 'DEPARTMENT_HEAD') {
      where.AND.push({ asset: { departmentId: user.departmentId ?? '' } });
    } else if (user.role === 'EMPLOYEE') {
      where.AND.push({ allocation: { employeeId: user.uuid } });
    }

    if (query.assetId) {
      where.assetId = query.assetId;
    }
    if (query.employeeId) {
      where.AND.push({ allocation: { employeeId: query.employeeId } });
    }

    const events = await prisma.allocationEvent.findMany({
      where,
      include: {
        asset: { select: { name: true, assetTag: true } },
        actor: { select: { name: true, email: true, role: true } },
        allocation: {
          include: {
            employee: { select: { name: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 100, // safety cap
    });

    return events;
  }

  /**
   * List transfer requests with role checks
   */
  async getTransferRequests(query, user) {
    const page = parseInt(query.page) || 1;
    const limit = parseInt(query.limit) || 10;
    const skip = (page - 1) * limit;

    const where = {};

    if (user.role === 'DEPARTMENT_HEAD') {
      where.OR = [
        { currentHolder: { departmentId: user.departmentId ?? '' } },
        { newHolder: { departmentId: user.departmentId ?? '' } },
      ];
    } else if (user.role === 'EMPLOYEE') {
      where.OR = [
        { requestedById: user.uuid },
        { requestedToId: user.uuid },
      ];
    }

    if (query.status) {
      where.status = query.status;
    }

    const [requests, total] = await Promise.all([
      prisma.transferRequest.findMany({
        where,
        include: {
          asset: { select: { id: true, name: true, assetTag: true } },
          requestedBy: { select: { name: true, email: true } },
          requestedTo: { select: { name: true, email: true } },
          currentHolder: { select: { name: true, email: true, departmentId: true } },
          newHolder: { select: { name: true, email: true, departmentId: true } },
          approvedBy: { select: { name: true } },
        },
        orderBy: { requestedAt: 'desc' },
        skip,
        take: limit,
      }),
      prisma.transferRequest.count({ where }),
    ]);

    return {
      data: requests,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * List return requests with role checks
   */
  async getReturnRequests(query, user) {
    const page = parseInt(query.page) || 1;
    const limit = parseInt(query.limit) || 10;
    const skip = (page - 1) * limit;

    const where = {};

    if (user.role === 'DEPARTMENT_HEAD') {
      where.allocation = { departmentId: user.departmentId ?? '' };
    } else if (user.role === 'EMPLOYEE') {
      where.requestedById = user.uuid;
    }

    if (query.status) {
      where.status = query.status;
    }

    const [requests, total] = await Promise.all([
      prisma.returnRequest.findMany({
        where,
        include: {
          asset: { select: { id: true, name: true, assetTag: true } },
          requestedBy: { select: { name: true, email: true } },
          allocation: { select: { departmentId: true } },
          reviewedBy: { select: { name: true } },
        },
        orderBy: { requestedAt: 'desc' },
        skip,
        take: limit,
      }),
      prisma.returnRequest.count({ where }),
    ]);

    return {
      data: requests,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }
}

export default new AllocationService();
