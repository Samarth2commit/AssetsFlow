import { randomUUID } from 'node:crypto';
import http from 'node:http';
import { after } from 'node:test';
import jwt from 'jsonwebtoken';
import { useTestDatabase } from '../testDb.js';

useTestDatabase();

export const { default: prisma } = await import('../../src/config/db.js');
const { default: app } = await import('../../src/app.js');

export const server = http.createServer(app);
await new Promise((resolve) => server.listen(0, resolve));
export const baseUrl = `http://localhost:${server.address().port}`;

after(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  // Activity logs are written just after each response; let them finish first.
  await new Promise((resolve) => setTimeout(resolve, 200));
  await prisma.$disconnect();
});

export const tokenFor = (user, options = { expiresIn: '10m' }) =>
  jwt.sign({ id: user.id, uuid: user.uuid, role: user.role }, process.env.JWT_ACCESS_SECRET, options);

/** Call the API as a user. Resolves to { status, body }. */
export const call = async (user, method, path, body) => {
  const res = await fetch(baseUrl + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(user ? { Authorization: `Bearer ${tokenFor(user)}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let parsed = text;
  try { parsed = JSON.parse(text); } catch { /* not JSON */ }
  return { status: res.status, body: parsed, headers: res.headers };
};

const uid = () => randomUUID().slice(0, 8);

export const makeUser = (role, departmentId = null, name = `${role} ${uid()}`) =>
  prisma.user.create({ data: { name, email: `${uid()}@test.local`, password: 'x', role, departmentId } });

/** One isolated organisation, so files can run in parallel against one database. */
export const makeOrg = async () => {
  const dept = await prisma.department.create({ data: { name: `Dept ${uid()}`, code: uid() } });
  const otherDept = await prisma.department.create({ data: { name: `Dept ${uid()}`, code: uid() } });
  const category = await prisma.category.create({ data: { name: `Cat ${uid()}` } });
  const admin = await makeUser('ADMIN');
  const manager = await makeUser('ASSET_MANAGER');
  const head = await makeUser('DEPARTMENT_HEAD', dept.id);
  const priya = await makeUser('EMPLOYEE', dept.id, 'Priya');
  const raj = await makeUser('EMPLOYEE', dept.id, 'Raj');
  const outsider = await makeUser('EMPLOYEE', otherDept.id, 'Outsider');
  return { dept, otherDept, category, admin, manager, head, priya, raj, outsider };
};

export const makeAsset = (org, data = {}) =>
  prisma.asset.create({
    data: {
      name: `Laptop ${uid()}`, assetTag: `T-${uid()}`, qrCode: `QR-${uid()}`,
      categoryId: org.category.id, departmentId: org.dept.id, createdBy: org.admin.uuid, ...data,
    },
  });

export const makeResource = (org) =>
  prisma.resource.create({ data: { name: `Room ${uid()}`, category: 'Room', departmentId: org.dept.id } });

export const allocate = (org, asset, employee, actor = org.manager, extra = {}) =>
  call(actor, 'POST', '/api/allocations', {
    assetId: asset.id, employeeId: employee.uuid, departmentId: employee.departmentId, ...extra,
  });

export const assetNow = (asset) => prisma.asset.findUnique({ where: { id: asset.id } });

export const OPEN = ['ACTIVE', 'OVERDUE', 'TRANSFER_PENDING'];
export const openAllocations = (asset) =>
  prisma.allocation.findMany({ where: { assetId: asset.id, status: { in: OPEN } } });

export const DAY = 24 * 60 * 60 * 1000;
/** A time tomorrow (UTC), e.g. at(9, 30). */
export const at = (hour, minute = 0) => {
  const d = new Date(Date.now() + DAY);
  d.setUTCHours(hour, minute, 0, 0);
  return d.toISOString();
};
