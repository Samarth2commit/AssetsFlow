import test from 'node:test';
import assert from 'node:assert/strict';
import { DAY, call, makeAsset, makeOrg, prisma } from './helpers.js';

const { createDueTickets, dueDateAt, nextAfter } = await import('../../src/services/schedule.service.js');

const day = (offset) => new Date(Date.now() + offset * DAY).toISOString().slice(0, 10);
const service = (data) => ({ title: 'Clean the fans', intervalCount: 3, intervalUnit: 'MONTH', nextDueDate: day(5), priority: 'HIGH', ...data });
const add = async (org, data) => {
  const res = await call(org.manager, 'POST', '/api/schedules', service(data));
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.data;
};
const tickets = (scheduleId) => prisma.maintenanceRequest.findMany({ where: { scheduleId }, orderBy: { createdAt: 'asc' } });
const makeDue = (id, date = day(0)) => prisma.maintenanceSchedule.update({ where: { id }, data: { nextDueDate: new Date(date), startDate: new Date(date) } });

test('service: due dates are counted from the start and keep to the end of short months', () => {
  const start = new Date('2026-01-31');
  const at = (n, unit = 'MONTH', count = 1) => dueDateAt(start, count, unit, n).toISOString().slice(0, 10);
  assert.deepEqual([at(1), at(2), at(3)], ['2026-02-28', '2026-03-31', '2026-04-30']);
  assert.deepEqual([at(1, 'WEEK', 2), at(1, 'YEAR')], ['2026-02-14', '2027-01-31']);
  assert.equal(dueDateAt(new Date('2028-02-29'), 1, 'YEAR', 1).toISOString().slice(0, 10), '2029-02-28');
  const next = nextAfter({ startDate: start, intervalCount: 1, intervalUnit: 'MONTH' }, new Date('2026-04-30'));
  assert.equal(next.toISOString().slice(0, 10), '2026-05-31', 'always after today');
});

test('service: only Admins and Asset Managers see or change schedules, for one asset or one category', async () => {
  const org = await makeOrg();
  const asset = await makeAsset(org);
  for (const user of [org.head, org.priya]) {
    assert.equal((await call(user, 'GET', '/api/schedules')).status, 403);
    assert.equal((await call(user, 'POST', '/api/schedules', service({ assetId: asset.id }))).status, 403);
  }
  assert.equal((await call(org.manager, 'POST', '/api/schedules', service({}))).status, 400);
  assert.equal((await call(org.manager, 'POST', '/api/schedules', service({ assetId: asset.id, categoryId: org.category.id }))).status, 400);
  assert.equal((await call(org.manager, 'POST', '/api/schedules', service({ assetId: asset.id, intervalCount: 0 }))).status, 400);
  await assert.rejects(prisma.maintenanceSchedule.create({ data: { title: 'x', intervalCount: 1, intervalUnit: 'DAY', startDate: new Date(), nextDueDate: new Date(), createdById: org.admin.uuid } }), 'the database refuses it too');
});

test('service: one ticket per asset in service, never a duplicate, even when jobs run together or again', async () => {
  const org = await makeOrg();
  const [a, b] = [await makeAsset(org), await makeAsset(org)];
  await makeAsset(org, { status: 'RETIRED' });
  const { id, assetCount } = await add(org, { categoryId: org.category.id, instructions: 'Use compressed air' });
  assert.equal(assetCount, 2);
  await createDueTickets();
  assert.equal((await tickets(id)).length, 0, 'not due yet');

  await makeDue(id);
  await Promise.all([createDueTickets(), createDueTickets(), createDueTickets()]);
  await createDueTickets(); // as after a restart
  const made = await tickets(id);
  assert.deepEqual(made.map((t) => t.assetId).sort(), [a.id, b.id].sort());
  assert.ok(made.every((t) => t.status === 'PENDING' && t.priority === 'HIGH' && t.description.includes('compressed air')));
  assert.equal(await prisma.notification.count({ where: { userId: org.manager.uuid, relatedEntityId: id } }), 1, 'one message, not one per asset');

  // Even if the date were put back, the database refuses a second ticket for it
  await prisma.maintenanceRequest.updateMany({ where: { scheduleId: id }, data: { status: 'RESOLVED' } });
  await makeDue(id);
  await createDueTickets();
  assert.equal((await tickets(id)).length, 2);
});

test('service: missed dates make one ticket, and the next date is in the future', async () => {
  const org = await makeOrg();
  const asset = await makeAsset(org);
  const { id, nextDueDate } = await add(org, { assetId: asset.id, intervalCount: 1, intervalUnit: 'WEEK', nextDueDate: day(-30) });
  assert.equal((await tickets(id)).length, 1, 'due already, so it does not wait for the daily job');
  assert.equal(nextDueDate.slice(0, 10), day(5), 'five weeks after the start');

  await makeDue(id);
  await createDueTickets();
  assert.equal((await tickets(id)).length, 1, 'the last ticket is still open');
  await prisma.maintenanceRequest.updateMany({ where: { scheduleId: id }, data: { status: 'RESOLVED' } });
  await makeDue(id);
  await createDueTickets();
  assert.equal((await tickets(id)).length, 2);
});

test('service: a paused schedule waits, and deleting one keeps its tickets apart from repairs', async () => {
  const org = await makeOrg();
  const asset = await makeAsset(org);
  const { id } = await add(org, { assetId: asset.id });
  const paused = await call(org.manager, 'PUT', `/api/schedules/${id}`, service({ assetId: asset.id, nextDueDate: day(-1), isActive: false }));
  assert.equal(paused.status, 200);
  await createDueTickets();
  assert.equal((await tickets(id)).length, 0);
  await call(org.manager, 'PUT', `/api/schedules/${id}`, service({ assetId: asset.id, nextDueDate: day(-1) }));
  const [ticket] = await tickets(id);
  assert.equal((await call(org.manager, 'DELETE', `/api/schedules/${id}`)).status, 200);
  const kept = await prisma.maintenanceRequest.findUnique({ where: { id: ticket.id } });
  assert.ok(kept.dueDate);
  const { health } = (await call(org.manager, 'GET', `/api/assets/${asset.id}`)).body.data;
  assert.equal(health.score, 100, 'a planned service is not a breakdown');
});

test('service: shown on the asset, the manager home page and in reports', async () => {
  const org = await makeOrg();
  const asset = await makeAsset(org);
  const { id } = await add(org, { assetId: asset.id });
  const get = async (user, path) => (await call(user, 'GET', path)).body.data;
  assert.equal((await get(org.priya, `/api/assets/${asset.id}`)).services[0].id, id);
  const home = await get(org.manager, '/api/home');
  assert.ok(home.service.every((s) => s.daysUntilDue <= 14));
  assert.equal((await get(org.head, '/api/home')).service, undefined);
  const { sections } = await get(org.head, '/api/reports');
  assert.deepEqual(sections.service.rows.map((r) => [r.assetTag, r.due]), [[asset.assetTag, day(5)]]);
});

test('health: shown with reasons and costs to managers, and never to employees', async () => {
  const org = await makeOrg();
  const asset = await makeAsset(org, { condition: 'POOR' });
  const repair = async (cost) => {
    const { id } = (await call(org.priya, 'POST', '/api/maintenance', { assetId: asset.id, priority: 'CRITICAL', description: 'It will not start' })).body.data;
    const step = (status, extra) => call(org.manager, 'PATCH', `/api/maintenance/${id}`, { status, ...extra });
    await step('APPROVED'); await step('TECHNICIAN_ASSIGNED', { technicianId: org.raj.uuid }); await step('IN_PROGRESS');
    assert.equal((await step('RESOLVED', { resolutionNotes: 'Fixed it', repairCost: -1 })).status, 400);
    const done = await step('RESOLVED', { resolutionNotes: 'Fixed it', repairCost: cost });
    assert.equal(done.status, 200, done.body.message);
  };
  await repair('120.50'); await repair('');
  const seen = (await call(org.head, 'GET', `/api/assets/${asset.id}`)).body.data;
  assert.deepEqual([seen.health.score, seen.health.suggestion], [100 - 25 - 12 - 20, 'Plan replacement']);
  assert.deepEqual(seen.health.missing, ['Purchase date', 'Warranty end date']);
  assert.deepEqual(seen.repairCosts, { total: 120.5, costed: 1, unknown: 1 });
  const employee = (await call(org.priya, 'GET', `/api/assets/${asset.id}`)).body.data;
  assert.equal(employee.health, undefined);
  assert.equal(employee.repairCosts, undefined);
  const { sections } = (await call(org.head, 'GET', '/api/reports')).body.data;
  assert.deepEqual(sections.health.rows.map((r) => [r.id, r.score]), [[asset.id, 43]]);
  assert.equal(sections['repairs-by-asset'].rows[0].cost, 120.5);
});

test('scan: finds an asset by its printed code or typed tag, within the usual limits', async () => {
  const org = await makeOrg();
  const { id, assetTag, qrCode } = (await call(org.manager, 'POST', '/api/assets', { name: 'Scanned laptop', categoryId: org.category.id, departmentId: org.otherDept.id, acquisitionCost: 10 })).body.data;
  const find = (user, code) => call(user, 'GET', `/api/assets/lookup?code=${encodeURIComponent(code)}`);
  const number = String(Number(assetTag.slice(3)));
  for (const code of [qrCode, qrCode.toLowerCase(), assetTag, ` ${assetTag.toLowerCase()} `, number, `af${number}`, `AF ${number}`]) {
    assert.equal((await find(org.priya, code)).body.data?.id, id, code);
  }
  assert.equal((await find(org.head, qrCode)).status, 403, 'another department');
  for (const code of ['AF-999999', 'https://example.com', '%', '_']) assert.equal((await find(org.manager, code)).status, 404, code);
  assert.equal((await find(org.manager, ' ')).status, 400);
  assert.equal((await find(null, qrCode)).status, 401);
});

const startAudit = async (org) => {
  const body = { name: 'Scan audit', departmentId: org.dept.id, startDate: day(0), endDate: day(5) };
  const { id } = (await call(org.manager, 'POST', '/api/audit-cycles', body)).body.data;
  return id;
};

test('audit scan: verifies once, warns about assets outside the audit and counts progress', async () => {
  const org = await makeOrg();
  const [a, b] = [await makeAsset(org), await makeAsset(org)];
  const outside = await makeAsset(org, { departmentId: org.otherDept.id });
  const cycle = await startAudit(org);
  const scan = (code, user = org.raj) => call(user, 'POST', `/api/audit-cycles/${cycle}/scan`, { code });
  assert.equal((await scan(a.qrCode, org.admin)).status, 400, 'not started yet');
  await call(org.manager, 'POST', `/api/audit-cycles/${cycle}/assign`, { auditorIds: [org.raj.uuid] });

  const first = (await scan(a.qrCode)).body.data;
  assert.deepEqual([first.result, first.progress], ['VERIFIED', { total: 2, checked: 1 }]);
  assert.equal((await scan(a.assetTag)).body.data.result, 'ALREADY');
  const other = (await scan(outside.qrCode)).body.data;
  assert.deepEqual([other.result, other.asset.assetTag, other.item, other.progress.total], ['OUTSIDE', outside.assetTag, null, 2]);
  assert.equal((await scan('nothing')).body.data.result, 'UNKNOWN');

  // A damaged result is kept; something marked missing has now been found
  const item = await prisma.auditItem.findFirst({ where: { auditCycleId: cycle, assetId: b.id } });
  await call(org.raj, 'PATCH', `/api/audit-cycles/items/${item.id}`, { status: 'MISSING' });
  assert.equal((await scan(b.qrCode)).body.data.item.status, 'VERIFIED');
  await call(org.raj, 'PATCH', `/api/audit-cycles/items/${item.id}`, { status: 'DAMAGED', remarks: 'Cracked' });
  assert.deepEqual((await scan(b.qrCode)).body.data.item.status, 'DAMAGED');

  for (const user of [org.priya, org.head, org.manager]) assert.equal((await scan(a.qrCode, user)).status, 403);
  await call(org.manager, 'POST', `/api/audit-cycles/${cycle}/close`);
  assert.equal((await scan(a.qrCode)).status, 400, 'closed');
});

test('audit scan: the asset page offers the audit only to people who can record it', async () => {
  const org = await makeOrg();
  const asset = await makeAsset(org);
  const cycle = await startAudit(org);
  await call(org.manager, 'POST', `/api/audit-cycles/${cycle}/assign`, { auditorIds: [org.raj.uuid] });
  const audits = async (user) => (await call(user, 'GET', `/api/assets/${asset.id}`)).body.data.audits.map((x) => x.id);
  assert.deepEqual(await audits(org.raj), [cycle]);
  assert.deepEqual(await audits(org.admin), [cycle]);
  assert.deepEqual(await audits(org.priya), []);
  assert.deepEqual(await audits(org.manager), []);
});
