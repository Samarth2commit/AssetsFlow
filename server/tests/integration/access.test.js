import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { prisma, call, makeOrg, makeAsset, makeUser, tokenFor, server, baseUrl } from './helpers.js';
import { initSocket } from '../../src/config/socket.js';

const { io: connect } = createRequire(import.meta.url)('socket.io-client');
const org = await makeOrg();
const io = initSocket(server);
test.after(() => io.close());

test('rule: signup always creates an Employee, and only an Admin assigns roles', async () => {
  const email = `new-${Date.now()}@test.local`;
  const res = await call(null, 'POST', '/api/auth/signup', { name: 'New Person', email, password: 'Password1', role: 'ADMIN' });
  assert.equal(res.status, 201);
  const user = await prisma.user.findUnique({ where: { email } });
  assert.equal(user.role, 'EMPLOYEE');
  const promote = (actor) => call(actor, 'PATCH', `/api/employees/${user.uuid}/role`, { role: 'ASSET_MANAGER' });
  for (const actor of [org.manager, org.head, org.priya]) assert.equal((await promote(actor)).status, 403);
  assert.equal((await promote(org.admin)).status, 200);

  await new Promise((r) => setTimeout(r, 300)); // activity logs are written after the response
  const log = await prisma.activityLog.findFirst({ where: { entityId: user.uuid, action: 'ROLE_CHANGED' } });
  assert.equal(log.newValue.role, 'ASSET_MANAGER');
  assert.equal(log.newValue.password, undefined, 'password hashes stay out of the log');
});

test('bug 9: every role can fill dropdowns, while admin endpoints stay locked', async () => {
  for (const user of [org.manager, org.head, org.priya]) {
    for (const kind of ['departments', 'categories', 'employees']) {
      const res = await call(user, 'GET', `/api/lookups/${kind}`);
      assert.equal(res.status, 200);
      assert.ok(res.body.data.length > 0);
      assert.doesNotMatch(JSON.stringify(res.body), /@test\.local|password/);
      assert.equal((await call(user, 'GET', `/api/${kind}`)).status, 403);
    }
  }
  assert.equal((await call(null, 'GET', '/api/lookups/employees')).status, 401);
});

test('bug 11: live notifications go only to the signed-in user, on every tab', async () => {
  const open = (auth) => new Promise((resolve, reject) => {
    const socket = connect(baseUrl, { auth, transports: ['websocket'], reconnection: false, forceNew: true });
    socket.received = [];
    socket.on('notification', (n) => socket.received.push(n));
    socket.on('connect', () => resolve(socket));
    socket.on('connect_error', reject);
  });
  await assert.rejects(open({}));
  await assert.rejects(open({ token: 'forged' }));
  await assert.rejects(open({ token: tokenFor(org.priya, { expiresIn: -5 }) }));

  const sockets = [await open({ token: tokenFor(org.priya) }), await open({ token: tokenFor(org.priya) })];
  const spy = await open({ token: tokenFor(org.raj) });
  spy.emit('register', org.priya.uuid);
  await new Promise((r) => setTimeout(r, 100));
  const { createNotification } = await import('../../src/services/notification.service.js');
  await createNotification({ userId: org.priya.uuid, title: 'Hi', message: 'Private', type: 'TEST' });
  await new Promise((r) => setTimeout(r, 300));
  assert.deepEqual(sockets.map((s) => s.received.length), [1, 1], 'each tab gets it exactly once');
  assert.equal(spy.received.length, 0);
  [...sockets, spy].forEach((s) => s.close());
});

test('bug 17: QR images need, and accept, a Bearer token', async () => {
  const asset = await makeAsset(org);
  assert.equal((await call(null, 'GET', `/api/assets/${asset.id}/qr`)).status, 401);
  const res = await call(org.priya, 'GET', `/api/assets/${asset.id}/qr`);
  assert.equal(res.headers.get('content-type'), 'image/png');
});

test('bug 18: return photos are stored as relative URLs and can be shown cross-origin', async () => {
  const asset = await makeAsset(org);
  const alloc = await prisma.allocation.create({
    data: { assetId: asset.id, employeeId: org.priya.uuid, departmentId: org.dept.id, allocatedById: org.manager.uuid },
  });
  const form = new FormData();
  form.set('allocationId', alloc.id);
  form.set('condition', 'GOOD');
  form.set('file', new Blob(['fake'], { type: 'image/png' }), 'photo.png');
  const res = await fetch(`${baseUrl}/api/allocations/returns`, {
    method: 'POST', headers: { Authorization: `Bearer ${tokenFor(org.priya)}` }, body: form,
  });
  const { photoUrl } = (await res.json()).data;
  const photo = await fetch(new URL(photoUrl, baseUrl));
  assert.equal(await photo.text(), 'fake');
  assert.equal(photo.headers.get('content-type'), 'image/png');
  assert.match(photoUrl, /^\/uploads\//);
  assert.equal(photo.status, 200);
  assert.equal(photo.headers.get('cross-origin-resource-policy'), 'cross-origin');
});

test('uploads: wrong or large files are refused with a reason, and a refused request leaves no file behind', async () => {
  const asset = await makeAsset(org);
  const send = async (user, name, type, size = 4) => {
    const form = new FormData();
    form.set('file', new Blob([Buffer.alloc(size, 7)], { type }), name);
    const res = await fetch(`${baseUrl}/api/assets/${asset.id}/documents`, { method: 'POST', headers: { Authorization: `Bearer ${tokenFor(user)}` }, body: form });
    return { status: res.status, body: await res.json() };
  };
  const wrong = await send(org.manager, 'page.html', 'text/html');
  assert.equal(wrong.status, 400);
  assert.match(wrong.body.message, /Only JPEG/);
  assert.equal((await send(org.manager, 'big.png', 'image/png', 5 * 1024 * 1024 + 1)).status, 400);
  const saved = await send(org.manager, 'Fine.PNG', 'image/png', 1000);
  assert.equal(saved.status, 201);
  const file = await fetch(new URL(saved.body.data.fileUrl, baseUrl));
  assert.deepEqual(Buffer.from(await file.arrayBuffer()), Buffer.alloc(1000, 7));

  const elsewhere = await makeUser('DEPARTMENT_HEAD', org.otherDept.id);
  const marker = 4321;
  assert.equal((await send(elsewhere, 'photo.png', 'image/png', marker)).status, 403);
  const [{ n }] = await prisma.$queryRaw`SELECT count(*)::int AS n FROM uploaded_files WHERE length(data) = ${marker}`;
  assert.equal(n, 0);
  assert.equal((await fetch(`${baseUrl}/uploads/assets/nothing.png`)).status, 404);
});

test('answers from the API are never cached on the way', async () => {
  assert.equal((await call(org.priya, 'GET', '/api/home')).headers.get('cache-control'), 'private, no-store');
});

test('bug 21: duplicate errors name the right thing', async () => {
  const res = await call(org.admin, 'POST', '/api/categories', { name: org.category.name });
  assert.ok([400, 409].includes(res.status));
  assert.doesNotMatch(res.body.message, /User/);
  const { errorHandler } = await import('../../src/middlewares/error.middleware.js');
  let sent;
  const fake = { status: () => fake, json: (b) => { sent = b; } };
  errorHandler(Object.assign(new Error('x'), { code: 'P2002', meta: { modelName: 'Asset', target: ['serialNumber'] } }), {}, fake);
  assert.equal(sent.message, 'Asset with this serial number already exists');
});

test('loading many pages does not use up the sign-in limit', async () => {
  for (let i = 0; i < 105; i += 1) await call(null, 'POST', '/api/auth/refresh');
  const res = await call(null, 'POST', '/api/auth/login', { email: 'nobody@test.local', password: 'wrong' });
  assert.notEqual(res.status, 429);
});
