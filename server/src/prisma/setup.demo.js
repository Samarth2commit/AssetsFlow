import 'dotenv/config';
import { execSync } from 'node:child_process';
import { demoDatabaseProblem } from '../config/demo.js';

/** Brings the demo's own database up to date on each deployment. A problem here never stops the main site. */
if (process.env.DEMO_DATABASE_URL) {
  const problem = demoDatabaseProblem();
  try {
    if (problem) throw new Error(problem);
    execSync('npx prisma migrate deploy', { stdio: 'inherit', env: { ...process.env, DATABASE_URL: process.env.DEMO_DATABASE_URL } });
  } catch (error) {
    console.error('The demo database was not updated, so the demo will not open:', error.message);
  }
} else console.log('Demo skipped: DEMO_DATABASE_URL is not set.');
