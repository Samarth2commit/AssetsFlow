import 'dotenv/config';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';

/**
 * Prepares a live site from its settings. It runs on every deployment and never changes what is already there.
 * ADMIN_EMAIL and ADMIN_PASSWORD make the first Admin.
 * DEMO_PASSWORD, if set, fills an empty site with sample data. The sample accounts use that password.
 */
const { ADMIN_EMAIL, ADMIN_PASSWORD, DEMO_PASSWORD } = process.env;
const PUBLISHED = ['Admin1234#', 'Employee1234#']; // printed in the README

const fail = (message) => { throw new Error(message); };
const checkPassword = (name, value) => {
  if (value.length < 12) fail(`${name} must be at least 12 characters long.`);
  if (PUBLISHED.includes(value)) fail(`${name} is printed in the README. Choose another one.`);
};

const prisma = new PrismaClient();
try {
  if (DEMO_PASSWORD) {
    checkPassword('DEMO_PASSWORD', DEMO_PASSWORD);
    if (await prisma.asset.count() === 0) {
      for (const file of ['seed.js', 'seed.demo.js']) {
        execFileSync(process.execPath, [fileURLToPath(new URL(file, import.meta.url))], { stdio: 'inherit' });
      }
    } else console.log('Sample data skipped: this site already has assets.');
  }

  if (ADMIN_EMAIL && ADMIN_PASSWORD) {
    checkPassword('ADMIN_PASSWORD', ADMIN_PASSWORD);
    const email = ADMIN_EMAIL.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(email)) fail('ADMIN_EMAIL is not an email address.');
    if (await prisma.user.findUnique({ where: { email } })) console.log('Admin skipped: that account already exists.');
    else {
      await prisma.user.create({ data: { name: 'Administrator', email, password: await bcrypt.hash(ADMIN_PASSWORD, 10), role: 'ADMIN' } });
      console.log('First Admin created.');
    }
  } else console.log('Admin skipped: ADMIN_EMAIL and ADMIN_PASSWORD are not both set.');
} catch (error) {
  console.error('Live setup failed:', error.message);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
