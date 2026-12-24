import dotenv from 'dotenv';

dotenv.config();

/**
 * Point Prisma at the test database, or stop. The suite wipes its database, so it
 * must never be able to reach a development or production database.
 */
export const useTestDatabase = () => {
  const testUrl = process.env.TEST_DATABASE_URL;
  if (!testUrl) {
    throw new Error('TEST_DATABASE_URL is not set. Integration tests need their own database (see README).');
  }

  const dbName = new URL(testUrl).pathname.slice(1);
  if (!dbName.endsWith('_test')) {
    throw new Error(`Refusing to run: test database "${dbName}" must have a name ending in "_test".`);
  }

  process.env.DATABASE_URL = testUrl;
  const demoUrl = new URL(testUrl);
  demoUrl.pathname = demoUrl.pathname.replace(/_test$/, '_demo_test'); // assetflow_test -> assetflow_demo_test
  process.env.DEMO_DATABASE_URL = demoUrl.href;
  delete process.env.DEMO_OPEN; // off, as on a new site. demo.test.js opens it
  process.env.NODE_ENV = 'test';
  process.env.JWT_ACCESS_SECRET ||= 'test-access-secret';
  process.env.JWT_REFRESH_SECRET ||= 'test-refresh-secret';
  process.env.JWT_ACCESS_EXPIRY ||= '15m';
  process.env.JWT_REFRESH_EXPIRY ||= '7d';
  // The suite signs up and changes far more than one person would. security.test.js lowers these.
  process.env.SIGNUPS_PER_DAY = '100000';
  process.env.WRITES_PER_MINUTE = '100000';
  return testUrl;
};
