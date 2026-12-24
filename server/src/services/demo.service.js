import { createHmac, randomInt, randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { DEMO_VIEWS, isDemoOpen } from '../config/demo.js';
import { demoDatabase } from '../config/db.js';
import { disconnectUser } from '../config/socket.js';
import { fillDemo } from '../prisma/seed.demo.js';
import { ApiError } from '../utils/apiError.js';
import { contextStore } from '../utils/contextStore.js';

/**
 * The public demo. A visitor gets two temporary guests, an Employee and an Asset Manager, in a separate
 * database. Nothing here takes a password, and no guest is ever an Admin.
 */
const MINUTE = 60_000;
const IDLE = 30 * MINUTE; // a session ends this long after its last use
const LONGEST = 2 * 60 * MINUTE; // and this long after it began, whatever happens
const RESET_AFTER = 3 * 60 * MINUTE; // once nobody is using the demo
const RESET_ANYWAY = 12 * 60 * MINUTE; // even if somebody is
const PER_VISITOR = 5; // sessions open at once. An office may share one address
const PER_VISITOR_DAILY = 20;
const MAX_CHANGES = 60; // in one session
const overall = () => Number(process.env.DEMO_MAX_SESSIONS) || 40;
const overallDaily = () => Number(process.env.DEMO_SESSIONS_PER_DAY) || 500;

const GUEST_EMAIL = '@guest.invalid';
const NO_PASSWORD = '!'; // matches no password. Logging in never reads this database either
const LOCK = 7_302_201; // one start or reset at a time, across every copy of the server
const DATABASE = { timeout: 120_000, maxWait: 60_000 };

const ENDED = 'This demo has ended. You can start a new one.';
const closed = () => new ApiError(403, 'The demo is closed for now.');
const lock = (tx) => tx.$executeRaw`SELECT pg_advisory_xact_lock(${LOCK}::bigint)`;
const hashVisitor = (address) => createHmac('sha256', process.env.JWT_ACCESS_SECRET).update(`demo ${address}`).digest('hex');

/** Empties the demo database and fills it with fresh sample data. Runs inside a transaction that holds the lock. */
const resetData = async (tx, now) => {
  const [{ name }] = await tx.$queryRaw`SELECT current_database() AS name`;
  const known = await tx.demoState.findUnique({ where: { id: 1 } });
  // The address was checked already. This checks the database itself before anything is removed.
  if (!/_demo(_test)?$/.test(name) || (!known && await tx.user.count() > 0)) {
    throw new Error(`Refusing to reset "${name}": it does not look like a demo database.`);
  }

  const tables = await tx.$queryRaw`
    SELECT quote_ident(tablename) AS t FROM pg_tables
    WHERE schemaname = current_schema() AND tablename NOT IN ('_prisma_migrations', 'demo_sessions', 'demo_state')`;
  await tx.$executeRawUnsafe(`TRUNCATE ${tables.map((row) => row.t).join(', ')} RESTART IDENTITY`);
  await tx.$executeRaw`ALTER SEQUENCE asset_tag_seq RESTART`;
  // The rows stay for a while, because the daily limits count them
  await tx.demoSession.updateMany({ where: { endedAt: null }, data: { endedAt: now } });
  await tx.demoSession.deleteMany({ where: { createdAt: { lt: new Date(now - 2 * 24 * 60 * MINUTE) } } });

  await tx.user.createMany({ data: [
    { name: 'System Administrator', email: 'admin@assetflow.com', password: NO_PASSWORD, role: 'ADMIN' },
    { name: 'Kavita Rao', email: 'assetmanager@assetflow.com', password: NO_PASSWORD, role: 'ASSET_MANAGER' },
  ] });
  await fillDemo(tx, { now, password: NO_PASSWORD });
  await tx.demoState.upsert({ where: { id: 1 }, update: { resetAt: now }, create: { id: 1, resetAt: now } });
  console.log('[Demo] Sample data reset.');
};

const isDue = async (db, now) => {
  const state = await db.demoState.findUnique({ where: { id: 1 } });
  const age = state ? now - state.resetAt : Infinity;
  if (age < RESET_AFTER) return false;
  if (age >= RESET_ANYWAY) return true;
  return await db.demoSession.count({ where: { endedAt: null, expiresAt: { gt: now } } }) === 0;
};

// Sample data is not somebody's work, so it leaves no trace in the activity log
const quietly = (work) => contextStore.run({ isQuiet: true }, work);

let running = null;
/**
 * Puts the sample data back if it is due. The free server sleeps, so this does not rely on a timer: it runs
 * when the server starts, before each new session, and every ten minutes while the server is awake.
 */
export const refreshDemo = () => {
  running ??= quietly(async () => {
    const db = demoDatabase();
    if (!await isDue(db, new Date())) return false;
    return db.$transaction(async (tx) => {
      await lock(tx);
      const now = new Date();
      if (!await isDue(tx, now)) return false; // someone else just did it
      await resetData(tx, now);
      return true;
    }, DATABASE);
  }).finally(() => { running = null; });
  return running;
};

const enterDemo = () => {
  const store = contextStore.getStore();
  if (!store) throw new Error('A demo request needs a request context'); // never fall back to the main database
  // Other visitors must not find each other's address or browser in a log
  Object.assign(store, { isDemo: true, ipAddress: 'demo', browser: 'demo' });
};

const profile = (user, session) => ({
  id: user.id, uuid: user.uuid, name: user.name, email: user.email, role: user.role, status: user.status, departmentId: user.departmentId,
  demo: { session: session.id, view: user.role, endsAt: new Date(session.createdAt.getTime() + LONGEST) },
});

const tokensFor = (user, session) => {
  const claims = { demo: session.id, view: user.role };
  return {
    user: profile(user, session),
    accessToken: jwt.sign(claims, process.env.JWT_ACCESS_SECRET, { expiresIn: '15m' }),
    refreshToken: jwt.sign(claims, process.env.JWT_REFRESH_SECRET, { expiresIn: LONGEST / 1000 }),
  };
};

/** The guest behind a signed demo token, checked against the database on every request. */
const findGuest = async ({ demo, view }) => {
  if (!isDemoOpen() || !DEMO_VIEWS.includes(view)) throw new ApiError(401, ENDED);
  enterDemo();
  const db = demoDatabase();
  const session = await db.demoSession.findUnique({ where: { id: String(demo) } });
  const now = Date.now();
  if (!session || session.endedAt || session.expiresAt <= now) throw new ApiError(401, ENDED);

  const user = await db.user.findUnique({ where: { uuid: view === 'EMPLOYEE' ? session.employeeId : session.managerId } });
  if (user?.role !== view || user.status !== 'ACTIVE') throw new ApiError(401, ENDED);

  const latest = Math.min(now + IDLE, session.createdAt.getTime() + LONGEST);
  if (latest - session.expiresAt > MINUTE) {
    await db.demoSession.updateMany({ where: { id: session.id, endedAt: null }, data: { expiresAt: new Date(latest) } });
  }
  return { user, session };
};

export const resumeDemo = async (token) => {
  const { user, session } = await findGuest(token);
  return profile(user, session);
};

export const refreshDemoSession = async (token) => {
  const { user, session } = await findGuest(token);
  return tokensFor(user, session);
};

/** A laptop to hold and a request to approve, so there is always something to try whatever others did before. */
const prepareGuests = async (tx, employee, now) => {
  const manager = await tx.user.findUnique({ where: { email: 'assetmanager@assetflow.com' } });
  const free = await tx.asset.findFirst({ where: { status: 'AVAILABLE', isBookable: false, deletedAt: null, category: { name: 'Laptops & Workstations' } }, orderBy: { assetTag: 'asc' } });
  if (free) {
    await tx.asset.update({ where: { id: free.id }, data: { status: 'ALLOCATED', allocatedToId: employee.uuid } });
    const allocation = await tx.allocation.create({ data: { assetId: free.id, employeeId: employee.uuid, departmentId: employee.departmentId, allocatedById: manager.uuid, conditionAtAllocation: 'GOOD', status: 'ACTIVE' } });
    await tx.allocationEvent.create({ data: { assetId: free.id, allocationId: allocation.id, eventType: 'ALLOCATED', actorId: manager.uuid } });
    await tx.assetStatusHistory.create({ data: { assetId: free.id, fromStatus: 'AVAILABLE', toStatus: 'ALLOCATED', changedBy: manager.uuid, reason: `Allocated to ${employee.name}` } });
  }
  const broken = await tx.asset.findFirst({
    where: { status: 'ALLOCATED', deletedAt: null, allocatedTo: { email: { endsWith: '@example.com' } }, maintenanceRequests: { none: { status: { in: ['PENDING', 'APPROVED', 'TECHNICIAN_ASSIGNED', 'IN_PROGRESS'] } } } },
    orderBy: { assetTag: 'asc' }, skip: randomInt(20),
  });
  if (broken) {
    await tx.maintenanceRequest.create({ data: { assetId: broken.id, raisedById: broken.allocatedToId, priority: 'HIGH', description: 'It stopped working this morning', status: 'PENDING', createdAt: new Date(now - randomInt(5, 90) * MINUTE) } });
  }
};

export const startDemo = async ({ view, address }) => {
  if (!isDemoOpen()) throw closed();
  await refreshDemo();
  const visitor = hashVisitor(address);

  const { session, employee, manager } = await quietly(() => demoDatabase().$transaction(async (tx) => {
    await lock(tx); // so two people cannot both take the last place
    const now = new Date();
    const open = { endedAt: null, expiresAt: { gt: now } };
    const today = { createdAt: { gt: new Date(now - 24 * 60 * MINUTE) } };
    if (await tx.demoSession.count({ where: { visitor, ...open } }) >= PER_VISITOR || await tx.demoSession.count({ where: { visitor, ...today } }) >= PER_VISITOR_DAILY) {
      throw new ApiError(429, 'You have started the demo many times. Please try again later.');
    }
    if (await tx.demoSession.count({ where: open }) >= overall() || await tx.demoSession.count({ where: today }) >= overallDaily()) {
      throw new ApiError(429, 'The demo is full right now. Please try again in a while.');
    }

    const { id: departmentId } = await tx.department.findUnique({ where: { code: 'ENG' } });
    const guest = (role, label) => {
      const uuid = randomUUID();
      return tx.user.create({ data: { uuid, name: `${label} ${uuid.slice(0, 4).toUpperCase()}`, email: `${uuid}${GUEST_EMAIL}`, password: NO_PASSWORD, role, departmentId } });
    };
    const guests = { employee: await guest('EMPLOYEE', 'Guest'), manager: await guest('ASSET_MANAGER', 'Guest Manager') };
    await prepareGuests(tx, guests.employee, now);
    return { ...guests, session: await tx.demoSession.create({ data: { visitor, employeeId: guests.employee.uuid, managerId: guests.manager.uuid, createdAt: now, expiresAt: new Date(now.getTime() + IDLE) } }) };
  }, DATABASE));

  return tokensFor(view === 'EMPLOYEE' ? employee : manager, session);
};

export const switchDemo = async (user, view) => refreshDemoSession({ demo: user.demo.session, view });

/** Ends one visitor's session and nobody else's. */
export const endDemo = async ({ demo }) => {
  const session = await demoDatabase().demoSession.update({ where: { id: demo.session }, data: { endedAt: new Date() } });
  [session.employeeId, session.managerId].forEach(disconnectUser);
};

/** Counts a change in one write, so many requests at once cannot slip past the limit. */
export const countChange = async ({ demo }) => {
  const { count } = await demoDatabase().demoSession.updateMany({ where: { id: demo.session, changes: { lt: MAX_CHANGES } }, data: { changes: { increment: 1 } } });
  if (count === 0) throw new ApiError(429, `A demo session can make ${MAX_CHANGES} changes, and this one has used them all. You can still look around.`);
};

/** Lists of people show the sample company and yourself, not the other visitors. */
export const hideOtherGuests = (store) => (store?.isDemo
  ? { OR: [{ uuid: store.user.uuid }, { NOT: { email: { endsWith: GUEST_EMAIL } } }] }
  : {});
