import test from 'node:test';
import assert from 'node:assert/strict';
import { ApiError } from '../src/utils/apiError.js';
import { ApiResponse } from '../src/utils/apiResponse.js';
import { asyncHandler } from '../src/utils/asyncHandler.js';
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
      const keys = rows.map((r) => r.id ?? r.uuid);
      assert.equal(new Set(keys).size, keys.length);
    }
  }
});
