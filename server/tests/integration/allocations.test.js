import test from 'node:test';
import assert from 'node:assert/strict';
import { prisma, call, makeOrg, makeAsset, allocate, assetNow, openAllocations, DAY } from './helpers.js';

const org = await makeOrg();

const raiseRepair = async (asset) =>
  (await call(org.priya, 'POST', '/api/maintenance', { assetId: asset.id, description: 'Screen flickers' })).body.data;
const approveRepair = (r) => call(org.manager, 'PATCH', `/api/maintenance/${r.id}/approve`);
const finishRepair = async (r) => {
  await call(org.manager, 'PATCH', `/api/maintenance/${r.id}/assign-technician`, { technicianId: org.raj.uuid });
  await call(org.raj, 'PATCH', `/api/maintenance/${r.id}/start`);
  return call(org.raj, 'PATCH', `/api/maintenance/${r.id}/resolve`, { resolutionNotes: 'Replaced the panel' });
};
const requestReturn = async (allocation, condition, actor = org.priya) =>
  call(actor, 'POST', '/api/allocations/returns', { allocationId: allocation.id, condition });

test('rule: a held asset is refused, names the holder, and offers a transfer', async () => {
  const asset = await makeAsset(org);
  const first = await allocate(org, asset, org.priya);
  assert.equal(first.status, 201);

  const second = await allocate(org, asset, org.raj);
  assert.equal(second.status, 409);
  assert.match(second.body.message, /currently held by Priya/);
  assert.equal(second.body.errors[0].allocationId, first.body.data.id);

  const transfer = await call(org.manager, 'POST', '/api/allocations/transfers', {
    allocationId: second.body.errors[0].allocationId, requestedToId: org.raj.uuid, reason: 'Swap',
  });
  assert.equal(transfer.status, 201);
  assert.equal((await call(org.manager, 'PATCH', `/api/allocations/transfers/${transfer.body.data.id}/approve`)).status, 200);
  const open = await openAllocations(asset);
  assert.equal(open.length, 1);
  assert.equal(open[0].employeeId, org.raj.uuid);
});

test('bug 2: resolving a repair keeps a held asset allocated', async () => {
  const asset = await makeAsset(org);
  await allocate(org, asset, org.priya);
  const repair = await raiseRepair(asset);
  await approveRepair(repair);
  assert.equal((await assetNow(asset)).status, 'UNDER_MAINTENANCE');

  assert.equal((await finishRepair(repair)).status, 200);
  assert.equal((await assetNow(asset)).status, 'ALLOCATED');
  assert.equal((await allocate(org, asset, org.raj)).status, 409);
});

test('bug 2: resolving a repair frees an asset nobody holds, once every repair is done', async () => {
  const asset = await makeAsset(org);
  const [a, b] = [await raiseRepair(asset), await raiseRepair(asset)];
  await approveRepair(a);
  await approveRepair(b);
  await finishRepair(a);
  assert.equal((await assetNow(asset)).status, 'UNDER_MAINTENANCE');
  await finishRepair(b);
  assert.equal((await assetNow(asset)).status, 'AVAILABLE');
});

test('bug 3: the second allocation path is gone', async () => {
  const asset = await makeAsset(org);
  const res = await call(org.manager, 'PATCH', `/api/assets/${asset.id}/allocate`, { allocatedToId: org.priya.uuid });
  assert.equal(res.status, 404);
  assert.equal((await assetNow(asset)).status, 'AVAILABLE');
});

test('bug 3: a manager can take an asset back in one step', async () => {
  const asset = await makeAsset(org);
  const { body } = await allocate(org, asset, org.priya);
  const res = await call(org.manager, 'POST', `/api/allocations/${body.data.id}/return`, { condition: 'GOOD' });
  assert.equal(res.status, 200);
  assert.equal((await assetNow(asset)).status, 'AVAILABLE');
  assert.equal((await openAllocations(asset)).length, 0);
  assert.equal((await call(org.priya, 'POST', `/api/allocations/${body.data.id}/return`, { condition: 'GOOD' })).status, 403);
});

test('bug 4: manual status changes cannot contradict an allocation', async () => {
  const asset = await makeAsset(org);
  await allocate(org, asset, org.priya);
  const set = (toStatus) => call(org.manager, 'PATCH', `/api/assets/${asset.id}/status`, { toStatus, reason: 'test' });
  assert.equal((await set('AVAILABLE')).status, 409);
  assert.equal((await assetNow(asset)).status, 'ALLOCATED');

  // Losing it closes the allocation as LOST rather than pretending it came back.
  assert.equal((await set('LOST')).status, 200);
  assert.equal((await openAllocations(asset)).length, 0);
  assert.equal((await prisma.allocation.findFirst({ where: { assetId: asset.id } })).status, 'LOST');

  const free = await makeAsset(org);
  const res = await call(org.manager, 'PATCH', `/api/assets/${free.id}/status`, { toStatus: 'ALLOCATED', reason: 'test' });
  assert.equal(res.status, 400);
});

test('bug 5: a return during a repair leaves the asset under maintenance', async () => {
  const asset = await makeAsset(org);
  const { body } = await allocate(org, asset, org.priya);
  await approveRepair(await raiseRepair(asset));
  const ret = await requestReturn(body.data, 'GOOD');
  assert.equal((await call(org.manager, 'PATCH', `/api/allocations/returns/${ret.body.data.id}/approve`)).status, 200);
  assert.equal((await assetNow(asset)).status, 'UNDER_MAINTENANCE');
});

test('bug 5: a damaged return opens a repair that can be completed', async () => {
  const asset = await makeAsset(org);
  const { body } = await allocate(org, asset, org.priya);
  const ret = await requestReturn(body.data, 'DAMAGED');
  await call(org.manager, 'PATCH', `/api/allocations/returns/${ret.body.data.id}/approve`);
  assert.equal((await assetNow(asset)).status, 'UNDER_MAINTENANCE');
  const tickets = await prisma.maintenanceRequest.findMany({ where: { assetId: asset.id } });
  assert.equal(tickets.length, 1);
  await finishRepair(tickets[0]);
  assert.equal((await assetNow(asset)).status, 'AVAILABLE');
});

test('a return left over from before a transfer cannot free the new holder\'s asset', async () => {
  const asset = await makeAsset(org);
  const { body } = await allocate(org, asset, org.priya);
  const ret = await requestReturn(body.data, 'GOOD');
  const transfer = await call(org.manager, 'POST', '/api/allocations/transfers', {
    allocationId: body.data.id, requestedToId: org.raj.uuid,
  });
  await call(org.manager, 'PATCH', `/api/allocations/transfers/${transfer.body.data.id}/approve`);
  assert.equal((await call(org.manager, 'PATCH', `/api/allocations/returns/${ret.body.data.id}/approve`)).status, 400);
  assert.equal((await assetNow(asset)).status, 'ALLOCATED');
});

test('bug 7: simultaneous allocations produce exactly one open allocation', async () => {
  const asset = await makeAsset(org);
  const results = await Promise.all(
    [org.priya, org.raj, org.priya, org.raj, org.priya, org.raj].map((e) => allocate(org, asset, e))
  );
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 409, 409, 409, 409, 409]);
  assert.equal((await openAllocations(asset)).length, 1);
});

test('bug 7: the database itself refuses a second open allocation', async () => {
  const asset = await makeAsset(org);
  const row = { assetId: asset.id, employeeId: org.priya.uuid, departmentId: org.dept.id, allocatedById: org.manager.uuid };
  await prisma.allocation.create({ data: row });
  await assert.rejects(prisma.allocation.create({ data: { ...row, status: 'OVERDUE' } }), { code: 'P2002' });
  await prisma.allocation.create({ data: { ...row, status: 'RETURNED' } });
});

test('bug 14: a Department Head\'s search stays inside their department', async () => {
  const mine = await makeAsset(org, { name: 'Zephyr mine' });
  const theirs = await makeAsset(org, { name: 'Zephyr theirs', departmentId: org.otherDept.id });
  const unrelated = await makeAsset(org, { name: 'Unrelated' });
  await allocate(org, mine, org.priya);
  await allocate(org, theirs, org.outsider);
  await allocate(org, unrelated, org.raj);
  const { body } = await call(org.head, 'GET', '/api/allocations?search=zephyr&limit=100');
  assert.deepEqual(body.data.map((a) => a.asset.name), ['Zephyr mine']);
  assert.equal(body.meta.total, 1, 'list responses include pagination');

  const filtered = await call(org.head, 'GET', `/api/allocations?departmentId=${org.otherDept.id}`);
  assert.equal(filtered.body.data.length, 0);
});

test('bug 15: a Department Head cannot edit another department\'s allocation', async () => {
  const asset = await makeAsset(org, { departmentId: org.otherDept.id });
  const { body } = await allocate(org, asset, org.outsider);
  const edit = (user) => call(user, 'PATCH', `/api/allocations/${body.data.id}`, { notes: 'hello' });
  assert.equal((await edit(org.head)).status, 403);
  assert.equal((await edit(org.manager)).status, 200);
});

test('a Department Head cannot change the status of another department\'s asset', async () => {
  const asset = await makeAsset(org, { departmentId: org.otherDept.id });
  const res = await call(org.head, 'PATCH', `/api/assets/${asset.id}/status`, { toStatus: 'RETIRED', reason: 'x' });
  assert.equal(res.status, 403);
});

test('rule: overdue returns are flagged once, with notifications', async () => {
  const { flagOverdueAllocations } = await import('../../src/utils/scheduler.js');
  const asset = await makeAsset(org);
  const { body } = await allocate(org, asset, org.priya, org.manager, {
    expectedReturnDate: new Date(Date.now() - 3 * DAY).toISOString(),
  });
  await flagOverdueAllocations();
  await flagOverdueAllocations();
  const id = body.data.id;
  assert.equal((await prisma.allocation.findUnique({ where: { id } })).status, 'OVERDUE');
  const notes = await prisma.notification.findMany({ where: { relatedEntityId: id, type: 'OVERDUE_RETURN' } });
  assert.deepEqual(notes.map((n) => n.userId).sort(), [org.priya.uuid, org.manager.uuid].sort());
  const stats = await call(org.admin, 'GET', '/api/employees/dashboard-stats');
  assert.ok(stats.body.data.overdueReturns >= 1);
  assert.equal((await allocate(org, asset, org.raj)).status, 409, 'overdue still counts as held');
});
