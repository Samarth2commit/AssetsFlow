import test from 'node:test';
import assert from 'node:assert/strict';
import { DAY, allocate, assetNow, at, call, makeAsset, makeOrg, makeResource, makeUser, openAllocations, prisma } from './helpers.js';

const day = (offset) => new Date(Date.now() + offset * DAY).toISOString().slice(0, 10);
const makeKit = async (org, items = [{ categoryId: org.category.id, quantity: 2 }]) =>
  (await call(org.manager, 'POST', '/api/kits', { name: `Kit ${org.dept.code}`, items })).body.data;

test('kits: only Admins and Asset Managers manage them, and each category is listed once', async () => {
  const org = await makeOrg();
  const kit = await makeKit(org);
  for (const user of [org.head, org.priya]) {
    assert.equal((await call(user, 'GET', '/api/kits')).status, 403);
    assert.equal((await call(user, 'POST', '/api/onboarding', { employeeId: org.priya.uuid, assetIds: [] })).status, 403);
    assert.equal((await call(user, 'GET', '/api/offboarding')).status, 403);
  }
  const line = { categoryId: org.category.id, quantity: 1 };
  assert.equal((await call(org.manager, 'PUT', `/api/kits/${kit.id}`, { name: 'Twice', items: [line, line] })).status, 400);
  assert.equal((await call(org.manager, 'PUT', `/api/kits/${kit.id}`, { name: 'Empty', items: [] })).status, 400);
  const saved = await call(org.manager, 'PUT', `/api/kits/${kit.id}`, { name: `New ${org.dept.code}`, items: [line] });
  assert.deepEqual(saved.body.data.items.map((i) => i.quantity), [1]);
  assert.equal((await call(org.manager, 'POST', '/api/kits', { name: `New ${org.dept.code}`, items: [line] })).status, 409, 'names are unique');
  assert.equal((await call(org.manager, 'DELETE', `/api/kits/${kit.id}`)).status, 200);
});

test('onboarding: suggests free assets, own department and best condition first, and says what is short', async () => {
  const org = await makeOrg();
  const kit = await makeKit(org, [{ categoryId: org.category.id, quantity: 4 }]);
  const elsewhere = await makeAsset(org, { departmentId: org.otherDept.id, condition: 'NEW' });
  const worn = await makeAsset(org, { condition: 'FAIR' });
  const good = await makeAsset(org, { condition: 'NEW' });
  const broken = await makeAsset(org, { condition: 'DAMAGED' });
  await makeAsset(org, { isBookable: true }); await makeAsset(org, { status: 'UNDER_MAINTENANCE' });
  const { items: [item] } = (await call(org.manager, 'GET', `/api/kits/${kit.id}/suggestions?employeeId=${org.priya.uuid}`)).body.data;
  assert.deepEqual(item.suggested, [good.id, worn.id, elsewhere.id]);
  assert.equal(item.short, 1);
  assert.deepEqual(item.options.map((o) => o.id).sort(), [elsewhere, worn, good, broken].map((a) => a.id).sort());
});

test('onboarding: everything is allocated together, or nothing is', async () => {
  const org = await makeOrg();
  const [a, b, taken] = [await makeAsset(org, { condition: 'FAIR' }), await makeAsset(org), await makeAsset(org)];
  await allocate(org, taken, org.raj);
  const onboard = (assetIds) => call(org.manager, 'POST', '/api/onboarding', { employeeId: org.priya.uuid, assetIds, expectedReturnDate: day(90) });

  assert.equal((await onboard([a.id, b.id, taken.id])).status, 409);
  assert.equal((await assetNow(a)).status, 'AVAILABLE');
  assert.equal((await openAllocations(b)).length, 0);
  assert.equal((await onboard([a.id, a.id])).status, 400);

  const done = await onboard([a.id, b.id]);
  assert.equal(done.status, 201, done.body.message);
  for (const asset of [a, b]) {
    const [open] = await openAllocations(asset);
    assert.equal(open.employeeId, org.priya.uuid);
    assert.equal((await assetNow(asset)).status, 'ALLOCATED');
  }
  assert.equal((await openAllocations(a))[0].conditionAtAllocation, 'FAIR');
});

test('onboarding: two managers choosing the same assets do not both get them', async () => {
  const org = await makeOrg();
  const ids = [(await makeAsset(org)).id, (await makeAsset(org)).id];
  const give = (person, assetIds) => call(org.manager, 'POST', '/api/onboarding', { employeeId: person.uuid, assetIds });
  const results = await Promise.all([give(org.priya, ids), give(org.raj, [...ids].reverse())]);
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
  const holders = await prisma.allocation.findMany({ where: { assetId: { in: ids } }, select: { employeeId: true } });
  assert.equal(holders.length, 2);
  assert.equal(new Set(holders.map((h) => h.employeeId)).size, 1);
});

test('offboarding: follows each item, booking and request until nothing is left', async () => {
  const org = await makeOrg();
  const [returned, moved, lost, late] = await Promise.all([1, 2, 3, 4].map(() => makeAsset(org)));
  const given = {};
  for (const asset of [returned, moved, lost]) given[asset.id] = (await allocate(org, asset, org.priya)).body.data;
  const room = await makeResource(org);
  const booking = (await call(org.priya, 'POST', '/api/bookings', { resourceId: room.id, title: 'Handover', purpose: 'Handover', startDateTime: at(9), endDateTime: at(10) })).body.data;
  const problem = (await call(org.priya, 'POST', '/api/maintenance', { assetId: returned.id, priority: 'LOW', description: 'A key is stuck' })).body.data;

  const started = await call(org.manager, 'POST', '/api/offboarding', { employeeId: org.priya.uuid, lastDay: day(7) });
  assert.equal(started.status, 201, started.body.message);
  const { id } = started.body.data;
  const read = async () => (await call(org.manager, 'GET', `/api/offboarding/${id}`)).body.data;
  assert.deepEqual([started.body.data.items.length, started.body.data.bookings[0].id, started.body.data.repairs[0].id, started.body.data.waiting], [3, booking.id, problem.id, 4]);
  assert.equal((await call(org.manager, 'POST', '/api/offboarding', { employeeId: org.priya.uuid })).status, 409, 'one at a time');
  assert.equal((await call(org.manager, 'POST', `/api/offboarding/${id}/complete`)).status, 409);

  await allocate(org, late, org.priya); // handed over after the start
  assert.equal((await read()).items.length, 4);

  await call(org.priya, 'POST', '/api/allocations/returns', { allocationId: given[returned.id].id, condition: 'GOOD' });
  const asked = await read();
  assert.equal(asked.items.find((i) => i.asset.id === returned.id).state, 'RETURN_REQUESTED');
  const request = await prisma.returnRequest.findFirst({ where: { allocationId: given[returned.id].id } });
  await call(org.manager, 'PATCH', `/api/allocations/returns/${request.id}/approve`, {});
  const transfer = await call(org.priya, 'POST', '/api/allocations/transfers', { allocationId: given[moved.id].id, requestedToId: org.raj.uuid, reason: 'Leaving' });
  assert.equal((await call(org.manager, 'PATCH', `/api/allocations/transfers/${transfer.body.data.id}/approve`, {})).status, 200);
  await call(org.manager, 'PATCH', `/api/assets/${lost.id}/status`, { toStatus: 'LOST', reason: 'Not found at home' });
  const [open] = await openAllocations(late);
  await call(org.manager, 'POST', `/api/allocations/${open.id}/return`, { condition: 'GOOD' });
  await call(org.manager, 'PATCH', `/api/bookings/${booking.id}/cancel`, {});

  const now = await read();
  assert.deepEqual(Object.fromEntries(now.items.map((i) => [i.asset.id, i.state])), {
    [returned.id]: 'RETURNED', [moved.id]: 'TRANSFERRED', [lost.id]: 'LOST', [late.id]: 'RETURNED',
  });
  assert.equal(now.items.find((i) => i.asset.id === moved.id).to.name, 'Raj');
  assert.equal(now.waiting, 0);
  const done = await call(org.manager, 'POST', `/api/offboarding/${id}/complete`);
  assert.equal(done.status, 200, done.body.message);
  assert.ok(done.body.data.completedAt);
  assert.equal((await call(org.manager, 'DELETE', `/api/offboarding/${id}`)).status, 400, 'finished ones are kept');
});

test('offboarding: a mistaken start can be undone, and nobody offboards themselves', async () => {
  const org = await makeOrg();
  const { id } = (await call(org.manager, 'POST', '/api/offboarding', { employeeId: org.raj.uuid })).body.data;
  assert.equal((await call(org.manager, 'DELETE', `/api/offboarding/${id}`)).status, 200);
  assert.equal((await call(org.manager, 'POST', '/api/offboarding', { employeeId: org.raj.uuid })).status, 201);
  assert.equal((await call(org.manager, 'POST', '/api/offboarding', { employeeId: org.manager.uuid })).status, 400);
});

test('deactivating someone who still holds assets needs a clear yes', async () => {
  const org = await makeOrg();
  const asset = await makeAsset(org);
  await allocate(org, asset, org.priya);
  const set = (person, body) => call(org.admin, 'PATCH', `/api/employees/${person.uuid}/status`, body);
  const refused = await set(org.priya, { status: 'INACTIVE' });
  assert.equal(refused.status, 409);
  assert.deepEqual(refused.body.errors[0], { code: 'STILL_HOLDS', assets: 1, bookings: 0 });
  assert.match(refused.body.message, /still has 1 asset\./);
  assert.equal((await prisma.user.findUnique({ where: { uuid: org.priya.uuid } })).status, 'ACTIVE');
  assert.equal((await set(org.priya, { status: 'INACTIVE', confirm: true })).status, 200);
  assert.equal((await set(org.raj, { status: 'INACTIVE' })).status, 200, 'nothing held, no question');
  assert.equal((await set(await makeUser('EMPLOYEE', org.dept.id), { status: 'INACTIVE' })).status, 200);
});
