import cron from 'node-cron';
import prisma from '../config/db.js';
import { isDemoOpen } from '../config/demo.js';
import { overdueCutoff } from '../services/assetState.js';
import { syncBookingStatuses } from '../services/booking.service.js';
import { refreshDemo } from '../services/demo.service.js';
import { createDueTickets } from '../services/schedule.service.js';

export const flagOverdueAllocations = async () => {
  // Find ACTIVE allocations where expectedReturnDate is in the past
  // and whose status is not already OVERDUE
  const overdueAllocations = await prisma.allocation.findMany({
    where: {
      status: 'ACTIVE',
      expectedReturnDate: {
        lt: overdueCutoff(),
      },
    },
    include: {
      asset: true,
      employee: true,
    },
  });

  for (const alloc of overdueAllocations) {
    await prisma.$transaction(async (tx) => {
      // 1. Flip status, unless it was returned or flagged since the query above
      const { count } = await tx.allocation.updateMany({
        where: { id: alloc.id, status: 'ACTIVE' },
        data: { status: 'OVERDUE' },
      });
      if (count === 0) return;

      // 2. Log event
      await tx.allocationEvent.create({
        data: {
          assetId: alloc.assetId,
          allocationId: alloc.id,
          eventType: 'OVERDUE_FLAGGED',
          actorId: alloc.allocatedById, // flag on behalf of allocator
          metadata: {
            expectedReturnDate: alloc.expectedReturnDate,
            employeeName: alloc.employee.name,
          },
        },
      });

      // 3. Notify employee
      await tx.notification.create({
        data: {
          userId: alloc.employeeId,
          type: 'OVERDUE_RETURN',
          message: `Your allocation for asset ${alloc.asset.name} (${alloc.asset.assetTag}) was expected back on ${new Date(alloc.expectedReturnDate).toLocaleDateString()} and is now marked OVERDUE.`,
          relatedEntityId: alloc.id,
          link: '/allocations',
        },
      });

      // 4. Notify allocator
      await tx.notification.create({
        data: {
          userId: alloc.allocatedById,
          type: 'OVERDUE_RETURN',
          message: `Asset ${alloc.asset.name} (${alloc.asset.assetTag}) allocated to ${alloc.employee.name} is now overdue.`,
          relatedEntityId: alloc.id,
          link: '/allocations',
        },
      });
    });

    console.log(`[Scheduler] Flagged allocation ${alloc.id} as OVERDUE successfully.`);
  }
};

export const sendBookingReminders = async () => {
  const now = new Date();
  const in35Mins = new Date(now.getTime() + 35 * 60 * 1000);

  // Find UPCOMING bookings starting within the next 35 minutes that haven't been reminded yet
  const upcomingBookings = await prisma.booking.findMany({
    where: {
      status: 'UPCOMING',
      reminderSent: false,
      startDateTime: {
        gte: now,
        lte: in35Mins,
      },
    },
    include: {
      resource: true,
    },
  });

  for (const booking of upcomingBookings) {
    await prisma.$transaction(async (tx) => {
      // 1. Mark as sent
      await tx.booking.update({
        where: { id: booking.id },
        data: { reminderSent: true },
      });

      // 2. Create Notification
      await tx.notification.create({
        data: {
          userId: booking.employeeId,
          type: 'BOOKING_REMINDER',
          message: `Booking Reminder: "${booking.title}" for resource ${booking.resource.name} is starting soon at ${new Date(booking.startDateTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`,
          relatedEntityId: booking.id,
          link: '/resource-booking',
        },
      });
    });
    console.log(`[Scheduler] Sent booking reminder for booking: ${booking.title}`);
  }
};

const run = (name, job) => async () => {
  try {
    await job();
  } catch (error) {
    console.error(`[Scheduler] ${name} failed:`, error);
  }
};

export const initScheduler = () => {
  const overdue = run('Overdue check', flagOverdueAllocations);
  const statuses = run('Booking status update', syncBookingStatuses);
  const service = run('Planned service', () => createDueTickets());

  cron.schedule('0 * * * *', overdue); // hourly
  cron.schedule('5 0 * * *', service, { timezone: 'UTC' }); // daily, just after the date changes
  cron.schedule('* * * * *', statuses); // every minute
  cron.schedule('*/5 * * * *', run('Booking reminders', sendBookingReminders));

  cron.schedule('*/10 * * * *', run('Demo reset', async () => { if (isDemoOpen()) await refreshDemo(); }));

  // Catch up on anything missed while the server was off
  overdue();
  statuses();
  service();
  console.log('[Scheduler] Overdue, booking and planned service jobs started.');
};
