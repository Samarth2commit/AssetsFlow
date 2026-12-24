import prisma from '../config/db.js';

/** The three filters on the notifications page. Anything not listed is an alert. */
const APPROVALS = ['TRANSFER_', 'RETURN_', 'MAINTENANCE_'];
const startsWith = (prefixes) => prefixes.map((prefix) => ({ type: { startsWith: prefix } }));
const CATEGORIES = {
  approvals: { OR: startsWith(APPROVALS) },
  bookings: { OR: startsWith(['BOOKING_']) },
  alerts: { NOT: { OR: startsWith([...APPROVALS, 'BOOKING_']) } },
};

const LINKS = [
  ['TRANSFER_', '/allocations/transfers'], ['RETURN_', '/allocations/returns'], ['MAINTENANCE_', '/maintenance'],
  ['TECHNICIAN_', '/maintenance'], ['ASSET_', '/allocations'], ['OVERDUE_', '/allocations'],
];

/** Most notifications are saved without a link, so work out the page from the type. */
const withLink = (item) => {
  if (item.type.startsWith('BOOKING_') && item.relatedEntityId) {
    return { ...item, link: `/resource-booking?booking=${item.relatedEntityId}` };
  }
  return { ...item, link: item.link ?? LINKS.find(([prefix]) => item.type.startsWith(prefix))?.[1] ?? null };
};

export const createNotification = async ({
  userId,
  title,
  message,
  type,
  priority = 'MEDIUM',
  link = null,
  relatedEntityId = null,
}) => {
  try {
    // The Prisma middleware in config/db.js also pushes this to the user's open tabs.
    const notification = await prisma.notification.create({
      data: {
        userId,
        title,
        message,
        type,
        priority,
        link,
        relatedEntityId,
        read: false,
        isRead: false,
      },
    });

    return notification;
  } catch (error) {
    console.error('[Notification Service] Failed to create notification:', error);
    throw error;
  }
};

export const getNotifications = async (userId, { search = '', read, priority, type, category, ...paging }) => {
  const limit = Math.min(Math.max(parseInt(paging.limit) || 20, 1), 100);
  const page = Math.max(parseInt(paging.page) || 1, 1);
  const where = { userId, AND: Object.hasOwn(CATEGORIES, category ?? '') ? [CATEGORIES[category]] : [] };

  if (read !== undefined) {
    where.read = read === 'true' || read === true;
  }

  if (priority) {
    where.priority = priority;
  }

  if (type) {
    where.type = type;
  }

  if (search) {
    where.OR = [
      { title: { contains: search, mode: 'insensitive' } },
      { message: { contains: search, mode: 'insensitive' } },
    ];
  }

  const offset = (page - 1) * limit;

  const [items, total] = await Promise.all([
    prisma.notification.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: limit,
      skip: offset,
    }),
    prisma.notification.count({ where }),
  ]);

  return {
    items: items.map(withLink),
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    },
  };
};

export const markRead = async (userId, id, read = true) => {
  return prisma.notification.updateMany({
    where: { id, userId },
    data: { read, isRead: read },
  });
};

export const markAllRead = async (userId) => {
  return prisma.notification.updateMany({
    where: { userId, read: false },
    data: { read: true, isRead: true },
  });
};

export const deleteNotification = async (userId, id) => {
  return prisma.notification.deleteMany({
    where: { id, userId },
  });
};
