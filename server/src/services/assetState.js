import prisma from '../config/db.js';
import { ApiError } from '../utils/apiError.js';
import { cancelAssetBookings } from './assetBooking.js';

/**
 * Shared rules that keep an asset's status, its allocation and its repairs in agreement.
 * Every function takes a transaction client; call lockAsset first.
 */

export const OPEN_ALLOCATION = ['ACTIVE', 'OVERDUE', 'TRANSFER_PENDING'];
export const IN_REPAIR = ['APPROVED', 'TECHNICIAN_ASSIGNED', 'IN_PROGRESS'];

// Dates are stored as midnight UTC, and an item is due back by the end of that day.
export const overdueCutoff = () => {
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  return today;
};

export const isOverdue = (allocation) =>
  OPEN_ALLOCATION.includes(allocation.status) &&
  Boolean(allocation.expectedReturnDate) &&
  allocation.expectedReturnDate < overdueCutoff();

/** Lock the asset row so concurrent changes to one asset run one after another, then read it. */
export const lockAsset = async (tx, assetId) => {
  await tx.$queryRaw`SELECT 1 FROM "assets" WHERE "id" = ${assetId} FOR UPDATE`;
  const asset = await tx.asset.findUnique({ where: { id: assetId } });
  if (!asset) throw new ApiError(404, 'Asset not found');
  return asset;
};

/** Printed codes hold the asset's qrCode value. A tag can be typed in full or as its number. */
export const findByCode = (code) => {
  const text = code.trim();
  const number = /^(?:af)?[\s-]*(\d{1,9})$/i.exec(text)?.[1];
  // Matching without case treats % and _ as wildcards unless they are escaped
  const equals = (value) => ({ equals: value.replace(/[\\%_]/g, '\\$&'), mode: 'insensitive' });
  return prisma.asset.findFirst({
    where: { deletedAt: null, OR: [{ qrCode: equals(text) }, { assetTag: equals(number ? `AF-${String(Number(number)).padStart(4, '0')}` : text) }] },
  });
};

export const findOpenAllocation = (tx, assetId) =>
  tx.allocation.findFirst({
    where: { assetId, status: { in: OPEN_ALLOCATION }, deletedAt: null },
    include: { employee: { select: { uuid: true, name: true } } },
  });

export const hasOpenRepair = async (tx, assetId) =>
  (await tx.maintenanceRequest.count({ where: { assetId, status: { in: IN_REPAIR } } })) > 0;

/** Change status and record it. Does nothing when the status is already right. */
export const setAssetStatus = async (tx, asset, toStatus, actorUuid, reason) => {
  if (asset.status === toStatus) return asset;
  const updated = await tx.asset.update({ where: { id: asset.id }, data: { status: toStatus } });
  await tx.assetStatusHistory.create({
    data: { assetId: asset.id, fromStatus: asset.status, toStatus, changedBy: actorUuid, reason },
  });
  return updated;
};

/** Close an allocation, clear the holder, and reject requests that no longer make sense. */
export const closeAllocation = async (tx, allocation, data, actorUuid, why) => {
  await tx.allocation.update({ where: { id: allocation.id }, data });
  await tx.asset.update({ where: { id: allocation.assetId }, data: { allocatedToId: null } });

  const pending = { allocationId: allocation.id, status: 'REQUESTED' };
  await tx.transferRequest.updateMany({ where: pending, data: { status: 'REJECTED', rejectedReason: why } });
  await tx.returnRequest.updateMany({
    where: pending,
    data: { status: 'REJECTED', rejectedReason: why, reviewedById: actorUuid, reviewedAt: new Date() },
  });
};

/** Mark an asset as lost. An open allocation closes as LOST, not RETURNED. */
export const markAssetLost = async (tx, asset, actorUuid, reason) => {
  const allocation = await findOpenAllocation(tx, asset.id);
  if (allocation) {
    await closeAllocation(tx, allocation, { status: 'LOST' }, actorUuid, 'The asset was reported lost');
  }
  await cancelAssetBookings(tx, asset, 'was reported lost');
  return setAssetStatus(tx, asset, 'LOST', actorUuid, reason);
};
