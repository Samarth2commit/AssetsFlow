import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';
import { pathToFileURL } from 'node:url';
import { buildDemo, CATEGORIES, DEPARTMENTS } from './demoData.js';

/**
 * Adds a year of demo data on top of `npm run db:seed`. Run it by hand; nothing calls it.
 * Running it again replaces the demo assets, rooms and audits, with everything recorded against
 * them, using fresh dates. Your own assets, people and rooms are left alone.
 */
export const seedDemo = async (prisma, now = new Date()) => {
  const password = await bcrypt.hash(process.env.DEMO_PASSWORD || 'Employee1234#', 10);
  return prisma.$transaction((tx) => fillDemo(tx, { now, password }), { timeout: 120_000, maxWait: 10_000 });
};

/** The same, inside a transaction that is already open. */
export const fillDemo = async (tx, { now, password }) => {
  const admin = await tx.user.findUnique({ where: { email: 'admin@assetflow.com' } });
  const manager = await tx.user.findUnique({ where: { email: 'assetmanager@assetflow.com' } });
  if (!admin || !manager) throw new Error('Run "npm run db:seed" first. The demo data builds on its accounts.');

  const departments = {};
  for (const { code, name, description } of DEPARTMENTS) {
    departments[code] = (await tx.department.upsert({ where: { code }, update: {}, create: { code, name, description, createdById: admin.uuid } })).id;
  }
  const categories = {};
  for (const { name, description, warrantyMonths, depreciationYears } of CATEGORIES) {
    categories[name] = (await tx.category.upsert({ where: { name }, update: {}, create: { name, description, warrantyMonths, depreciationYears } })).id;
  }
  const accounts = new Map((await tx.user.findMany({ where: { email: { endsWith: '@example.com' } }, select: { email: true, uuid: true } })).map((u) => [u.email, u.uuid]));
  const demo = buildDemo({ now, departments, categories, accounts, actors: { admin: admin.uuid, manager: manager.uuid } });
  const without = (rows, ...keys) => rows.map((row) => Object.fromEntries(Object.entries(row).filter(([k]) => !keys.includes(k))));

  for (const { uuid, name, email, departmentId, isHead } of demo.people) {
    await tx.user.upsert({ where: { email }, update: {}, create: { uuid, name, email, password, departmentId, role: isHead ? 'DEPARTMENT_HEAD' : 'EMPLOYEE' } });
    if (isHead) await tx.department.updateMany({ where: { id: departmentId, headId: null }, data: { headId: uuid } });
  }

  // Clear what an earlier run made. Ids are fixed, so nothing else can match.
  const assetId = { in: demo.assets.map((a) => a.id) };
  const cycles = { in: demo.audits.map((a) => a.id) };
  const tags = new Map((await tx.asset.findMany({ where: { id: assetId }, select: { id: true, assetTag: true, qrCode: true } })).map((a) => [a.id, a]));
  await tx.maintenanceSchedule.deleteMany({ where: { id: { in: demo.schedules.map((s) => s.id) } } });
  await tx.kit.deleteMany({ where: { id: { in: demo.kits.map((k) => k.id) } } });
  await tx.offboarding.deleteMany({ where: { id: { in: demo.offboardings.map((o) => o.id) } } });
  await tx.auditCycle.deleteMany({ where: { id: cycles } });
  await tx.resource.deleteMany({ where: { OR: [{ id: { in: demo.resources.map((r) => r.id) } }, { assetId }] } }); // and their bookings
  for (const table of ['allocationEvent', 'transferRequest', 'returnRequest', 'allocation', 'assetStatusHistory', 'assetDocument']) await tx[table].deleteMany({ where: { assetId } });
  await tx.asset.deleteMany({ where: { id: assetId } }); // and their repairs

  // Printed QR labels keep working: a tag is only taken from the counter once.
  const missing = demo.assets.filter((a) => !tags.has(a.id)).length;
  const numbers = await tx.$queryRaw`SELECT nextval('asset_tag_seq')::int AS n FROM generate_series(1, ${missing}::int)`;
  const assets = without(demo.assets, 'code').map((a) => {
    const kept = tags.get(a.id);
    const assetTag = kept?.assetTag ?? `AF-${String(numbers.pop().n).padStart(4, '0')}`;
    return { ...a, assetTag, qrCode: kept?.qrCode ?? `AF-QR-${assetTag}-${a.id.slice(0, 5).toUpperCase()}` };
  });

  await tx.asset.createMany({ data: assets });
  await tx.assetStatusHistory.createMany({ data: demo.statusHistory });
  await tx.allocation.createMany({ data: demo.allocations });
  await tx.transferRequest.createMany({ data: demo.transfers });
  await tx.returnRequest.createMany({ data: demo.returns });
  await tx.allocationEvent.createMany({ data: demo.allocationEvents });
  await tx.maintenanceRequest.createMany({ data: demo.repairs });
  await tx.resource.createMany({ data: demo.resources });
  await tx.booking.createMany({ data: demo.bookings });
  await tx.auditCycle.createMany({ data: demo.audits });
  await tx.auditAssignment.createMany({ data: demo.auditors });
  await tx.auditItem.createMany({ data: demo.auditItems });
  await tx.maintenanceSchedule.createMany({ data: demo.schedules });
  await tx.maintenanceRequest.createMany({ data: demo.services });
  // Skip a kit whose name you already use, and a person you are already offboarding
  await tx.kit.createMany({ data: demo.kits, skipDuplicates: true });
  const kits = new Set((await tx.kit.findMany({ select: { id: true } })).map((k) => k.id));
  await tx.kitItem.createMany({ data: demo.kitItems.filter((i) => kits.has(i.kitId)) });
  if ((await tx.offboarding.createMany({ data: demo.offboardings, skipDuplicates: true })).count) {
    await tx.offboardingItem.createMany({ data: demo.offboardingItems });
  }
  return Object.fromEntries(Object.entries(demo).map(([k, rows]) => [k, rows.length]));
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.env.NODE_ENV === 'production' && !process.env.DEMO_PASSWORD) {
    console.error('Refusing to add demo data: NODE_ENV is production and DEMO_PASSWORD is not set.');
    process.exit(1);
  }
  // A plain client: the app's own one writes an activity log entry for every change.
  const prisma = new PrismaClient();
  try {
    console.log('Demo data added:', await seedDemo(prisma));
    console.log(`Every demo person signs in with ${process.env.DEMO_PASSWORD ? 'DEMO_PASSWORD' : 'Employee1234#'}, for example ananya.iyer@example.com.`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}
