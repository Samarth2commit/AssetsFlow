import test from 'node:test';
import assert from 'node:assert/strict';
import { prisma, call, makeOrg, makeResource, at, DAY } from './helpers.js';

const org = await makeOrg();
const book = (actor, resource, start, end, employee = actor, title = 'Standup') =>
  call(actor, 'POST', '/api/bookings', {
    resourceId: resource.id, employeeId: employee.uuid, departmentId: employee.departmentId ?? org.dept.id,
    title, purpose: 'Team meeting', startDateTime: start, endDateTime: end,
  });
const insert = (resource, startMs, endMs, employee = org.priya, extra = {}) =>
  prisma.booking.create({
    data: {
      resourceId: resource.id, employeeId: employee.uuid, departmentId: employee.departmentId, createdBy: employee.uuid,
      title: 'Direct', purpose: 'x', startDateTime: new Date(Date.now() + startMs), endDateTime: new Date(Date.now() + endMs), ...extra,
    },
  });

test('rule: overlapping bookings are refused, back-to-back ones are allowed', async () => {
  const room = await makeResource(org);
  assert.equal((await book(org.priya, room, at(9), at(10))).status, 201);
  assert.equal((await book(org.raj, room, at(9, 30), at(10, 30))).status, 409);
  assert.equal((await book(org.raj, room, at(10), at(11))).status, 201);
});

test('bug 7: simultaneous bookings for one slot produce exactly one', async () => {
  const room = await makeResource(org);
  const people = [org.priya, org.raj, org.outsider, org.priya, org.raj, org.outsider];
  const results = await Promise.all(people.map((p) => book(p, room, at(9), at(10))));
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 409, 409, 409, 409, 409]);
  assert.equal(await prisma.booking.count({ where: { resourceId: room.id } }), 1);
});

test('bug 7: rescheduling into a taken slot is refused', async () => {
  const room = await makeResource(org);
  await book(org.priya, room, at(9), at(10));
  const { body } = await book(org.priya, room, at(12), at(13));
  const move = (s, e) => call(org.priya, 'PATCH', `/api/bookings/${body.data.id}`, { startDateTime: s, endDateTime: e });
  assert.equal((await move(at(9, 30), at(10, 30))).status, 409);
  assert.equal((await move(at(10), at(11))).status, 200);
});

test('bug 8: bookings become ongoing and completed, including in filters', async () => {
  const room = await makeResource(org);
  const past = await insert(room, -3 * 3600e3, -2 * 3600e3);
  const now = await insert(room, -3600e3, 3600e3);
  const next = await insert(room, 2 * 3600e3, 3 * 3600e3);
  const ids = async (status) =>
    (await call(org.priya, 'GET', `/api/bookings?resourceId=${room.id}&status=${status}`)).body.data.map((b) => b.id);
  assert.deepEqual(await ids('COMPLETED'), [past.id]);
  assert.deepEqual(await ids('ONGOING'), [now.id]);
  assert.deepEqual(await ids('UPCOMING'), [next.id]);
  const move = await call(org.priya, 'PATCH', `/api/bookings/${past.id}`, { startDateTime: at(9), endDateTime: at(10) });
  assert.equal(move.status, 400, 'finished bookings cannot be moved');
});

test('bug 12: people can only book for whom they are allowed to', async () => {
  const room = await makeResource(org);
  assert.equal((await book(org.raj, room, at(9), at(10), org.priya)).status, 403);
  assert.equal((await book(org.head, room, at(9), at(10), org.outsider)).status, 403);
  assert.equal((await book(org.head, room, at(9), at(10), org.priya)).status, 201);
  assert.equal((await book(org.manager, room, at(11), at(12), org.outsider)).status, 201);
});

test('bug 13: everyone sees busy times, without private details', async () => {
  const room = await makeResource(org);
  await book(org.priya, room, at(9), at(10), org.priya, 'Salary review');
  const res = await call(org.outsider, 'GET',
    `/api/bookings/availability?resourceId=${room.id}&start=${at(0)}&end=${at(23)}`);
  assert.equal(res.status, 200);
  assert.equal(res.body.data.length, 1);
  assert.equal(res.body.data[0].startDateTime, at(9));
  assert.doesNotMatch(JSON.stringify(res.body), /Salary|Priya|Team meeting/);

  const clash = await book(org.outsider, room, at(9), at(10));
  assert.equal(clash.status, 409);
  assert.doesNotMatch(JSON.stringify(clash.body), /Salary|Priya/);
});

test('bug 14: a Department Head\'s booking search does not widen access', async () => {
  const room = await makeResource(org);
  await insert(room, DAY, DAY + 3600e3, org.outsider, { title: 'Quokka theirs' });
  await insert(room, 2 * DAY, 2 * DAY + 3600e3, org.priya, { title: 'Quokka mine' });
  await insert(room, 3 * DAY, 3 * DAY + 3600e3, org.priya, { title: 'Something else' });
  const { body } = await call(org.head, 'GET', '/api/bookings?search=quokka&limit=100');
  assert.deepEqual(body.data.map((b) => b.title), ['Quokka mine']);
});
