import prisma from '../config/db.js';
import { ApiError } from '../utils/apiError.js';
import { forViewer } from '../utils/employeeView.js';
import { listOrder } from '../utils/listOrder.js';
import { logAction } from '../utils/auditLogger.js';
import { getAssetTimeline } from './assetTimeline.service.js';
import { assetHealth, isRecentRepair } from './assetHealth.js';
import { openAuditsFor } from './audit.service.js';
import { schedulesFor } from './schedule.service.js';
import QRCode from 'qrcode';
import { assertCanChangeBookable, bookingBlocker, cancelAssetBookings, syncAssetResource } from './assetBooking.js';
import { OPEN_ALLOCATION, findByCode, findOpenAllocation, hasOpenRepair, lockAsset, markAssetLost, setAssetStatus } from './assetState.js';

// Manual changes only. ALLOCATED is normally set by allocation.service.js, never by hand; the one
// exception below puts a held asset back in use if it was left under maintenance without a repair.
const VALID_TRANSITIONS = {
  AVAILABLE: ['RESERVED', 'UNDER_MAINTENANCE', 'LOST', 'RETIRED'],
  ALLOCATED: ['LOST'],
  RESERVED: ['AVAILABLE', 'UNDER_MAINTENANCE'],
  UNDER_MAINTENANCE: ['AVAILABLE', 'ALLOCATED', 'LOST', 'RETIRED'],
  LOST: ['AVAILABLE', 'RETIRED'],
  RETIRED: ['DISPOSED'],
  DISPOSED: [], // Terminal
};

/** Department Heads work with their own department's assets and shared ones that belong to no department. */
const assertAssetScope = (asset, user) => {
  if (user.role === 'DEPARTMENT_HEAD' && asset.departmentId && asset.departmentId !== user.departmentId) {
    throw new ApiError(403, 'Access Denied: Asset does not belong to your department');
  }
};

// The open allocation, if any, so the client can act on it (return, transfer)
const openAllocationId = {
  where: { status: { in: OPEN_ALLOCATION }, deletedAt: null },
  select: { id: true, status: true, employeeId: true, expectedReturnDate: true },
};

class AssetService {
  /**
   * Fetch paginated and filterable assets
   */
  async getAssets(query, user) {
    const page = parseInt(query.page) || 1;
    const limit = parseInt(query.limit) || 20;
    const skip = (page - 1) * limit;
    const isEmployee = user.role === 'EMPLOYEE'; // may not see costs, so may not filter or sort by them either

    // Filters
    const where = {};

    // Soft delete check
    if (query.showDeleted === 'true' && ['ADMIN', 'ASSET_MANAGER'].includes(user.role)) {
      // Show all including deleted, or only deleted
    } else {
      where.deletedAt = null;
    }

    // Access Scoping Checks
    // Use AND array to stack multiple OR groups without overwriting
    if (!where.AND) where.AND = [];

    if (user.role === 'DEPARTMENT_HEAD') {
      if (!user.departmentId) {
        return { data: [], meta: { page, limit, total: 0, totalPages: 0 } };
      }
      // Dept head sees their dept's assets AND global (null dept) assets
      where.AND.push({
        OR: [
          { departmentId: user.departmentId },
          { departmentId: null },
        ],
      });
    }
    // EMPLOYEE and ADMIN/ASSET_MANAGER see all assets (no extra scope)

    // Category / Status / Condition / Bookable Filters (scalar fields — safe to set directly)
    if (query.categoryId) where.categoryId = query.categoryId;
    if (query.status) where.status = query.status;
    if (query.condition) where.condition = query.condition;

    if (query.isBookable !== undefined && query.isBookable !== '') {
      where.isBookable = query.isBookable === 'true' || query.isBookable === true;
    }

    // Department filter (only applied for roles that can see all departments)
    // For DEPT_HEAD, the scope is already set above — ignore frontend dept filter
    if (query.departmentId && user.role !== 'DEPARTMENT_HEAD') {
      where.departmentId = query.departmentId;
    }

    // Advanced Filters Drawer
    if (query.manufacturer) {
      where.manufacturer = { contains: query.manufacturer, mode: 'insensitive' };
    }
    if (query.vendor && !isEmployee) {
      where.vendor = { contains: query.vendor, mode: 'insensitive' };
    }
    if (query.location) {
      where.location = { contains: query.location, mode: 'insensitive' };
    }

    // Cost Range Filter
    const costMin = parseFloat(query.costMin);
    const costMax = parseFloat(query.costMax);
    if (!isEmployee && (!isNaN(costMin) || !isNaN(costMax))) {
      where.acquisitionCost = {};
      if (!isNaN(costMin)) where.acquisitionCost.gte = costMin;
      if (!isNaN(costMax)) where.acquisitionCost.lte = costMax;
    }

    // Purchase Date Range Filter
    const purchaseStart = query.purchaseDateStart ? new Date(query.purchaseDateStart) : null;
    const purchaseEnd = query.purchaseDateEnd ? new Date(query.purchaseDateEnd) : null;
    if (purchaseStart || purchaseEnd) {
      where.acquisitionDate = {};
      if (purchaseStart) where.acquisitionDate.gte = purchaseStart;
      if (purchaseEnd) where.acquisitionDate.lte = purchaseEnd;
    }

    // Warranty Expiry Range Filter
    const warrantyStart = query.warrantyExpiryStart ? new Date(query.warrantyExpiryStart) : null;
    const warrantyEnd = query.warrantyExpiryEnd ? new Date(query.warrantyExpiryEnd) : null;
    if (warrantyStart || warrantyEnd) {
      where.warrantyExpiry = {};
      if (warrantyStart) where.warrantyExpiry.gte = warrantyStart;
      if (warrantyEnd) where.warrantyExpiry.lte = warrantyEnd;
    }

    // Search Filter — pushed into AND to avoid overwriting dept-head OR
    if (query.search) {
      const search = query.search.trim();
      where.AND.push({
        OR: [
          { name: { contains: search, mode: 'insensitive' } },
          { assetTag: { contains: search, mode: 'insensitive' } },
          { serialNumber: { contains: search, mode: 'insensitive' } },
          { manufacturer: { contains: search, mode: 'insensitive' } },
          { location: { contains: search, mode: 'insensitive' } },
          { qrCode: { contains: search, mode: 'insensitive' } },
          { category: { name: { contains: search, mode: 'insensitive' } } },
          { department: { name: { contains: search, mode: 'insensitive' } } },
        ],
      });
    }

    // Clean up empty AND array to avoid Prisma error
    if (where.AND.length === 0) delete where.AND;

    // Query DB
    const [assets, totalCount] = await Promise.all([
      prisma.asset.findMany({
        where,
        include: {
          category: { select: { id: true, name: true } },
          department: { select: { id: true, name: true, code: true } },
          documents: { select: { id: true, fileUrl: true, fileType: true } },
          allocatedTo: { select: { uuid: true, name: true } },
          resource: { select: { id: true } },
          allocations: openAllocationId,
        },
        orderBy: listOrder('Asset', isEmployee && ['acquisitionCost', 'vendor', 'remarks'].includes(query.sortBy) ? {} : query, 'createdAt'),
        skip,
        take: limit,
      }),
      prisma.asset.count({ where }),
    ]);

    const totalPages = Math.ceil(totalCount / limit);

    return {
      data: assets.map((asset) => forViewer(asset, user)),
      meta: {
        page,
        limit,
        total: totalCount,
        totalPages,
      },
    };
  }

  /**
   * Fetch single asset by ID
   */
  async getAssetById(id, user) {
    // Names only: every signed-in user can open an asset. Its history is in getTimeline.
    const person = { select: { uuid: true, name: true } };
    const asset = await prisma.asset.findUnique({
      where: { id },
      include: {
        category: true,
        department: true,
        creator: person,
        allocatedTo: { select: { uuid: true, name: true, department: { select: { name: true } } } },
        resource: { select: { id: true } },
        allocations: {
          ...openAllocationId,
          select: {
            ...openAllocationId.select,
            allocatedDate: true,
            returns: { where: { status: 'REQUESTED' }, select: { id: true } }, // waiting for review
          },
        },
        documents: { include: { uploader: person }, orderBy: { createdAt: 'desc' } },
      },
    });

    if (!asset) {
      throw new ApiError(404, 'Asset not found');
    }

    // Access Scoping checks
    assertAssetScope(asset, user);

    return { ...forViewer(asset, user), bookingBlocker: asset.isBookable ? bookingBlocker(asset) : null };
  }

  /**
   * The asset page: the asset with its health, its next service and any audit the user can check it in.
   * Health counts everyone's repairs, so Employees do not get it.
   */
  async getAssetDetails(id, user) {
    const asset = await this.getAssetById(id, user);
    const [audits, services, repairs] = await Promise.all([
      openAuditsFor(id, user),
      schedulesFor(asset),
      user.role === 'EMPLOYEE' ? null : prisma.maintenanceRequest.findMany({
        where: { assetId: id, status: { not: 'REJECTED' } },
        select: { priority: true, createdAt: true, status: true, repairCost: true, dueDate: true },
      }),
    ]);
    if (!repairs) return { ...asset, audits, services };

    const finished = repairs.filter((r) => r.status === 'RESOLVED');
    const costed = finished.filter((r) => r.repairCost !== null);
    return {
      ...asset, audits, services,
      health: assetHealth({ ...asset, lifeYears: asset.category.depreciationYears, repairs: repairs.filter(isRecentRepair()) }),
      repairCosts: { total: costed.reduce((sum, r) => sum + Number(r.repairCost), 0), costed: costed.length, unknown: finished.length - costed.length },
    };
  }

  /** The asset behind a printed code, or behind a tag typed as AF-0012, af12 or 12 */
  async lookup(code, user) {
    const asset = await findByCode(code);
    if (!asset) throw new ApiError(404, 'No asset has this code');
    assertAssetScope(asset, user);
    return { id: asset.id, name: asset.name, assetTag: asset.assetTag };
  }

  /**
   * Everything that has happened to an asset, limited to what the user may see
   */
  async getTimeline(id, user) {
    await this.getAssetById(id, user); // 404 or 403 when out of reach
    return getAssetTimeline(id, user);
  }

  /**
   * Register a new Asset (Admin / Asset Manager / Department Head)
   */
  async createAsset(assetData, user) {
    // Check serial number uniqueness if provided
    if (assetData.serialNumber) {
      const existing = await prisma.asset.findUnique({
        where: { serialNumber: assetData.serialNumber },
      });
      if (existing) {
        throw new ApiError(400, `Asset with serial number ${assetData.serialNumber} already exists`);
      }
    }

    // Enforce role-based department scopes for create
    if (user.role === 'DEPARTMENT_HEAD') {
      if (!user.departmentId) {
        throw new ApiError(403, 'Access Denied: Department Head must belong to a department to register assets');
      }
      if (assetData.departmentId && assetData.departmentId !== user.departmentId) {
        throw new ApiError(403, 'Access Denied: Department Head can only register assets for their own department');
      }
      // Force it to their department
      assetData.departmentId = user.departmentId;
    }

    // Atomic transaction for sequential tag and asset creation
    return await prisma.$transaction(async (tx) => {
      // 1. Get next sequence tag
      const [{ nextval }] = await tx.$queryRaw`SELECT nextval('asset_tag_seq') as nextval`;
      const assetTag = `AF-${String(nextval).padStart(4, '0')}`;

      // 2. Generate a unique qrCode lookup token encoding the tag
      const qrCode = `AF-QR-${assetTag}-${Math.random().toString(36).substring(2, 7).toUpperCase()}`;

      // 3. Create the asset
      const asset = await tx.asset.create({
        data: {
          assetTag,
          name: assetData.name,
          categoryId: assetData.categoryId,
          departmentId: assetData.departmentId || null,
          serialNumber: assetData.serialNumber || null,
          qrCode,
          acquisitionDate: assetData.acquisitionDate ? new Date(assetData.acquisitionDate) : null,
          acquisitionCost: assetData.acquisitionCost,
          manufacturer: assetData.manufacturer || null,
          vendor: assetData.vendor || null,
          condition: assetData.condition || 'NEW',
          location: assetData.location || null,
          isBookable: assetData.isBookable || false,
          warrantyExpiry: assetData.warrantyExpiry ? new Date(assetData.warrantyExpiry) : null,
          remarks: assetData.remarks || null,
          createdBy: user.uuid,
          status: 'AVAILABLE',
        },
      });

      // 4. Initial Status History entry
      await tx.assetStatusHistory.create({
        data: {
          assetId: asset.id,
          fromStatus: null,
          toStatus: 'AVAILABLE',
          changedBy: user.uuid,
          reason: 'Initial asset registration',
        },
      });

      // 5. Log Action
      await logAction({
        actorId: user.uuid,
        action: 'ASSET_CREATED',
        entityType: 'Asset',
        entityId: asset.id,
        metadata: { assetTag, name: asset.name },
      }, tx);
      await syncAssetResource(tx, asset);

      return asset;
    });
  }

  /**
   * Edit Asset details
   */
  async updateAsset(id, assetData, user) {
    const asset = await prisma.asset.findUnique({ where: { id } });
    if (!asset) {
      throw new ApiError(404, 'Asset not found');
    }

    if (asset.deletedAt) {
      throw new ApiError(400, 'Cannot edit a soft-deleted asset');
    }

    // Enforce role-based department scopes for edit
    if (user.role === 'DEPARTMENT_HEAD') {
      if (asset.departmentId !== user.departmentId) {
        throw new ApiError(403, 'Access Denied: Department Head can only edit assets belonging to their own department');
      }
      if (assetData.departmentId && assetData.departmentId !== user.departmentId) {
        throw new ApiError(403, 'Access Denied: Department Head cannot change/transfer the asset department');
      }
    }

    // Check serial number uniqueness if updated
    if (assetData.serialNumber && assetData.serialNumber !== asset.serialNumber) {
      const existing = await prisma.asset.findUnique({
        where: { serialNumber: assetData.serialNumber },
      });
      if (existing) {
        throw new ApiError(400, `Asset with serial number ${assetData.serialNumber} already exists`);
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      const current = await lockAsset(tx, id);
      await assertCanChangeBookable(tx, current, assetData.isBookable, await findOpenAllocation(tx, id));
      const updatedAsset = await tx.asset.update({
        where: { id },
        data: {
          name: assetData.name,
          categoryId: assetData.categoryId,
          departmentId: assetData.departmentId !== undefined ? assetData.departmentId : undefined,
          serialNumber: assetData.serialNumber !== undefined ? assetData.serialNumber : undefined,
          acquisitionDate: assetData.acquisitionDate ? new Date(assetData.acquisitionDate) : undefined,
          acquisitionCost: assetData.acquisitionCost !== undefined ? assetData.acquisitionCost : undefined,
          manufacturer: assetData.manufacturer !== undefined ? assetData.manufacturer : undefined,
          vendor: assetData.vendor !== undefined ? assetData.vendor : undefined,
          condition: assetData.condition,
          location: assetData.location !== undefined ? assetData.location : undefined,
          isBookable: assetData.isBookable !== undefined ? assetData.isBookable : undefined,
          warrantyExpiry: assetData.warrantyExpiry ? new Date(assetData.warrantyExpiry) : undefined,
          remarks: assetData.remarks !== undefined ? assetData.remarks : undefined,
        },
      });

      await logAction({
        actorId: user.uuid,
        action: 'ASSET_UPDATED',
        entityType: 'Asset',
        entityId: id,
        metadata: { before: asset, after: updatedAsset },
      }, tx);
      await syncAssetResource(tx, updatedAsset);

      return updatedAsset;
    });

    return updated;
  }

  /**
   * Duplicate an Asset
   */
  async duplicateAsset(id, userUuid) {
    const original = await prisma.asset.findUnique({ where: { id } });
    if (!original) {
      throw new ApiError(404, 'Asset not found');
    }

    if (original.deletedAt) {
      throw new ApiError(400, 'Cannot duplicate a soft-deleted asset');
    }

    return await prisma.$transaction(async (tx) => {
      // 1. Get next sequence tag
      const [{ nextval }] = await tx.$queryRaw`SELECT nextval('asset_tag_seq') as nextval`;
      const newTag = `AF-${String(nextval).padStart(4, '0')}`;

      // 2. Generate new QR Code
      const newQr = `AF-QR-${newTag}-${Math.random().toString(36).substring(2, 7).toUpperCase()}`;

      // 3. Create the duplicate asset mapping fields
      const duplicate = await tx.asset.create({
        data: {
          assetTag: newTag,
          name: original.name,
          categoryId: original.categoryId,
          departmentId: original.departmentId,
          serialNumber: null, // Reset serial number as it must be unique
          qrCode: newQr,
          acquisitionDate: original.acquisitionDate,
          acquisitionCost: original.acquisitionCost,
          manufacturer: original.manufacturer,
          vendor: original.vendor,
          condition: original.condition,
          location: original.location,
          isBookable: original.isBookable,
          warrantyExpiry: original.warrantyExpiry,
          remarks: original.remarks,
          createdBy: userUuid,
          status: 'AVAILABLE', // Duplicated assets always start as AVAILABLE
        },
      });

      // 4. Initial Status History entry for duplicate
      await tx.assetStatusHistory.create({
        data: {
          assetId: duplicate.id,
          fromStatus: null,
          toStatus: 'AVAILABLE',
          changedBy: userUuid,
          reason: `Duplicated from asset ${original.assetTag}`,
        },
      });

      // 5. Audit Log
      await logAction({
        actorId: userUuid,
        action: 'ASSET_DUPLICATED',
        entityType: 'Asset',
        entityId: duplicate.id,
        metadata: { duplicatedFrom: original.assetTag, newAssetTag: newTag },
      }, tx);
      await syncAssetResource(tx, duplicate);

      return duplicate;
    });
  }

  /**
   * Update Asset Lifecycle Status (Manual Status Transition)
   */
  async updateAssetStatus(id, toStatus, reason, user) {
    return prisma.$transaction(async (tx) => {
      const asset = await lockAsset(tx, id);
      assertAssetScope(asset, user);
      if (asset.deletedAt) {
        throw new ApiError(400, 'Cannot change status of a soft-deleted asset');
      }

      const held = await findOpenAllocation(tx, id);
      if (held && toStatus !== 'LOST' && toStatus !== 'ALLOCATED') {
        throw new ApiError(409, `This asset is currently held by ${held.employee.name}. Return it first, or raise a repair request.`);
      }
      if (!VALID_TRANSITIONS[asset.status].includes(toStatus)) {
        throw new ApiError(400, `Lifecycle transition from ${asset.status} to ${toStatus} is invalid`);
      }
      if (toStatus === 'ALLOCATED' && !held) {
        throw new ApiError(400, 'Allocate the asset to someone instead of changing its status by hand');
      }
      if (asset.status === 'UNDER_MAINTENANCE' && toStatus !== 'LOST' && (await hasOpenRepair(tx, id))) {
        throw new ApiError(409, 'This asset has an open repair. Resolve it on the maintenance board first.');
      }

      const why = reason || 'Manual status adjustment';
      const updated = toStatus === 'LOST'
        ? await markAssetLost(tx, asset, user.uuid, why)
        : await setAssetStatus(tx, asset, toStatus, user.uuid, why);
      if (toStatus === 'RETIRED') await cancelAssetBookings(tx, asset, 'was retired');

      await logAction({
        actorId: user.uuid,
        action: 'ASSET_STATUS_CHANGED',
        entityType: 'Asset',
        entityId: id,
        metadata: { fromStatus: asset.status, toStatus, reason },
      }, tx);

      return updated;
    });
  }

  /**
   * Soft Delete Asset
   */
  async softDeleteAsset(id, userUuid) {
    const asset = await prisma.asset.findUnique({ where: { id } });
    if (!asset) {
      throw new ApiError(404, 'Asset not found');
    }

    if (asset.deletedAt) {
      throw new ApiError(400, 'Asset is already soft-deleted');
    }

    // Require status to be AVAILABLE
    if (asset.status !== 'AVAILABLE') {
      throw new ApiError(400, `Cannot soft-delete: Asset must be AVAILABLE (currently ${asset.status})`);
    }

    await prisma.$transaction(async (tx) => {
      // Set soft delete marker
      await tx.asset.update({
        where: { id },
        data: { deletedAt: new Date() },
      });
      await cancelAssetBookings(tx, asset, 'was removed');

      // Log action
      await logAction({
        actorId: userUuid,
        action: 'ASSET_SOFT_DELETED',
        entityType: 'Asset',
        entityId: id,
        metadata: { assetTag: asset.assetTag, name: asset.name },
      }, tx);
    });
  }

  /**
   * Add Document file upload link
   */
  async addAssetDocument(id, fileUrl, fileType, user) {
    const asset = await prisma.asset.findUnique({ where: { id } });
    if (!asset) {
      throw new ApiError(404, 'Asset not found');
    }
    assertAssetScope(asset, user);

    return await prisma.$transaction(async (tx) => {
      const doc = await tx.assetDocument.create({
        data: {
          assetId: id,
          fileUrl,
          fileType,
          uploadedBy: user.uuid,
        },
      });

      await logAction({
        actorId: user.uuid,
        action: 'ASSET_DOCUMENT_UPLOADED',
        entityType: 'Asset',
        entityId: id,
        metadata: { fileUrl, fileType },
      }, tx);

      return doc;
    });
  }

  /**
   * Generate QR PNG Buffer stream
   */
  async getQrCodeBuffer(id, user) {
    const asset = await prisma.asset.findUnique({ where: { id } });
    if (!asset) {
      throw new ApiError(404, 'Asset not found');
    }

    // Access Scope verification
    assertAssetScope(asset, user);

    // Enocde tag or url
    const codeData = asset.qrCode;
    return await QRCode.toBuffer(codeData, {
      errorCorrectionLevel: 'H',
      type: 'png',
      margin: 2,
      width: 300,
    });
  }
}

export default new AssetService();
