import test from 'node:test';
import assert from 'node:assert/strict';
import { prisma, call, makeOrg, makeAsset, assetNow } from './helpers.js';

const org = await makeOrg();
const raise = async (asset) =>
  (await call(org.priya, 'POST', '/api/maintenance', { assetId: asset.id, description: 'Broken hinge' })).body.data;
const patch = (user, r, path, body) => call(user, 'PATCH', `/api/maintenance/${r.id}${path}`, body);
const statusOf = async (r) => (await prisma.maintenanceRequest.findUnique({ where: { id: r.id } })).status;

test('rule: work cannot start before approval, and approval moves the asset', async () => {
  const asset = await makeAsset(org);
  const r = await raise(asset);
  assert.equal((await assetNow(asset)).status, 'AVAILABLE');
  assert.equal((await patch(org.manager, r, '/start')).status, 400);
  assert.equal((await patch(org.priya, r, '/approve')).status, 403);
  assert.equal((await patch(org.manager, r, '/approve')).status, 200);
  assert.equal((await assetNow(asset)).status, 'UNDER_MAINTENANCE');
});

test('bug 6: the generic status endpoint enforces order and role', async () => {
  const asset = await makeAsset(org);
  const r = await raise(asset);
  const set = (user, status, extra) => patch(user, r, '', { status, ...extra });
  const notes = { resolutionNotes: 'All fixed now' };

  assert.equal((await set(org.priya, 'RESOLVED', notes)).status, 403);
  assert.equal((await set(org.manager, 'RESOLVED', notes)).status, 400);
  assert.equal((await set(org.manager, 'PENDING')).status, 400);
  assert.equal(await statusOf(r), 'PENDING');

  assert.equal((await set(org.manager, 'APPROVED')).status, 200);
  assert.equal((await set(org.manager, 'TECHNICIAN_ASSIGNED')).status, 400, 'needs a technician');
  assert.equal((await set(org.manager, 'TECHNICIAN_ASSIGNED', { technicianId: org.raj.uuid })).status, 200);
  assert.equal((await set(org.priya, 'IN_PROGRESS')).status, 403);
  assert.equal((await set(org.raj, 'IN_PROGRESS')).status, 200);
  assert.equal((await set(org.raj, 'RESOLVED')).status, 400, 'needs notes');
  assert.equal((await set(org.raj, 'RESOLVED', notes)).status, 200);
  assert.equal((await assetNow(asset)).status, 'AVAILABLE');
});

test('bug 6: /resolve checks the current status', async () => {
  const r = await raise(await makeAsset(org));
  assert.equal((await patch(org.manager, r, '/resolve', { resolutionNotes: 'Skipped ahead' })).status, 400);
  assert.equal(await statusOf(r), 'PENDING');
});

test('an assigned technician can see the ticket they must work on', async () => {
  const r = await raise(await makeAsset(org));
  await patch(org.manager, r, '/approve');
  await patch(org.manager, r, '/assign-technician', { technicianId: org.raj.uuid });
  const { body } = await call(org.raj, 'GET', '/api/maintenance?limit=100');
  assert.ok(body.data.some((x) => x.id === r.id));
  assert.equal((await call(org.raj, 'GET', `/api/maintenance/${r.id}`)).status, 200);
  assert.equal((await call(org.outsider, 'GET', `/api/maintenance/${r.id}`)).status, 403);
});
