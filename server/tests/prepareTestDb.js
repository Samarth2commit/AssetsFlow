// Rebuilds the test database once, before the integration files run in parallel.
// useTestDatabase() refuses any database whose name does not end in "_test".
import { execSync } from 'node:child_process';
import { PrismaClient } from '@prisma/client';
import { useTestDatabase } from './testDb.js';

const url = useTestDatabase();
const demoUrl = process.env.DEMO_DATABASE_URL;
const demoName = new URL(demoUrl).pathname.slice(1);

const main = new PrismaClient({ datasourceUrl: url });
const [{ found }] = await main.$queryRaw`SELECT count(*)::int AS found FROM pg_database WHERE datname = ${demoName}`;
if (!found) await main.$executeRawUnsafe(`CREATE DATABASE "${demoName}"`);
await main.$disconnect();

for (const address of [url, demoUrl]) {
  const prisma = new PrismaClient({ datasourceUrl: address });
  await prisma.$executeRawUnsafe('DROP SCHEMA IF EXISTS public CASCADE');
  await prisma.$executeRawUnsafe('CREATE SCHEMA public');
  await prisma.$disconnect();
  execSync('npx prisma migrate deploy', { stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, DATABASE_URL: address } });
}
