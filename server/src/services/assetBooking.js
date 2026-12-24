import { ApiError } from '../utils/apiError.js';

/**
 * Links assets to Bookings. A bookable asset has one resource, which only this file writes to.
 * Functions take a transaction client; lock the asset first when its state matters.
 */

const TAKEN = ['UPCOMING', 'ONGOING'];
const openBookings = (assetId) => ({
  resource: { assetId }, status: { in: TAKEN }, endDateTime: { gt: new Date() },
});

export const countOpenBookings = (tx, assetId) => tx.booking.count({ where: openBookings(assetId) });

/** Keep the linked resource in step with its asset. Call after creating or editing an asset. */
export const syncAssetResource = async (tx, asset) => {
  const linked = await tx.resource.findUnique({ where: { assetId: asset.id } });
  if (!linked && !asset.isBookable) return;
  const category = await tx.category.findUnique({ where: { id: asset.categoryId } });
  const data = {
    name: asset.name, category: category.name, departmentId: asset.departmentId, location: asset.location,
    bookable: asset.isBookable,
  };
  if (linked) await tx.resource.update({ where: { id: linked.id }, data });
  else await tx.resource.create({ data: { ...data, assetId: asset.id } });
};

/** Why an asset cannot be booked now, or null when it can. */
export const bookingBlocker = (asset) => {
  if (!asset) return null; // a room or other resource that is not an asset
  if (asset.deletedAt || !asset.isBookable) return 'This asset is no longer bookable';
  if (asset.status === 'AVAILABLE') return null;
  const reasons = {
    ALLOCATED: 'is allocated to someone', RESERVED: 'is reserved', UNDER_MAINTENANCE: 'is in repair', LOST: 'is lost',
  };
  return `This asset cannot be booked because it ${reasons[asset.status] ?? 'is out of service'}`;
};

/** An asset is either shared through bookings or held by one person, never both. */
export const assertCanChangeBookable = async (tx, asset, isBookable, holder) => {
  if (isBookable === undefined || isBookable === asset.isBookable) return;
  if (isBookable && holder) {
    throw new ApiError(409, `This asset is held by ${holder.employee.name}. Return it before making it bookable.`);
  }
  const count = isBookable ? 0 : await countOpenBookings(tx, asset.id);
  if (count) {
    throw new ApiError(409, `This asset has ${count} open booking${count === 1 ? '' : 's'}. Cancel them before you stop sharing it.`);
  }
};

/** The asset is gone for good: cancel its bookings and tell the people who made them. */
export const cancelAssetBookings = async (tx, asset, why) => {
  const bookings = await tx.booking.findMany({ where: openBookings(asset.id), select: { id: true, employeeId: true, title: true } });
  for (const booking of bookings) {
    await tx.booking.update({ where: { id: booking.id }, data: { status: 'CANCELLED' } });
    await tx.notification.create({
      data: {
        userId: booking.employeeId, type: 'BOOKING_CANCELLED', link: '/resource-booking', relatedEntityId: booking.id,
        message: `Your booking "${booking.title}" was cancelled because ${asset.name} (${asset.assetTag}) ${why}.`,
      },
    });
  }
};
