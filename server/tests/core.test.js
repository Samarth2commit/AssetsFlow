import test from 'node:test';
import assert from 'node:assert/strict';
import { ApiError } from '../src/utils/apiError.js';
import { ApiResponse } from '../src/utils/apiResponse.js';
import { asyncHandler } from '../src/utils/asyncHandler.js';
import { assetHealth } from '../src/services/assetHealth.js';
import { signupSchema, loginSchema } from '../src/validators/auth.validator.js';

test('ApiResponse sets success=true for 2xx status codes and false for 4xx/5xx', () => {
  const ok = new ApiResponse(200, { id: 1 }, 'Fetched');
  assert.equal(ok.success, true);
  assert.equal(ok.statusCode, 200);
  assert.equal(ok.message, 'Fetched');
  assert.deepEqual(ok.data, { id: 1 });

  const fail = new ApiResponse(400, null, 'Bad Request');
  assert.equal(fail.success, false);
});

test('ApiError captures statusCode, message, and errors array', () => {
  const err = new ApiError(422, 'Validation failed', [{ field: 'email' }]);
  assert.ok(err instanceof Error);
  assert.equal(err.statusCode, 422);
  assert.equal(err.success, false);
  assert.equal(err.data, null);
  assert.deepEqual(err.errors, [{ field: 'email' }]);
});

test('asyncHandler forwards rejected promises to next()', async () => {
  const boom = new Error('Unexpected failure');
  const wrapped = asyncHandler(async () => {
    throw boom;
  });

  let captured = null;
  await wrapped({}, {}, (err) => {
    captured = err;
  });

  assert.equal(captured, boom);
});

test('signupSchema normalizes email and enforces strong password rules', () => {
  const valid = signupSchema.safeParse({
    name: '  Jane Doe  ',
    email: '  Jane.Doe@AssetFlow.COM ',
    password: 'Password123',
  });
  assert.equal(valid.success, true);
  assert.equal(valid.data.name, 'Jane Doe');
  assert.equal(valid.data.email, 'jane.doe@assetflow.com');

  const weakPassword = signupSchema.safeParse({
    name: 'Jane Doe',
    email: 'jane@assetflow.com',
    password: 'weak',
  });
  assert.equal(weakPassword.success, false);
});

test('loginSchema validates email format and non-empty password', () => {
  const valid = loginSchema.safeParse({
    email: 'ADMIN@assetflow.com',
    password: 'secret',
  });
  assert.equal(valid.success, true);
  assert.equal(valid.data.email, 'admin@assetflow.com');

  const invalid = loginSchema.safeParse({
    email: 'not-an-email',
    password: '',
  });
  assert.equal(invalid.success, false);
});

test('demo data: same day gives the same rows, and the rows agree with each other', async () => {
  const { buildDemo, CATEGORIES, DEPARTMENTS, demoId } = await import('../src/prisma/demoData.js');
  const ids = (rows, key) => Object.fromEntries(rows.map((r) => [r[key], demoId(r[key])]));
  const build = (now) => buildDemo({ now: new Date(now), departments: ids(DEPARTMENTS, 'code'), categories: ids(CATEGORIES, 'name'), actors: { admin: 'a', manager: 'm' } });
  const demo = build('2026-08-10T10:00:00Z');
  assert.deepEqual(demo, build('2026-08-10T10:00:00Z'));
  assert.deepEqual([demo.assets.length, demo.people.length, DEPARTMENTS.length], [150, 40, 6]);

  for (const now of ['2026-08-10T10:00:00Z', '2027-03-01T04:00:00Z', '2028-02-29T23:00:00Z']) {
    const { assets, allocations, bookings, ...rest } = build(now);
    const open = new Map(allocations.filter((l) => !l.returnedDate).map((l) => [l.assetId, l]));
    for (const a of assets) assert.equal(a.status === 'ALLOCATED', open.has(a.id), a.name);
    for (const a of assets) if (open.has(a.id)) assert.equal(a.allocatedToId, open.get(a.id).employeeId);
    assert.ok(allocations.every((l) => l.allocatedDate <= new Date(now) && (!l.returnedDate || l.returnedDate >= l.allocatedDate)));
    const byResource = [...new Set(bookings.map((b) => b.resourceId))].map((id) => bookings.filter((b) => b.resourceId === id));
    for (const list of byResource) {
      list.sort((a, b) => a.startDateTime - b.startDateTime);
      assert.ok(list.every((b, i) => !i || b.startDateTime >= list[i - 1].endDateTime), 'bookings never overlap');
    }
    for (const rows of [assets, allocations, bookings, ...Object.values(rest)]) {
      const keys = rows.map((r) => r.id ?? r.uuid ?? r.allocationId); // offboarding items have no id of their own
      assert.equal(new Set(keys).size, keys.length);
    }
    assert.equal(new Set(rest.services.map((r) => `${r.scheduleId} ${r.assetId} ${+r.dueDate}`)).size, rest.services.length, 'one ticket per service, asset and date');
    assert.ok(rest.services.length > 0 && rest.offboardingItems.length > 0);
  }
});

const NOW = new Date('2026-12-24T12:00:00Z');
const ago = (days) => new Date(NOW - days * 86_400_000);
const healthy = { status: 'AVAILABLE', condition: 'GOOD', acquisitionDate: ago(365), lifeYears: 4, warrantyExpiry: ago(-300), repairs: [] };
const health = (changes) => assetHealth({ ...healthy, ...changes }, NOW);

test('health: a sound asset scores 100 and needs no reasons', () => {
  assert.deepEqual(health({}), { score: 100, suggestion: 'Healthy', reasons: [], missing: [] });
});

test('health: age costs nothing until half its life, 30 points at the end and 40 at most', () => {
  const points = (years) => 100 - health({ acquisitionDate: ago(years * 365.25) }).score;
  assert.deepEqual([1, 2, 3, 4, 20].map(points), [0, 0, 15, 30, 40]);
  assert.match(health({ acquisitionDate: ago(5 * 365.25) }).reasons[0].reason, /Past its expected life of 4 years/);
});

test('health: condition, repairs, critical repairs and warranty each take off fixed points, with limits', () => {
  assert.deepEqual(['NEW', 'GOOD', 'FAIR', 'POOR', 'DAMAGED'].map((condition) => health({ condition }).score), [100, 100, 90, 75, 65]);
  const repairs = (n, priority, days = 10) => Array.from({ length: n }, () => ({ priority, createdAt: ago(days) }));
  assert.equal(health({ repairs: repairs(2, 'LOW') }).score, 88);
  assert.equal(health({ repairs: repairs(9, 'LOW') }).score, 76, 'at most 24 for repairs');
  assert.equal(health({ repairs: repairs(1, 'CRITICAL') }).score, 84);
  assert.equal(health({ repairs: repairs(1, 'CRITICAL', 250) }).score, 94, 'only recent critical repairs count extra');
  assert.equal(health({ repairs: repairs(9, 'CRITICAL') }).score, 56, 'at most 20 for critical repairs');
  assert.equal(health({ warrantyExpiry: ago(1) }).score, 95);
});

test('health: each suggestion starts at its own score, and every point has a reason', () => {
  const critical = (n) => Array.from({ length: n }, () => ({ priority: 'CRITICAL', createdAt: ago(5) }));
  assert.equal(health({ condition: 'POOR' }).suggestion, 'Healthy'); // 75
  assert.equal(health({ condition: 'POOR', warrantyExpiry: ago(1) }).suggestion, 'Watch'); // 70
  assert.equal(health({ condition: 'DAMAGED', repairs: critical(1) }).suggestion, 'Plan replacement'); // 49
  const worst = health({ condition: 'DAMAGED', repairs: critical(6), acquisitionDate: ago(9000), warrantyExpiry: ago(900) });
  assert.equal(worst.score, 0);
  assert.equal(worst.suggestion, 'Replace');
  const mixed = health({ condition: 'FAIR', repairs: critical(1), warrantyExpiry: ago(1) });
  assert.equal(mixed.score, 100 - mixed.reasons.reduce((sum, r) => sum + r.points, 0));
});

test('health: missing facts are listed and cost nothing, and an asset out of service has no score', () => {
  assert.deepEqual(health({ acquisitionDate: null, warrantyExpiry: null }), { score: 100, suggestion: 'Healthy', reasons: [], missing: ['Purchase date', 'Warranty end date'] });
  assert.deepEqual(health({ lifeYears: null }).missing, ['Expected life of its category']);
  for (const status of ['LOST', 'RETIRED', 'DISPOSED']) assert.equal(health({ status }), null);
});
