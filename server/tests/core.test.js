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
