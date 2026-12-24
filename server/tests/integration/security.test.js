import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { prisma, call, baseUrl, allocate, makeAsset, makeOrg, makeResource, makeUser, tokenFor, at, DAY } from './helpers.js';
import { checkSecrets } from '../../src/config/secrets.js';

const org = await makeOrg();
const uid = () => Math.random().toString(36).slice(2, 10);
const post = (path, body, headers = {}) => fetch(`${baseUrl}/api/auth/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body ?? {}) });
const asProxy = (t) => { process.env.TRUST_PROXY = '1'; t.after(() => { delete process.env.TRUST_PROXY; }); };
const from = (visitor, machine) => ({ 'X-Forwarded-For': visitor, 'CF-Connecting-IP': machine });

test('an Employee cannot read someone else\'s allocation history by asking for it', async () => {
  const asset = await makeAsset(org);
  await allocate(org, asset, org.priya);
  const history = async (user) => (await call(user, 'GET', `/api/allocations/history?employeeId=${org.priya.uuid}`)).body.data.length;
  assert.equal(await history(org.priya), 1);
  assert.equal(await history(org.raj), 0);
  assert.equal(await history(org.manager), 1);
});

test('an Employee does not see costs, sellers, invoices or email addresses', async () => {
  const asset = await makeAsset(org, { acquisitionCost: 4321, vendor: 'Secret Seller', remarks: 'Private note' });
  for (const fileType of ['photo', 'invoice']) await prisma.assetDocument.create({ data: { assetId: asset.id, fileUrl: `/uploads/assets/${fileType}`, fileType, uploadedBy: org.admin.uuid } });
  await allocate(org, asset, org.priya);
  await call(org.priya, 'POST', '/api/maintenance', { assetId: asset.id, description: 'Screen flickers' });
  const paths = [`/api/assets?search=${asset.assetTag}`, `/api/assets/${asset.id}`, '/api/allocations?limit=100', '/api/maintenance'];
  for (const path of paths) {
    const text = JSON.stringify((await call(org.priya, 'GET', path)).body);
    assert.match(text, new RegExp(asset.assetTag), path);
    assert.doesNotMatch(text, /4321|Secret Seller|Private note|assets\/invoice/, path);
  }
  assert.doesNotMatch(JSON.stringify((await call(org.raj, 'GET', paths[0])).body), /@test\.local/);
  assert.equal((await call(org.raj, 'GET', `${paths[0]}&costMin=999999`)).body.data.length, 1, 'cost filters are ignored, so they reveal nothing');
  assert.match(JSON.stringify((await call(org.manager, 'GET', paths[1])).body), /4321.*Secret Seller|Secret Seller.*4321/);
});

test('lists refuse operators and hidden sorting, and never return a whole table', async () => {
  assert.equal((await call(org.raj, 'GET', '/api/assets?limit=9999999')).body.meta.limit, 500);
  assert.equal((await call(org.raj, 'GET', '/api/assets?limit=-5&page=-3')).status, 200);
  assert.equal((await call(org.raj, 'GET', '/api/assets?search=a&search=b')).status, 400);
  assert.equal((await call(org.raj, 'GET', '/api/assets?status=NONSENSE')).status, 400);
  assert.equal((await call(org.raj, 'GET', '/api/assets?sortBy=allocatedTo&order[password]=asc')).status, 200);
  for (const list of ['allocations', 'bookings', 'maintenance', 'resources']) {
    assert.equal((await call(org.raj, 'GET', `/api/${list}?sortBy=employee&order[password]=asc&employeeId[not]=x`)).status, 200, list);
  }
});

test('forged, unsigned, swapped and cookie tokens are refused', async () => {
  const me = async (token, headers = { Authorization: `Bearer ${token}` }) => (await fetch(`${baseUrl}/api/auth/me`, { headers })).status;
  const claims = { id: org.admin.id, uuid: org.admin.uuid, role: 'ADMIN' };
  assert.equal(await me(tokenFor(org.admin)), 200);
  assert.equal(await me(jwt.sign(claims, 'guess')), 401);
  assert.equal(await me(jwt.sign(claims, null, { algorithm: 'none' })), 401);
  assert.equal(await me(jwt.sign(claims, process.env.JWT_ACCESS_SECRET, { algorithm: 'HS512' })), 401);
  assert.equal(await me(jwt.sign(claims, process.env.JWT_REFRESH_SECRET)), 401, 'a refresh token is not an access token');
  assert.equal(await me('', { Cookie: `accessToken=${tokenFor(org.admin)}` }), 401);
  // The role is read from the database, so editing it in a token changes nothing
  const boosted = jwt.sign({ id: org.raj.id, uuid: org.raj.uuid, role: 'ADMIN' }, process.env.JWT_ACCESS_SECRET);
  assert.equal((await fetch(`${baseUrl}/api/employees`, { headers: { Authorization: `Bearer ${boosted}` } })).status, 403);
});

test('signing out ends copied tokens too', async () => {
  const email = `out-${uid()}@test.local`;
  await post('signup', { name: 'Signs Out', email, password: 'Password1' });
  const login = await post('login', { email, password: 'Password1' });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const auth = { Authorization: `Bearer ${(await login.json()).data.accessToken}` };
  assert.equal((await post('logout', {}, auth)).status, 200);
  assert.equal((await fetch(`${baseUrl}/api/auth/me`, { headers: auth })).status, 401);
  assert.equal((await post('refresh', {}, { cookie })).status, 401);
  assert.equal((await post('login', { email, password: 'Password1' })).status, 200);
});

test('a visitor who guesses passwords is stopped, and nobody else is', async (t) => {
  asProxy(t);
  const email = `guess-${uid()}@test.local`;
  await post('signup', { name: 'Target', email, password: 'Password1' }, from('198.51.100.1', '192.0.2.1'));
  const guess = async (visitor, machine, who = email, password = 'Wrong1234') => (await post('login', { email: who, password }, from(visitor, machine))).status;
  const tries = []; for (let i = 0; i < 11; i++) tries.push(await guess('198.51.100.2', '192.0.2.1'));
  assert.deepEqual([tries[9], tries[10]], [401, 429]);
  assert.equal(await guess('198.51.100.3', '192.0.2.1', email, 'Password1'), 200, 'the owner, through the same machine');
  // Inventing a new address for each guess does not help against one account
  let last; for (let i = 0; i < 45; i++) last = await guess(`203.0.113.${i}`, '192.0.2.9');
  assert.equal(last, 429);
  assert.equal(await guess('198.51.100.3', '192.0.2.1', `other-${uid()}@test.local`), 401, 'other accounts are not affected');
});

test('sign-up can be closed, and stops after a daily number', async (t) => {
  t.after(() => { delete process.env.SIGNUP_OPEN; process.env.SIGNUPS_PER_DAY = '100000'; });
  const join = async () => (await post('signup', { name: 'New Person', email: `join-${uid()}@test.local`, password: 'Password1' })).status;
  assert.equal(await join(), 201);
  process.env.SIGNUPS_PER_DAY = '1';
  assert.equal(await join(), 429);
  process.env.SIGNUPS_PER_DAY = '100000'; process.env.SIGNUP_OPEN = 'false';
  assert.equal(await join(), 403);
});

test('one person cannot flood managers, take a room for years or script changes', async (t) => {
  const person = await makeUser('EMPLOYEE', org.dept.id);
  const asset = await makeAsset(org);
  const report = (extra) => call(person, 'POST', '/api/maintenance', { assetId: asset.id, description: 'It is broken', ...extra });
  assert.equal((await report({ photo: 'javascript:alert(1)//https://x' })).status, 400);
  const statuses = []; for (let i = 0; i < 11; i++) statuses.push((await report()).status);
  assert.deepEqual([statuses[9], statuses[10]], [201, 429]);

  const room = await makeResource(org);
  const book = (days, ahead = 0) => call(person, 'POST', '/api/bookings', { resourceId: room.id, title: 'Mine', purpose: 'All of it', startDateTime: new Date(Date.parse(at(9)) + ahead * DAY).toISOString(), endDateTime: new Date(Date.parse(at(10)) + (ahead + days) * DAY).toISOString() });
  assert.equal((await book(40)).status, 400);
  assert.equal((await book(0, 800)).status, 400);
  assert.equal((await book(0)).status, 201);

  t.after(() => { process.env.WRITES_PER_MINUTE = '100000'; });
  process.env.WRITES_PER_MINUTE = '5';
  assert.equal((await call(person, 'PATCH', '/api/notifications/read-all')).status, 429);
  assert.equal((await call(person, 'GET', '/api/notifications')).status, 200, 'reading still works');
});

test('the server refuses to start with missing, shared or example secrets', () => {
  const good = { NODE_ENV: 'production', JWT_ACCESS_SECRET: 'a'.repeat(40), JWT_REFRESH_SECRET: 'b'.repeat(40) };
  assert.doesNotThrow(() => checkSecrets(good));
  assert.throws(() => checkSecrets({ ...good, JWT_ACCESS_SECRET: '' }));
  assert.throws(() => checkSecrets({ ...good, JWT_REFRESH_SECRET: good.JWT_ACCESS_SECRET }));
  assert.throws(() => checkSecrets({ ...good, JWT_ACCESS_SECRET: 'replace-with-a-strong-random-access-secret' }));
});
