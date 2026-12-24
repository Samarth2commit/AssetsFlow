import prisma from '../config/db.js';
import { ApiError } from '../utils/apiError.js';
import { listOrder } from '../utils/listOrder.js';
import { logAction } from '../utils/auditLogger.js';
import { bookingBlocker } from './assetBooking.js';
import { lockAsset } from './assetState.js';

const TAKEN = ['UPCOMING', 'ONGOING'];

/**
 * Bring stored statuses in line with the clock. The scheduler runs this every minute, and reads run it
 * first so lists and status filters are never behind. Raw SQL keeps it out of the activity log.
 */
export const syncBookingStatuses = async () => {
  // Columns hold UTC without a zone, so compare with UTC whatever the database's own timezone is.
  await prisma.$executeRaw`
    WITH clock AS (SELECT now() AT TIME ZONE 'UTC' AS t)
    UPDATE "bookings"
    SET "status" = CASE WHEN "endDateTime" <= t THEN 'COMPLETED' ELSE 'ONGOING' END::"BookingStatus",
        "updatedAt" = t
    FROM clock
    WHERE ("status" IN ('UPCOMING', 'ONGOING') AND "endDateTime" <= t)
       OR ("status" = 'UPCOMING' AND "startDateTime" <= t)`;
};

const assertBookable = (resource) => {
  if (!resource.bookable) {
    throw new ApiError(400, 'This resource is not marked as bookable');
  }
  if (resource.status !== 'ACTIVE') {
    throw new ApiError(400, `Cannot book resource in ${resource.status} state`);
  }
};

const GRACE_MS = 5 * 60 * 1000; // so "book it now" still works a few minutes into the slot
const assertNotPast = (start) => {
  if (start.getTime() < Date.now() - GRACE_MS) {
    throw new ApiError(400, 'Choose a start time that has not passed');
  }
};

const DAY = 24 * 60 * 60 * 1000;
const MAX_DAYS = 31;
const MAX_UPCOMING = 30; // for one Employee
/** One person must not be able to take a room for years */
const assertReasonable = (start, end) => {
  if (end - start > MAX_DAYS * DAY) throw new ApiError(400, `A booking can last up to ${MAX_DAYS} days`);
  if (start - Date.now() > 366 * DAY) throw new ApiError(400, 'Book up to a year ahead');
};

/**
 * Write in a transaction that holds the asset, so it cannot be allocated, sent for repair
 * or withdrawn from sharing at the same moment. Rooms have no asset and need no lock.
 */
const writeWhileAvailable = (resource, write) => prisma.$transaction(async (tx) => {
  if (resource.assetId) {
    const blocker = bookingBlocker(await lockAsset(tx, resource.assetId));
    if (blocker) throw new ApiError(409, blocker);
  }
  return write(tx);
});

class BookingService {
  /**
   * Fetch all bookings with search/filters/scoping
   */
  async getBookings(query, user) {
    await syncBookingStatuses();
    const page = parseInt(query.page) || 1;
    const limit = parseInt(query.limit) || 20;
    const skip = (page - 1) * limit;

    // Conditions are combined with AND, so search and filters never widen what the role may see.
    const where = { AND: [] };

    // Role-based Access Scoping
    if (user.role === 'EMPLOYEE') {
      // Employee only sees their own bookings
      where.employeeId = user.uuid;
    } else if (user.role === 'DEPARTMENT_HEAD') {
      // Dept Head sees department bookings or their own
      where.AND.push({ OR: [{ departmentId: user.departmentId ?? '' }, { employeeId: user.uuid }] });
    }

    // Optional filters
    if (query.resourceId) where.resourceId = query.resourceId;
    if (query.status) where.status = query.status;
    if (query.departmentId && user.role !== 'EMPLOYEE') {
      where.departmentId = query.departmentId;
    }
    if (query.employeeId && user.role !== 'EMPLOYEE') {
      where.employeeId = query.employeeId;
    }

    const start = query.startDate ? new Date(query.startDate) : null;
    const end = query.endDate ? new Date(query.endDate) : null;
    // Anything that touches the range, including bookings that began before it
    if (start) where.endDateTime = { gt: start };
    if (end) where.startDateTime = { lt: end };

    if (query.search) {
      const search = query.search.trim();
      where.AND.push({
        OR: [
          { title: { contains: search, mode: 'insensitive' } },
          { purpose: { contains: search, mode: 'insensitive' } },
          { resource: { name: { contains: search, mode: 'insensitive' } } },
          { employee: { name: { contains: search, mode: 'insensitive' } } },
        ],
      });
    }

    const [bookings, totalCount] = await Promise.all([
      prisma.booking.findMany({
        where,
        include: {
          resource: { select: { id: true, name: true, category: true, location: true } },
          employee: { select: { uuid: true, name: true, email: true } },
          department: { select: { id: true, name: true, code: true } },
          creator: { select: { uuid: true, name: true } },
        },
        orderBy: listOrder('Booking', query, 'startDateTime', 'asc'),
        skip,
        take: limit,
      }),
      prisma.booking.count({ where }),
    ]);

    const totalPages = Math.ceil(totalCount / limit);

    return {
      data: bookings,
      meta: {
        page,
        limit,
        total: totalCount,
        totalPages,
      },
    };
  }

  /**
   * Busy times for one resource. Open to everyone, so it says when but never who or why.
   */
  async getAvailability({ resourceId, start, end }, user) {
    await syncBookingStatuses();
    const bookings = await prisma.booking.findMany({
      where: { resourceId, status: { in: TAKEN }, startDateTime: { lt: end }, endDateTime: { gt: start } },
      orderBy: { startDateTime: 'asc' },
      select: { id: true, startDateTime: true, endDateTime: true, status: true, employeeId: true },
    });
    return bookings.map(({ employeeId, ...slot }) => ({ ...slot, isMine: employeeId === user.uuid }));
  }

  /**
   * Fetch single booking by ID
   */
  async getBookingById(id, user) {
    await syncBookingStatuses();
    const booking = await prisma.booking.findUnique({
      where: { id },
      include: {
        resource: true,
        employee: { select: { uuid: true, name: true, email: true } },
        department: { select: { id: true, name: true, code: true } },
        creator: { select: { uuid: true, name: true } },
      },
    });

    if (!booking) {
      throw new ApiError(404, 'Booking not found');
    }

    // Auth Scope
    if (user.role === 'EMPLOYEE' && booking.employeeId !== user.uuid) {
      throw new ApiError(403, 'Access Denied: You can only view your own bookings');
    }
    if (user.role === 'DEPARTMENT_HEAD' && booking.employeeId !== user.uuid && booking.departmentId !== user.departmentId) {
      throw new ApiError(403, 'Access Denied: Booking belongs to a different department');
    }

    return booking;
  }

  /**
   * Scan upcoming bookings and find the next available slot for a given duration
   */
  async getNextAvailableSlot(resourceId, requestedStart, requestedEnd, ignoreId) {
    const duration = requestedEnd.getTime() - requestedStart.getTime();
    let candidateStart = new Date(Math.max(requestedStart.getTime(), Date.now()));

    const bookings = await prisma.booking.findMany({
      where: {
        ...(ignoreId ? { id: { not: ignoreId } } : {}),
        resourceId,
        status: { in: TAKEN },
        endDateTime: { gt: candidateStart },
      },
      orderBy: { startDateTime: 'asc' },
    });

    let overlapFound = true;
    while (overlapFound) {
      overlapFound = false;
      for (const b of bookings) {
        const bStart = new Date(b.startDateTime).getTime();
        const bEnd = new Date(b.endDateTime).getTime();
        const candStart = candidateStart.getTime();
        const candEnd = candStart + duration;

        // Overlap: candStart < bEnd AND candEnd > bStart
        if (candStart < bEnd && candEnd > bStart) {
          candidateStart = new Date(bEnd);
          overlapFound = true;
          break; // restart validation from the new candidate start time
        }
      }
    }

    return {
      startDateTime: candidateStart,
      endDateTime: new Date(candidateStart.getTime() + duration),
    };
  }

  /**
   * The person a booking is for. Employees book for themselves, Department Heads for their department.
   */
  async resolveBookedFor(employeeId, actor) {
    const employee = await prisma.user.findUnique({ where: { uuid: employeeId || actor.uuid } });
    if (employee?.status !== 'ACTIVE') {
      throw new ApiError(400, 'Selected employee is inactive or does not exist');
    }
    if (employee.uuid !== actor.uuid) {
      if (actor.role === 'EMPLOYEE') {
        throw new ApiError(403, 'Access Denied: You can only book for yourself');
      }
      if (actor.role === 'DEPARTMENT_HEAD' && (!actor.departmentId || employee.departmentId !== actor.departmentId)) {
        throw new ApiError(403, 'Access Denied: You can only book for people in your own department');
      }
    }
    return employee;
  }

  async conflictError(resourceId, start, end, actor, ignoreId) {
    const clash = await prisma.booking.findFirst({
      where: {
        ...(ignoreId ? { id: { not: ignoreId } } : {}),
        resourceId, status: { in: TAKEN }, startDateTime: { lt: end }, endDateTime: { gt: start },
      },
      include: { employee: { select: { name: true } } },
    });
    if (!clash) return null;

    const suggested = await this.getNextAvailableSlot(resourceId, start, end, ignoreId);
    const range = (from, to) => `${from.toLocaleString()} - ${to.toLocaleString()}`;
    const maySeeDetails = ['ADMIN', 'ASSET_MANAGER'].includes(actor.role) || clash.employeeId === actor.uuid;
    return new ApiError(409, 'This resource is already booked.', [{
      ...(maySeeDetails ? { title: clash.title, bookedBy: clash.employee.name } : {}),
      timeSlot: range(clash.startDateTime, clash.endDateTime),
      start: clash.startDateTime.toISOString(),
      end: clash.endDateTime.toISOString(),
      suggestedSlot: range(suggested.startDateTime, suggested.endDateTime),
      suggestedStart: suggested.startDateTime.toISOString(),
      suggestedEnd: suggested.endDateTime.toISOString(),
    }]);
  }

  /**
   * Check for a clash, then write. If someone else takes the slot between the two, the database
   * constraint refuses the write and this returns the same helpful 409.
   */
  async writeWithoutOverlap(resourceId, start, end, actor, write, ignoreId) {
    const conflict = await this.conflictError(resourceId, start, end, actor, ignoreId);
    if (conflict) throw conflict;
    try {
      return await write();
    } catch (error) {
      // Prisma reports exclusion violations without a code. A deadlock between two such writes means the same thing.
      if (/bookings_no_overlap|23P01|40P01/.test(error.message)) {
        throw (await this.conflictError(resourceId, start, end, actor, ignoreId)) ?? new ApiError(409, 'This resource is already booked.');
      }
      throw error;
    }
  }

  /**
   * Create booking with strict conflict validation
   */
  async createBooking(data, actor) {
    const resource = await prisma.resource.findUnique({
      where: { id: data.resourceId },
    });

    if (!resource) {
      throw new ApiError(404, 'Resource not found');
    }

    assertBookable(resource);

    const start = new Date(data.startDateTime);
    const end = new Date(data.endDateTime);

    assertNotPast(start);
    assertReasonable(start, end);

    const employee = await this.resolveBookedFor(data.employeeId, actor);
    const isManager = ['ADMIN', 'ASSET_MANAGER'].includes(actor.role);
    const departmentId = employee.departmentId || (isManager ? data.departmentId : null);
    if (!departmentId) {
      throw new ApiError(400, 'A department is needed to book. Ask an Admin to assign one.');
    }

    await syncBookingStatuses();
    if (actor.role === 'EMPLOYEE' && await prisma.booking.count({ where: { employeeId: actor.uuid, status: { in: TAKEN } } }) >= MAX_UPCOMING) {
      throw new ApiError(429, `You already have ${MAX_UPCOMING} bookings coming up. Cancel one first.`);
    }
    const booking = await this.writeWithoutOverlap(data.resourceId, start, end, actor, () => writeWhileAvailable(resource, (tx) =>
      tx.booking.create({
        data: {
          resourceId: data.resourceId,
          employeeId: employee.uuid,
          departmentId,
          title: data.title,
          purpose: data.purpose,
          startDateTime: start,
          endDateTime: end,
          status: 'UPCOMING',
          notes: data.notes || null,
          createdBy: actor.uuid,
        },
        include: { resource: true },
      })
    ));

    // Notify employee of booking created
    await prisma.notification.create({
      data: {
        userId: employee.uuid,
        type: 'BOOKING_CREATED',
        message: `Resource Booking Created: "${booking.title}" for ${booking.resource.name} starts at ${start.toLocaleString()}`,
        relatedEntityId: booking.id,
      },
    });

    // Log Action
    await logAction({
      actorId: actor.uuid,
      action: 'BOOKING_CREATED',
      entityType: 'Booking',
      entityId: booking.id,
      metadata: { title: booking.title, resource: booking.resource.name },
    });

    return booking;
  }

  /**
   * Reschedule or modify booking details
   */
  async rescheduleBooking(id, data, actor) {
    await syncBookingStatuses();
    const booking = await prisma.booking.findUnique({
      where: { id },
      include: { resource: true },
    });

    if (!booking) {
      throw new ApiError(404, 'Booking not found');
    }

    // Scope check: only the employee, creator, admin, or manager can reschedule
    const isAuthorized = actor.role === 'ADMIN' || actor.role === 'ASSET_MANAGER' || booking.employeeId === actor.uuid || booking.createdBy === actor.uuid;
    if (!isAuthorized) {
      throw new ApiError(403, 'Access Denied: You cannot reschedule this booking');
    }

    const start = new Date(data.startDateTime);
    const end = new Date(data.endDateTime);

    if (booking.status !== 'UPCOMING') {
      throw new ApiError(400, `A booking that is ${booking.status.toLowerCase()} cannot be rescheduled`);
    }
    assertBookable(booking.resource);
    assertNotPast(start);
    assertReasonable(start, end);

    const updated = await this.writeWithoutOverlap(booking.resourceId, start, end, actor, () => writeWhileAvailable(booking.resource, (tx) =>
      tx.booking.update({
        where: { id },
        data: {
          startDateTime: start,
          endDateTime: end,
          notes: data.notes !== undefined ? data.notes : booking.notes,
          reminderSent: false, // so they are reminded again at the new time
        },
      })), booking.id);

    // Notify employee
    await prisma.notification.create({
      data: {
        userId: booking.employeeId,
        type: 'BOOKING_UPDATED',
        message: `Resource Booking Rescheduled: "${booking.title}" for ${booking.resource.name} is now ${start.toLocaleString()} - ${end.toLocaleString()}`,
        relatedEntityId: booking.id,
      },
    });

    // Log Action
    await logAction({
      actorId: actor.uuid,
      action: 'BOOKING_RESCHEDULED',
      entityType: 'Booking',
      entityId: booking.id,
      metadata: { before: booking, after: updated },
    });

    return updated;
  }

  /**
   * Cancel booking
   */
  async cancelBooking(id, actor) {
    await syncBookingStatuses();
    const booking = await prisma.booking.findUnique({
      where: { id },
      include: { resource: true },
    });

    if (!booking) {
      throw new ApiError(404, 'Booking not found');
    }

    const isAuthorized = actor.role === 'ADMIN' || actor.role === 'ASSET_MANAGER' || booking.employeeId === actor.uuid || booking.createdBy === actor.uuid;
    if (!isAuthorized) {
      throw new ApiError(403, 'Access Denied: You cannot cancel this booking');
    }

    if (!TAKEN.includes(booking.status)) {
      throw new ApiError(400, `This booking is already ${booking.status.toLowerCase()}`);
    }

    const updated = await prisma.booking.update({
      where: { id },
      data: { status: 'CANCELLED' },
    });

    // Notify employee
    await prisma.notification.create({
      data: {
        userId: booking.employeeId,
        type: 'BOOKING_CANCELLED',
        message: `Resource Booking CANCELLED: "${booking.title}" for ${booking.resource.name}`,
        relatedEntityId: booking.id,
      },
    });

    // Log Action
    await logAction({
      actorId: actor.uuid,
      action: 'BOOKING_CANCELLED',
      entityType: 'Booking',
      entityId: booking.id,
      metadata: { title: booking.title },
    });

    return updated;
  }

  /**
   * Delete Booking
   */
  async deleteBooking(id, actor) {
    const booking = await prisma.booking.findUnique({ where: { id } });
    if (!booking) {
      throw new ApiError(404, 'Booking not found');
    }

    if (actor.role !== 'ADMIN' && actor.role !== 'ASSET_MANAGER') {
      throw new ApiError(403, 'Access Denied: Only Admins or Asset Managers can delete booking logs');
    }

    await prisma.booking.delete({ where: { id } });

    // Log Action
    await logAction({
      actorId: actor.uuid,
      action: 'BOOKING_DELETED',
      entityType: 'Booking',
      entityId: id,
      metadata: { title: booking.title },
    });

    return { id };
  }
}

export default new BookingService();
