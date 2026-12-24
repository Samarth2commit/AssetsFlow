import test, { after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { randomInt, randomUUID } from 'node:crypto';
import { io } from 'socket.io-client';
import jwt from 'jsonwebtoken';
import { prisma, server, baseUrl, call, makeAsset, makeOrg, makeResource, tokenFor, at, DAY } from './helpers.js';
import { demoDatabase } from '../../src/config/db.js';
import { demoDatabaseProblem, isDemoOpen } from '../../src/config/demo.js';
import { initSocket } from '../../src/config/socket.js';
import { refreshDemo } from '../../src/services/demo.service.js';

const org = await makeOrg(); // real people and records, in the main database
const demo = demoDatabase();
process.env.TRUST_PROXY = '1';
after(async () => { await demo.$disconnect(); });
beforeEach(async () => {
  process.env.DEMO_OPEN = 'true';
  delete process.env.DEMO_MAX_SESSIONS;
  await demo.demoSession.updateMany({ data: { endedAt: new Date(), createdAt: new Date(Date.now() - 2 * DAY) } });
});

const address = () => `10.${randomInt(255)}.${randomInt(255)}.${randomInt(255)}`;
const send = async (path, { method = 'POST', token, cookie, ip = address(), machine = address(), body, headers = {} } = {}) => {
  const res = await fetch(baseUrl + path, {
    method,
    headers: { ...(body instanceof FormData ? {} : { 'Content-Type': 'application/json' }), 'X-Forwarded-For': ip, 'CF-Connecting-IP': machine, ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(cookie ? { Cookie: cookie } : {}), ...headers },
    body: body instanceof FormData ? body : body && JSON.stringify(body),
  });
  const text = await res.text();
  let parsed; try { parsed = JSON.parse(text); } catch { parsed = text; }
  return { status: res.status, body: parsed, cookie: res.headers.get('set-cookie')?.split(';')[0] };
};
const start = async (view = 'EMPLOYEE', options = {}) => {
  const res = await send('/api/demo/start', { body: { view }, ...options });
  const token = res.body.data?.accessToken;
  return { ...res, token, user: res.body.data?.user, as: (method, path, body, more) => send(path, { method, token, body, ...more }) };
};

test('the demo is off by default, needs its own database, and does not depend on sign-ups', async () => {
  delete process.env.DEMO_OPEN;
  assert.equal((await send('/api/demo', { method: 'GET' })).body.data.open, false);
  assert.equal((await start()).status, 403);

  const main = 'postgresql://a:b@ep-one.neon.tech/neondb';
  const problem = (DEMO_DATABASE_URL, DATABASE_URL = main) => demoDatabaseProblem({ DATABASE_URL, DEMO_DATABASE_URL });
  assert.match(problem(undefined), /not set/);
  assert.match(problem(main), /_demo/);
  assert.match(problem('postgresql://a:b@h/x_demo', 'postgresql://other:pw@h:5432/x_demo?sslmode=require'), /different/);
  assert.match(problem('postgresql://a:b@ep-one-pooler.neon.tech/x_demo', 'postgresql://a:b@ep-one.neon.tech/x_demo'), /different/);
  assert.match(problem('nonsense'), /not a database address/);
  assert.equal(problem('postgresql://a:b@ep-one.neon.tech/assetflow_demo'), null);
  assert.equal(isDemoOpen({ DEMO_OPEN: 'true', DATABASE_URL: main }), false);

  process.env.DEMO_OPEN = 'true';
  process.env.SIGNUP_OPEN = 'false';
  try { assert.equal((await start()).status, 200); } finally { delete process.env.SIGNUP_OPEN; }
});

test('switching the demo off ends the sessions already open', async () => {
  const guest = await start();
  assert.equal((await guest.as('GET', '/api/auth/me')).status, 200);
  process.env.DEMO_OPEN = 'false';
  assert.equal((await guest.as('GET', '/api/auth/me')).status, 401);
  assert.equal((await send('/api/auth/refresh', { cookie: guest.cookie })).status, 401);
});

test('visitors get only the two offered roles, and cannot edit a token into more', async () => {
  for (const view of ['ADMIN', 'DEPARTMENT_HEAD', '', null, ['EMPLOYEE']]) assert.equal((await start(view)).status, 400, String(view));
  const guest = await start('ASSET_MANAGER');
  assert.equal(guest.user.role, 'ASSET_MANAGER');
  assert.equal(guest.user.password, undefined);
  assert.equal((await guest.as('POST', '/api/demo/switch', { view: 'ADMIN' })).status, 400);
  for (const path of ['employees', 'departments', 'categories', 'activity']) assert.equal((await guest.as('GET', `/api/${path}`)).status, 403, path);

  const me = async (claims, secret = process.env.JWT_ACCESS_SECRET) => (await send('/api/auth/me', { method: 'GET', token: jwt.sign(claims, secret) })).status;
  const claims = { demo: guest.user.demo.session, view: 'ASSET_MANAGER' };
  assert.equal(await me(claims), 200);
  assert.equal(await me({ ...claims, view: 'ADMIN' }), 401);
  assert.equal(await me({ ...claims, demo: randomUUID() }), 401);
  assert.equal(await me(claims, 'guess'), 401);
  assert.equal(await me({ ...claims, id: org.admin.id, uuid: org.admin.uuid }), 200, 'a real id in a demo token is ignored');
  assert.equal((await send('/api/employees', { method: 'GET', token: jwt.sign({ ...claims, id: org.admin.id, role: 'ADMIN' }, process.env.JWT_ACCESS_SECRET) })).status, 403);
});

test('a visitor cannot see or change anything real, and real people do not see the demo', async () => {
  const [asset, room] = [await makeAsset(org, { name: 'Real Secret Laptop' }), await makeResource(org)];
  const repair = await call(org.priya, 'POST', '/api/maintenance', { assetId: asset.id, description: 'A real problem' });
  assert.equal(repair.status, 201);
  const guest = await start('ASSET_MANAGER');
  for (const path of ['assets?search=Real%20Secret', 'assets/search?q=Real%20Secret', 'lookups/employees?search=Outsider', `maintenance?assetId=${asset.id}`]) {
    assert.doesNotMatch(JSON.stringify((await guest.as('GET', `/api/${path}`)).body), /Real Secret|Outsider|A real problem/, path);
  }
  assert.equal((await guest.as('GET', `/api/assets/${asset.id}`)).status, 404);
  assert.equal((await guest.as('PATCH', `/api/maintenance/${repair.body.data.id}/approve`)).status, 404);
  assert.notEqual((await guest.as('POST', '/api/bookings', { resourceId: room.id, title: 'x1', purpose: 'x1', startDateTime: at(9), endDateTime: at(10) })).status, 201);
  assert.notEqual((await guest.as('POST', '/api/allocations', { assetId: asset.id, employeeId: org.priya.uuid })).status, 201);
  const own = (await guest.as('GET', '/api/assets?status=ALLOCATED')).body.data[0];
  assert.equal((await guest.as('POST', '/api/maintenance', { assetId: own.id, description: 'Real words' })).status, 201);

  await new Promise((r) => setTimeout(r, 200)); // the activity log is written just after the answer
  assert.equal(await prisma.activityLog.count({ where: { ipAddress: 'demo' } }), 0);
  // Other test files use the main database at the same time, so look for traces of this visitor, not totals
  const sample = { contains: 'demo visitor' };
  assert.equal(await prisma.maintenanceRequest.count({ where: { description: sample } }), 0);
  assert.equal(await prisma.booking.count({ where: { OR: [{ purpose: sample }, { resourceId: room.id }] } }), 0);
  assert.equal(await prisma.allocation.count({ where: { OR: [{ assetId: asset.id }, { allocatedById: guest.user.uuid }] } }), 0);
  assert.equal(await prisma.notification.count({ where: { userId: guest.user.uuid } }), 0);
  assert.equal(await prisma.demoSession.count() + await prisma.demoState.count(), 0);
  assert.equal((await prisma.maintenanceRequest.findUnique({ where: { id: repair.body.data.id } })).status, 'PENDING');
  assert.equal((await call(org.admin, 'GET', `/api/assets/${own.id}`)).status, 404);
  assert.equal(await prisma.user.count({ where: { email: { endsWith: '@guest.invalid' } } }), 0);
});

test('guests and sample people cannot log in with a password', async () => {
  const guest = await start();
  for (const email of [guest.user.email, 'assetmanager@assetflow.com']) {
    for (const password of ['!', 'Employee1234#']) assert.equal((await send('/api/auth/login', { body: { email, password } })).status, 401);
  }
});

test('uploads, people, passwords and settings are closed, whatever the role allows', async () => {
  const guest = await start('ASSET_MANAGER');
  const asset = (await guest.as('GET', '/api/assets')).body.data[0];
  const someone = (await guest.as('GET', '/api/lookups/employees')).body.data[0];
  const closed = [
    ['POST', '/api/assets'], ['PUT', `/api/assets/${asset.id}`], ['DELETE', `/api/assets/${asset.id}`], ['PATCH', `/api/assets/${asset.id}/status`], ['POST', `/api/assets/${asset.id}/duplicate`], ['POST', `/api/assets/${asset.id}/documents`],
    ['PATCH', `/api/employees/${someone.uuid}/role`], ['PATCH', `/api/employees/${someone.uuid}/status`], ['PATCH', `/api/employees/${someone.uuid}/department`],
    ['POST', '/api/onboarding'], ['POST', '/api/offboarding'], ['POST', '/api/kits'], ['POST', '/api/schedules'], ['POST', '/api/resources'], ['POST', '/api/audit-cycles'], ['POST', '/api/departments'], ['POST', '/api/categories'],
    ['DELETE', `/api/bookings/${randomUUID()}`], ['POST', '/API/assets'], ['POST', '/api/assets/'], ['POST', '/api/bookings/../assets'], ['POST', '/api/assets?x=/api/bookings'],
  ];
  for (const [method, path] of closed) assert.equal((await guest.as(method, path, { role: 'ADMIN', status: 'LOST' })).status, 403, `${method} ${path}`);

  const file = new FormData();
  file.append('file', new Blob(['x'], { type: 'image/png' }), 'x.png');
  for (const path of ['/api/allocations/returns', '/api/bookings', `/api/assets/${asset.id}/documents`]) assert.equal((await guest.as('POST', path, file)).status, 403, path);
  assert.equal((await send('/api/bookings', { token: guest.token, headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: { title: 'x' } })).status, 403);
  assert.equal(await demo.uploadedFile.count(), 0);
});

test('what a visitor types never reaches another visitor', async () => {
  const [writer, reader] = [await start('EMPLOYEE'), await start('ASSET_MANAGER')];
  const rude = 'Rude words http://bad.example';
  const asset = (await writer.as('GET', '/api/assets?search=laptop')).body.data[0] ?? (await writer.as('GET', '/api/assets')).body.data[0];
  const report = await writer.as('POST', '/api/maintenance', { assetId: asset.id, description: rude, photo: 'https://bad.example/x.png' });
  assert.equal(report.status, 201);
  assert.equal(report.body.data.photo, null);
  const room = (await writer.as('GET', '/api/resources')).body.data.find((r) => /room/i.test(r.name));
  const night = new Date(Date.now() + 5 * DAY); night.setUTCHours(20, 0, 0, 0);
  const slot = { resourceId: room.id, startDateTime: night.toISOString(), endDateTime: new Date(night.getTime() + 36e5).toISOString() };
  const booking = await writer.as('POST', '/api/bookings', { ...slot, title: rude, purpose: rude, notes: rude });
  assert.equal(booking.status, 201, JSON.stringify(booking.body));
  await reader.as('PATCH', `/api/maintenance/${report.body.data.id}/reject`, { rejectedReason: rude });

  for (const path of ['/api/maintenance?limit=500', `/api/maintenance/${report.body.data.id}`, '/api/bookings?limit=500&status=UPCOMING', '/api/notifications', '/api/home', `/api/assets/${asset.id}/timeline`]) {
    const text = JSON.stringify((await reader.as('GET', path)).body);
    assert.doesNotMatch(text, /rude|bad\.example/i, path);
  }
  assert.doesNotMatch(JSON.stringify((await writer.as('GET', '/api/notifications')).body), /rude/i);
  const names = JSON.stringify((await reader.as('GET', '/api/lookups/employees')).body);
  assert.doesNotMatch(names, new RegExp(writer.user.name));
  assert.match(names, new RegExp(reader.user.name));

  assert.equal((await writer.as('POST', '/api/maintenance', { assetId: asset.id, description: '' })).status, 400, 'an empty field is still required');
  assert.equal((await writer.as('POST', '/api/maintenance', { assetId: asset.id, description: 'Broken', priority: 'a rude word' })).status, 400);
  assert.equal((await writer.as('POST', '/api/maintenance', { assetId: asset.id, description: { text: rude } })).status, 400);
  assert.equal((await writer.as('POST', '/api/bookings', { ...slot, title: 'Long', purpose: 'Long', endDateTime: new Date(night.getTime() + 3 * DAY).toISOString() })).status, 400);
});

test('signing out ends one visitor\'s session and nobody else\'s', async () => {
  const [one, two] = [await start('ASSET_MANAGER'), await start('ASSET_MANAGER')];
  assert.notEqual(one.user.uuid, two.user.uuid);
  const real = tokenFor(org.manager);
  assert.equal((await one.as('POST', '/api/auth/logout')).status, 200);
  assert.equal((await one.as('GET', '/api/auth/me')).status, 401);
  assert.equal((await send('/api/auth/refresh', { cookie: one.cookie })).status, 401);
  assert.equal((await two.as('GET', '/api/auth/me')).status, 200);
  assert.equal((await send('/api/auth/me', { method: 'GET', token: real })).status, 200);
});

test('a visitor can switch views, reload, and is stopped when the time is up', async () => {
  const guest = await start('EMPLOYEE');
  assert.equal((await guest.as('GET', '/api/reports')).status, 403);
  const switched = await guest.as('POST', '/api/demo/switch', { view: 'ASSET_MANAGER' });
  assert.equal(switched.body.data.user.role, 'ASSET_MANAGER');
  assert.equal((await send('/api/reports', { method: 'GET', token: switched.body.data.accessToken })).status, 200);
  const reloaded = await send('/api/auth/refresh', { cookie: switched.cookie });
  assert.equal(reloaded.body.data.user.role, 'ASSET_MANAGER');
  assert.equal((await send('/api/demo/switch', { token: tokenFor(org.priya), body: { view: 'ASSET_MANAGER' } })).status, 403, 'only for the demo');

  await demo.demoSession.update({ where: { id: guest.user.demo.session }, data: { createdAt: new Date(Date.now() - 3 * 36e5), expiresAt: new Date(Date.now() + 1000) } });
  await guest.as('GET', '/api/auth/me');
  const { expiresAt } = await demo.demoSession.findUnique({ where: { id: guest.user.demo.session } });
  assert.ok(expiresAt - Date.now() < 2000, 'using it does not extend it past two hours');
  await demo.demoSession.update({ where: { id: guest.user.demo.session }, data: { expiresAt: new Date(Date.now() - 1) } });
  assert.equal((await guest.as('GET', '/api/auth/me')).status, 401);
});

test('sessions are limited per visitor and overall, even when asked for at once', async () => {
  const ip = address();
  const many = await Promise.all(Array.from({ length: 9 }, () => start('EMPLOYEE', { ip })));
  assert.equal(many.filter((r) => r.status === 200).length, 5);
  assert.equal(many.filter((r) => r.status === 429).length, 4);
  process.env.DEMO_MAX_SESSIONS = '7';
  const others = await Promise.all(Array.from({ length: 6 }, () => start()));
  assert.equal(others.filter((r) => r.status === 200).length, 2);
  assert.equal(others.filter((r) => r.status === 429).length, 4);
  const [{ visitor }] = await demo.demoSession.findMany({ where: { endedAt: null }, take: 1 });
  assert.doesNotMatch(visitor, /^10\./, 'addresses are not stored');
});

test('one session cannot make endless changes', async () => {
  const guest = await start('ASSET_MANAGER');
  await demo.demoSession.update({ where: { id: guest.user.demo.session }, data: { changes: 58 } });
  const asset = (await guest.as('GET', '/api/assets')).body.data[0];
  const tries = await Promise.all(Array.from({ length: 6 }, () => guest.as('POST', '/api/maintenance', { assetId: asset.id, description: 'Broken' })));
  assert.equal(tries.filter((r) => r.status === 201).length, 2);
  assert.equal(tries.filter((r) => r.status === 429).length, 4);
  assert.equal((await guest.as('GET', '/api/assets')).status, 200, 'looking around still works');
  assert.equal((await guest.as('POST', '/api/auth/logout')).status, 200);
});

test('live alerts reach only the visitor they are for', async () => {
  initSocket(server);
  const [one, two] = [await start('EMPLOYEE'), await start('ASSET_MANAGER')];
  const connect = (token) => new Promise((resolve, reject) => { const s = io(baseUrl, { auth: { token }, transports: ['websocket'], reconnection: false }); s.on('connect', () => resolve(s)); s.on('connect_error', reject); });
  const socket = await connect(two.token);
  const alert = new Promise((resolve) => { socket.on('notification', resolve); });
  const asset = (await one.as('GET', '/api/assets')).body.data[0];
  await one.as('POST', '/api/maintenance', { assetId: asset.id, description: 'Broken' });
  assert.equal((await alert).userId, two.user.uuid);
  const gone = new Promise((resolve) => { socket.on('disconnect', resolve); });
  await two.as('POST', '/api/auth/logout');
  await gone;
  await assert.rejects(connect(two.token));
});

test('the sample data resets when it is due, without touching the main database', async () => {
  const guest = await start('ASSET_MANAGER');
  const all = async () => JSON.stringify([await prisma.user.count(), await prisma.asset.count()]);
  const real = await all();
  const age = (hours) => demo.demoState.update({ where: { id: 1 }, data: { resetAt: new Date(Date.now() - hours * 36e5) } });
  const asset = await demo.asset.findFirst({ where: { status: 'AVAILABLE' } });
  await demo.asset.update({ where: { id: asset.id }, data: { name: 'Changed by a visitor' } });

  assert.equal(await refreshDemo(), false, 'fresh data is left alone');
  await age(4);
  assert.equal(await refreshDemo(), false, 'it waits while someone is using the demo');
  assert.equal((await guest.as('GET', '/api/auth/me')).status, 200);
  await age(13);
  const results = await Promise.all([refreshDemo(), start(), start()]);
  assert.equal(results[0], true);
  assert.deepEqual(results.slice(1).map((r) => r.status), [200, 200]);
  assert.equal((await guest.as('GET', '/api/auth/me')).status, 401, 'an old session ends cleanly');
  assert.equal(await demo.asset.count({ where: { name: 'Changed by a visitor' } }), 0);
  assert.equal(await demo.asset.count(), 150);
  assert.equal(await all(), real);
});

test('a database with accounts the demo did not make is never wiped', async () => {
  const kept = await demo.demoState.findUnique({ where: { id: 1 } });
  await demo.demoState.delete({ where: { id: 1 } });
  const people = await demo.user.count();
  await assert.rejects(refreshDemo(), /Refusing/);
  assert.equal(await demo.user.count(), people);
  await demo.demoState.create({ data: kept });
});
