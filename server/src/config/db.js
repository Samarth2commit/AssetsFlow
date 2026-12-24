import { PrismaClient } from '@prisma/client';
import { contextStore } from '../utils/contextStore.js';
import { demoDatabaseProblem } from './demo.js';

// List of models to log mutations for
const LOGGED_MODELS = [
  'User',
  'Asset',
  'Allocation',
  'TransferRequest',
  'ReturnRequest',
  'Booking',
  'MaintenanceRequest',
  'Department',
  'AuditCycle',
  'AuditAssignment',
  'AuditItem'
];

// A JSON copy for the activity log. Password hashes must never reach it.
const toLogValue = (record) => {
  if (!record) return undefined;
  const { password, ...rest } = JSON.parse(JSON.stringify(record));
  return rest;
};

const connect = (options = {}) => {
  const prisma = new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['query', 'info', 'warn', 'error'] : ['error'],
    ...options,
  });

  prisma.$use(async (params, next) => {
    // Real-time socket notify interceptor
    if (params.model === 'Notification' && params.action === 'create') {
      const result = await next(params);
      try {
        const { sendRealtimeNotification } = await import('./socket.js');
        sendRealtimeNotification(result.userId, result);
      } catch (socketErr) {
        console.error('[Prisma Middleware] Real-time socket dispatch failed:', socketErr);
      }
      return result;
    }

    // Preparing the demo's sample data is not something a person did
    if (contextStore.getStore()?.isQuiet) return next(params);

    // 1. Exclude logs themselves and non-mutation actions
    const isLoggedModel = LOGGED_MODELS.includes(params.model);
    const isMutation = ['create', 'update', 'delete', 'updateMany', 'deleteMany', 'upsert'].includes(params.action);

    if (!isLoggedModel || !isMutation) {
      return next(params);
    }

    // 2. Fetch old value if update/delete
    let oldValue = null;
    try {
      if (['update', 'delete', 'upsert'].includes(params.action) && params.args?.where) {
        // Find the existing record before change
        oldValue = await prisma[params.model.charAt(0).toLowerCase() + params.model.slice(1)].findUnique({
          where: params.args.where,
        });
      }
    } catch (err) {
      console.error('[Prisma Middleware] Error fetching old value:', err.message);
    }

    // 3. Execute database operation
    const result = await next(params);

    // 4. Async logging to not block main thread
    setImmediate(async () => {
      try {
        const store = contextStore.getStore();
      
        // Determine user and metadata
        const userId = store?.user?.uuid || null;
        const ipAddress = store?.ipAddress || '127.0.0.1';
        const browser = store?.browser || 'Unknown';

        // Capture new value
        let newValue = null;
        if (['create', 'update', 'upsert'].includes(params.action)) {
          newValue = result;
        }

        // Map action label
        let actionLabel = params.action.toUpperCase();
        if (params.model === 'User' && params.action === 'update') {
          // Check if role changed
          if (oldValue && newValue && oldValue.role !== newValue.role) {
            actionLabel = 'ROLE_CHANGED';
          } else {
            actionLabel = 'EMPLOYEE_UPDATED';
          }
        } else if (params.model === 'User' && params.action === 'create') {
          actionLabel = 'EMPLOYEE_CREATED';
        } else {
          actionLabel = `${params.model.toUpperCase()}_${params.action.toUpperCase()}`;
        }

        // Ignore logging logs to prevent infinite recursion
        await prisma.activityLog.create({
          data: {
            userId,
            action: actionLabel,
            module: params.model,
            entityId: (params.model === 'User' ? result?.uuid : result?.id) ?? null, // User.id is numeric
            entityType: params.model,
            oldValue: toLogValue(oldValue),
            newValue: toLogValue(newValue),
            ipAddress,
            browser,
          },
        });
      } catch (logErr) {
        console.error('[Prisma Middleware] Automated logging failed:', logErr);
      }
    });

    return result;
  });

  return prisma;
};

const main = connect();
let demo;

/** The demo's own database. Refuses to connect if the address could be the main one. */
export const demoDatabase = () => {
  if (!demo) {
    const problem = demoDatabaseProblem();
    if (problem) throw new Error(problem);
    demo = connect({ datasourceUrl: process.env.DEMO_DATABASE_URL });
  }
  return demo;
};

export const disconnectAll = () => Promise.all([main.$disconnect(), demo?.$disconnect()]);

/**
 * Every service uses this. It answers from the demo database during a demo visitor's request and from
 * the main database otherwise, so no query has to remember to leave real records out.
 */
export default new Proxy(main, {
  get(target, key) {
    const client = contextStore.getStore()?.isDemo ? demoDatabase() : target;
    const value = client[key];
    return typeof value === 'function' ? value.bind(client) : value;
  },
});
