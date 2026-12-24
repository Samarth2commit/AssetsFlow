import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { prisma, call, baseUrl, makeOrg, makeResource, makeUser, at, DAY } from './helpers.js';

const org = await makeOrg();
const post = (path, body, cookie) => fetch(`${baseUrl}/api/auth/${path}`, {
  method: 'POST', headers: { 'Content-Type': 'application/json', ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body ?? {}),
});
const OLD = 'Oldpass123';
const NEW = 'Newpass123';

/** Sign up and log in for real, so there are genuine sessions to end. */
const signIn = async () => {
  const email = `reset-${Date.now()}-${Math.random().toString(36).slice(2)}@test.local`;
  await post('signup', { name: 'Reset Person', email, password: OLD });
  const res = await post('login', { email, password: OLD });
  return { email, cookie: res.headers.get('set-cookie').split(';')[0], ...(await res.json()).data };
};

/** Ask for a link and read it from the console, as a developer would. */
const requestLink = async (t, email) => {
  const lines = [];
  const log = t.mock.method(console, 'log', (line) => lines.push(String(line)));
  const res = await post('forgot-password', { email });
  for (let i = 0; i < 50 && !lines.some((l) => l.includes('#token=')); i++) await new Promise((r) => setTimeout(r, 20));
  log.mock.restore();
  return { res, body: await res.json(), token: lines.join('\n').match(/#token=(\S+)/)?.[1] };
};

test('forgot password: same answer for known and unknown emails, and only a hash is stored', async (t) => {
  const { email } = await signIn();
  const known = await requestLink(t, email);
  const unknown = await post('forgot-password', { email: 'nobody@test.local' });
  assert.equal(known.res.status, 200);
  assert.equal(unknown.status, 200);
  assert.deepEqual(known.body, await unknown.json());
  const [row] = await prisma.passwordResetToken.findMany({ where: { user: { email } } });
  assert.equal(row.tokenHash, createHash('sha256').update(known.token).digest('hex'));
});

test('forgot password: a reset ends every session and the link works once', async (t) => {
  const { email, cookie, accessToken } = await signIn();
  const { token: spare } = await requestLink(t, email);
  const { token } = await requestLink(t, email);
  const me = () => fetch(`${baseUrl}/api/auth/me`, { headers: { Authorization: `Bearer ${accessToken}` } });
  assert.equal((await me()).status, 200);
  assert.equal((await post('reset-password', { token, password: 'weak' })).status, 400);

  const results = await Promise.all([1, 2, 3].map(() => post('reset-password', { token, password: NEW })));
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 400, 400]);

  assert.equal((await me()).status, 401, 'access token ended');
  assert.equal((await post('refresh', {}, cookie)).status, 401, 'refresh token ended');
  assert.equal((await post('reset-password', { token: spare, password: NEW })).status, 400, 'other links are used up');
  assert.equal((await post('login', { email, password: OLD })).status, 401);
  const login = await post('login', { email, password: NEW });
  const { data } = await login.json();
  assert.equal(login.status, 200);
  assert.ok(!('password' in data.user) && !('sessionVersion' in data.user));
  assert.equal((await post('refresh', {}, login.headers.get('set-cookie').split(';')[0])).status, 200);
});

test('forgot password: expired links and inactive accounts are refused', async (t) => {
  const { email } = await signIn();
  const { token } = await requestLink(t, email);
  await prisma.passwordResetToken.updateMany({ where: { user: { email } }, data: { expiresAt: new Date(Date.now() - 1000) } });
  assert.equal((await post('reset-password', { token, password: NEW })).status, 400);
  const other = await requestLink(t, email);
  await prisma.user.update({ where: { email }, data: { status: 'INACTIVE' } });
  assert.equal((await post('reset-password', { token: other.token, password: NEW })).status, 400);
  await post('forgot-password', { email });
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(await prisma.passwordResetToken.count({ where: { user: { email } } }), 2, 'no link for an inactive account');
});

test('employee admin endpoints never return the password hash', async () => {
  const person = await makeUser('EMPLOYEE', org.dept.id);
  const path = `/api/employees/${person.uuid}`;
  for (const [end, body] of [['role', { role: 'ASSET_MANAGER' }], ['department', { departmentId: org.otherDept.id }], ['status', { status: 'INACTIVE' }]]) {
    const res = await call(org.admin, 'PATCH', `${path}/${end}`, body);
    assert.equal(res.status, 200);
    assert.ok(!('password' in res.body.data), end);
    assert.equal(res.body.data.uuid, person.uuid);
  }
  const loose = await makeUser('EMPLOYEE');
  const { body } = await call(org.admin, 'GET', '/api/employees?departmentId=none&limit=100');
  assert.ok(body.data.some((e) => e.uuid === loose.uuid) && body.data.every((e) => !e.department));
});

test('notifications: filters, working links, unread again, own only', async () => {
  const me = await makeUser('EMPLOYEE', org.dept.id);
  const add = (type, extra) => prisma.notification.create({ data: { userId: me.uuid, type, message: type, ...extra } });
  await add('BOOKING_CREATED', { relatedEntityId: 'b1', link: '/resource-booking' });
  await add('TRANSFER_REJECTED');
  await add('MAINTENANCE_APPROVED');
  await add('OVERDUE_RETURN');
  const audit = await add('Audit Assigned', { link: '/audits/a1' });
  const list = async (query = '') => (await call(me, 'GET', `/api/notifications?${query}`)).body;
  const types = async (query) => (await list(query)).data.map((n) => n.type).sort();
  assert.deepEqual(await types('category=bookings'), ['BOOKING_CREATED']);
  assert.deepEqual(await types('category=approvals'), ['MAINTENANCE_APPROVED', 'TRANSFER_REJECTED']);
  assert.deepEqual(await types('category=alerts'), ['Audit Assigned', 'OVERDUE_RETURN']);
  assert.equal((await list('category=constructor&limit=abc&page=-3')).data.length, 5, 'nonsense is ignored');
  assert.deepEqual(Object.fromEntries((await list()).data.map((n) => [n.type, n.link])), {
    BOOKING_CREATED: '/resource-booking?booking=b1', TRANSFER_REJECTED: '/allocations/transfers', MAINTENANCE_APPROVED: '/maintenance',
    OVERDUE_RETURN: '/allocations', 'Audit Assigned': '/audits/a1',
  });
  const unread = async () => (await list('read=false')).pagination.total;
  await call(org.priya, 'PATCH', `/api/notifications/${audit.id}/read`);
  assert.equal(await unread(), 5, 'someone else cannot mark it');
  await call(me, 'PATCH', `/api/notifications/${audit.id}/read`);
  assert.equal(await unread(), 4);
  await call(me, 'PATCH', `/api/notifications/${audit.id}/read`, { read: false });
  assert.equal(await unread(), 5);
});

test('bookings: a date range includes bookings that began before it', async () => {
  const room = await makeResource(org);
  const long = await call(org.priya, 'POST', '/api/bookings', {
    resourceId: room.id, title: 'Offsite', purpose: 'Two days', startDateTime: at(9), endDateTime: new Date(Date.parse(at(9)) + 2 * DAY).toISOString(),
  });
  const day = Date.parse(at(9)) + DAY;
  const { body } = await call(org.priya, 'GET', `/api/bookings?resourceId=${room.id}&startDate=${new Date(day).toISOString()}&endDate=${new Date(day + 3600e3).toISOString()}`);
  assert.deepEqual(body.data.map((b) => b.id), [long.body.data.id]);
});
