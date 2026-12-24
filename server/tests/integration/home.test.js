import test from 'node:test';
import assert from 'node:assert/strict';
import { prisma, call, makeOrg, makeAsset, makeResource, makeUser, allocate, at, DAY } from './helpers.js';

const org = await makeOrg();
const home = async (user) => {
  const res = await call(user, 'GET', '/api/home');
  assert.equal(res.status, 200);
  return res.body.data;
};
const day = (offset) => new Date(Date.now() + offset * DAY).toISOString().slice(0, 10);
const ok = (res) => { assert.ok(res.status < 300, JSON.stringify(res.body)); return res.body.data; };

const [free, overdue, dueToday, dueLater, moving, returning, broken] = await Promise.all(
  Array.from({ length: 7 }, () => makeAsset(org))
);
const elsewhere = await makeAsset(org, { departmentId: org.otherDept.id });

ok(await allocate(org, dueToday, org.priya, org.manager, { expectedReturnDate: day(0) }));
ok(await allocate(org, dueLater, org.priya, org.manager, { expectedReturnDate: day(8) }));
const late = ok(await allocate(org, overdue, org.raj));
await prisma.allocation.update({ where: { id: late.id }, data: { expectedReturnDate: new Date(day(-3)) } });
const held = ok(await allocate(org, moving, org.priya));
const back = ok(await allocate(org, returning, org.priya));
ok(await allocate(org, elsewhere, org.outsider));
ok(await call(org.priya, 'POST', '/api/allocations/transfers', { allocationId: held.id, requestedToId: org.raj.uuid, reason: 'New project' }));
ok(await call(org.priya, 'POST', '/api/allocations/returns', { allocationId: back.id, condition: 'GOOD' }));
ok(await call(org.raj, 'POST', '/api/maintenance', { assetId: broken.id, description: 'Screen flickers' }));
const resource = await makeResource(org);
ok(await call(org.priya, 'POST', '/api/bookings', { resourceId: resource.id, title: 'Standup', purpose: 'Daily', startDateTime: at(9), endDateTime: at(10) }));

test('home: a Department Head sees figures for their department only', async () => {
  const data = await home(org.head);
  assert.deepEqual(data.figures, {
    available: 2, allocated: 5, maintenanceToday: 0, activeBookings: 1, pendingTransfers: 1, upcomingReturns: 1, overdueReturns: 1,
  });
  assert.deepEqual(data.overdue.map((o) => [o.asset.id, o.holder.name, o.daysUntilDue]), [[overdue.id, 'Raj', -3]]);
  assert.deepEqual(data.upcoming.map((o) => [o.asset.id, o.daysUntilDue]), [[dueToday.id, 0]]);
  assert.deepEqual(data.queue.items.map((i) => i.type), ['TRANSFER'], 'heads do not decide returns or repairs');
  assert.ok(![free, broken].some((a) => data.queue.items.some((i) => i.asset.id === a.id)));
});

test('home: an Employee sees only their own figures and no queue', async () => {
  const data = await home(org.priya);
  assert.deepEqual(data.figures, {
    allocated: 4, maintenanceToday: 0, activeBookings: 1, pendingTransfers: 1, upcomingReturns: 1, overdueReturns: 0,
  });
  assert.equal(data.queue.total, 0);
  assert.equal((await home(org.raj)).overdue.length, 1);
  assert.equal((await home(org.outsider)).figures.allocated, 1);
});

test('home: managers get one queue of transfers, returns and repairs, oldest first', async () => {
  const data = await home(org.manager);
  const mine = data.queue.items.filter((i) => [moving.id, returning.id, broken.id].includes(i.asset.id));
  assert.deepEqual(mine.map((i) => i.type), ['TRANSFER', 'RETURN', 'REPAIR']);
  assert.equal(mine[0].to.name, 'Raj');
  assert.doesNotMatch(JSON.stringify(data), /@test\.local|password/);
});

test('home: a Department Head without a department sees nothing, and signing in is required', async () => {
  const data = await home(await makeUser('DEPARTMENT_HEAD'));
  assert.ok(Object.values(data.figures).every((n) => n === 0));
  assert.equal(data.queue.total + data.overdue.length, 0);
  assert.equal((await call(null, 'GET', '/api/home')).status, 401);
});

test('timeline: one merged history, with status changes folded into their cause', async () => {
  const asset = await makeAsset(org);
  ok(await allocate(org, asset, org.priya));
  const ticket = ok(await call(org.priya, 'POST', '/api/maintenance', { assetId: asset.id, description: 'Keys stick', priority: 'HIGH' }));
  ok(await call(org.manager, 'PATCH', `/api/maintenance/${ticket.id}/approve`));
  const get = (user) => call(user, 'GET', `/api/assets/${asset.id}/timeline`);

  const entries = ok(await get(org.manager));
  const titles = entries.map((e) => e.title);
  assert.deepEqual(titles, ['Repair approved', 'Problem reported, high priority', 'Allocated to Priya']);
  assert.deepEqual(entries[0].statusChange, { from: 'ALLOCATED', to: 'UNDER_MAINTENANCE' });

  assert.equal(ok(await get(org.priya)).length, 3, 'the holder sees their own history');
  assert.deepEqual(ok(await get(org.outsider)), [], 'others do not see who had it');
  const otherHead = await makeUser('DEPARTMENT_HEAD', org.otherDept.id);
  assert.equal((await get(otherHead)).status, 403);
});

test('asset details carry no email addresses or history', async () => {
  const data = ok(await call(org.outsider, 'GET', `/api/assets/${moving.id}`));
  assert.equal(data.allocatedTo.name, 'Priya');
  assert.doesNotMatch(JSON.stringify(data), /@test\.local/);
  assert.equal(data.statusHistory, undefined);
  assert.equal(data.auditLogs, undefined);
  assert.equal(data.allocations[0].returns.length, 0);
  const waiting = ok(await call(org.manager, 'GET', `/api/assets/${returning.id}`));
  assert.equal(waiting.allocations[0].returns.length, 1, 'a waiting return is visible on the asset');
});
