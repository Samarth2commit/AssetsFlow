import test from 'node:test';
import assert from 'node:assert/strict';
import { prisma, call, makeOrg, makeAsset, allocate, assetNow } from './helpers.js';

/** Each audit gets its own department, so its scope is exactly the assets made here. */
const startAudit = async (assetCount) => {
  const org = await makeOrg();
  const assets = [];
  for (let i = 0; i < assetCount; i += 1) assets.push(await makeAsset(org));
  const cycle = (await call(org.manager, 'POST', '/api/audit-cycles', {
    name: 'Q4 audit', departmentId: org.dept.id, startDate: '2026-12-01', endDate: '2026-12-31',
  })).body.data;
  await call(org.manager, 'POST', `/api/audit-cycles/${cycle.id}/assign`, { auditorIds: [org.raj.uuid] });
  const items = await prisma.auditItem.findMany({ where: { auditCycleId: cycle.id } });
  const itemFor = (asset) => items.find((i) => i.assetId === asset.id);
  const mark = (user, asset, status) => call(user, 'PATCH', `/api/audit-cycles/items/${itemFor(asset).id}`, { status });
  return { org, assets, cycle, mark };
};

test('bug 1: closing locks the audit, marks missing assets lost, and keeps the report', async () => {
  const { org, assets: [missing, damaged, fine], cycle, mark } = await startAudit(3);
  await allocate(org, missing, org.priya);
  await mark(org.raj, missing, 'MISSING');
  await mark(org.raj, damaged, 'DAMAGED');
  await mark(org.raj, fine, 'VERIFIED');

  const closed = await call(org.manager, 'POST', `/api/audit-cycles/${cycle.id}/close`);
  assert.equal(closed.status, 200, closed.body.message);

  assert.equal((await assetNow(missing)).status, 'LOST');
  assert.equal((await assetNow(missing)).allocatedToId, null);
  assert.equal((await prisma.allocation.findFirst({ where: { assetId: missing.id } })).status, 'LOST');
  const history = await prisma.assetStatusHistory.findFirst({ where: { assetId: missing.id, toStatus: 'LOST' } });
  assert.equal(history.fromStatus, 'ALLOCATED');
  assert.equal(history.changedBy, org.manager.uuid);
  assert.equal(await prisma.maintenanceRequest.count({ where: { assetId: damaged.id } }), 1);

  assert.equal((await mark(org.raj, fine, 'MISSING')).status, 400, 'closed audits are locked');
  assert.equal((await call(org.manager, 'POST', `/api/audit-cycles/${cycle.id}/close`)).status, 400);
  const report = await call(org.manager, 'GET', `/api/audit-cycles/${cycle.id}/report`);
  assert.equal(report.body.data.summary.missingCount, 1);
  assert.equal(report.body.data.summary.damagedCount, 1);
});

test('bug 10: only assigned auditors record results', async () => {
  const { org, assets: [asset], mark } = await startAudit(1);
  assert.equal((await mark(org.priya, asset, 'MISSING')).status, 403);
  assert.equal((await mark(org.head, asset, 'MISSING')).status, 403);
  assert.equal((await mark(org.raj, asset, 'VERIFIED')).status, 200);
});

test('bug 10: the report follows the same access rules as the audit', async () => {
  const { org, cycle } = await startAudit(1);
  const read = async (u) => (await call(u, 'GET', `/api/audit-cycles/${cycle.id}/report`)).status;
  assert.equal(await read(org.priya), 403);
  assert.equal(await read(org.raj), 200);
  assert.equal(await read(org.head), 200);
  assert.equal(await read(org.manager), 200);
});

test('bug 20: invalid audit input returns 400 with field errors', async () => {
  const { manager } = await makeOrg();
  const res = await call(manager, 'POST', '/api/audit-cycles', { name: 'x', startDate: '2026-12-31', endDate: '2026-12-01' });
  assert.equal(res.status, 400);
  assert.ok(res.body.errors.some((e) => e.path.includes('name')));
  const badDate = await call(manager, 'POST', '/api/audit-cycles', { name: 'Dates', startDate: 'nope', endDate: 'nope' });
  assert.equal(badDate.status, 400);
});
