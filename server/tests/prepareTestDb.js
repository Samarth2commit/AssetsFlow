// Rebuilds the test database once, before the integration files run in parallel.
// useTestDatabase() refuses any database whose name does not end in "_test".
import { execSync } from 'node:child_process';
import { PrismaClient } from '@prisma/client';
import { useTestDatabase } from './testDb.js';

const url = useTestDatabase();
const prisma = new PrismaClient({ datasourceUrl: url });
await prisma.$executeRawUnsafe('DROP SCHEMA IF EXISTS public CASCADE');
await prisma.$executeRawUnsafe('CREATE SCHEMA public');
await prisma.$disconnect();

execSync('npx prisma migrate deploy', { stdio: ['ignore', 'ignore', 'inherit'], env: process.env });
