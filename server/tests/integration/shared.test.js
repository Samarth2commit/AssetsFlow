import test from 'node:test';
import assert from 'node:assert/strict';
import { prisma, call, makeOrg, makeAsset, allocate, at } from './helpers.js';

const org = await makeOrg();
const ok = (res) => { assert.ok(res.status < 300, JSON.stringify(res.body)); return res.body.data; };
const edit = (asset, data, actor = org.manager) => call(actor, 'PUT', `/api/assets/${asset.id}`, {
  name: asset.name, categoryId: asset.categoryId, condition: 'GOOD', departmentId: asset.departmentId, ...data,
});
const share = async (data) => {
  const asset = await makeAsset(org, data);
  ok(await edit(asset, { isBookable: true }));
  return { asset, resource: await prisma.resource.findUnique({ where: { assetId: asset.id } }) };
};
const book = (resource, from, to, actor = org.priya) => call(actor, 'POST', '/api/bookings', {
  resourceId: resource.id, title: 'Site visit', purpose: 'Photos', startDateTime: at(from), endDateTime: at(to),
});

test('shared asset: marking it bookable makes it bookable, and edits carry over', async () => {
  const { asset, resource } = await share();
  assert.equal(resource.name, asset.name);
  ok(await book(resource, 9, 10));
  ok(await edit(asset, { isBookable: true, name: 'Renamed camera' }));
  assert.equal((await prisma.resource.findUnique({ where: { id: resource.id } })).name, 'Renamed camera');
  assert.equal(await prisma.resource.count({ where: { assetId: asset.id } }), 1);
  assert.equal((await call(org.manager, 'PUT', `/api/resources/${resource.id}`, { name: 'Other' })).status, 409);
});

test('shared asset: registering one as bookable links it at once', async () => {
  const asset = ok(await call(org.manager, 'POST', '/api/assets', { name: 'Drone', categoryId: org.category.id, isBookable: true, condition: 'NEW' }));
  assert.ok(await prisma.resource.findUnique({ where: { assetId: asset.id } }));
});

test('shared asset: it is never held by one person as well', async () => {
  const { asset } = await share();
  assert.equal((await allocate(org, asset, org.priya)).status, 409);
  const held = await makeAsset(org);
  ok(await allocate(org, held, org.raj));
  const res = await edit(held, { isBookable: true });
  assert.equal(res.status, 409);
  assert.match(res.body.message, /Raj/);
});

test('shared asset: allocating and sharing at the same moment cannot both win', async () => {
  for (let i = 0; i < 5; i++) {
    const asset = await makeAsset(org);
    const results = await Promise.all([allocate(org, asset, org.priya), edit(asset, { isBookable: true })]);
    assert.equal(results.filter((r) => r.status < 300).length, 1, results.map((r) => r.status).join());
  }
});

test('shared asset: no bookings while in repair, and they open again afterwards', async () => {
  const { asset, resource } = await share();
  const kept = ok(await book(resource, 9, 10));
  const ticket = ok(await call(org.priya, 'POST', '/api/maintenance', { assetId: asset.id, description: 'Lens is loose' }));
  ok(await call(org.manager, 'PATCH', `/api/maintenance/${ticket.id}/approve`));
  const refused = await book(resource, 11, 12);
  assert.equal(refused.status, 409);
  assert.match(refused.body.message, /in repair/);
  assert.match(ok(await call(org.priya, 'GET', `/api/resources/${resource.id}`)).unavailableReason, /in repair/);
  assert.equal((await prisma.booking.findUnique({ where: { id: kept.id } })).status, 'UPCOMING', 'a repair may finish in time');
  ok(await call(org.manager, 'PATCH', `/api/maintenance/${ticket.id}/assign-technician`, { technicianId: org.raj.uuid }));
  ok(await call(org.raj, 'PATCH', `/api/maintenance/${ticket.id}/start`));
  ok(await call(org.raj, 'PATCH', `/api/maintenance/${ticket.id}/resolve`, { resolutionNotes: 'Tightened' }));
  ok(await book(resource, 11, 12));
});

test('shared asset: open bookings block unsharing, and losing it cancels them with a notice', async () => {
  const { asset, resource } = await share();
  const booking = ok(await book(resource, 9, 10));
  assert.equal((await edit(asset, { isBookable: false })).status, 409);
  ok(await call(org.manager, 'PATCH', `/api/assets/${asset.id}/status`, { toStatus: 'LOST', reason: 'Left on a train' }));
  assert.equal((await prisma.booking.findUnique({ where: { id: booking.id } })).status, 'CANCELLED');
  const note = await prisma.notification.findFirst({ where: { userId: org.priya.uuid, relatedEntityId: booking.id, type: 'BOOKING_CANCELLED' } });
  assert.match(note.message, /reported lost/);
  assert.equal((await book(resource, 13, 14)).status, 409);
});

test('home: employees get their own items, managers a status breakdown, admins oversight', async () => {
  const mine = ok(await call(org.raj, 'GET', '/api/home'));
  assert.equal(mine.mine.assets.length, 1);
  assert.equal(mine.statuses, undefined);
  const head = ok(await call(org.head, 'GET', '/api/home'));
  assert.equal(head.statuses.LOST, 1);
  assert.equal(head.oversight, undefined);
  const { oversight } = ok(await call(org.admin, 'GET', '/api/home'));
  assert.equal(oversight.weeks.length, 8);
  assert.ok(oversight.weeks.at(-1).allocated >= 1);
  assert.ok(oversight.exceptions.lostRecently >= 1);
});
