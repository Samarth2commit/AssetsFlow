import { randomBytes } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

// The usual sample passwords are public, so a live site must bring its own. Nobody is told the Admin's there.
const { DEMO_PASSWORD, NODE_ENV } = process.env;
if (NODE_ENV === 'production' && !DEMO_PASSWORD) {
  console.error('Refusing to add sample accounts: NODE_ENV is production and DEMO_PASSWORD is not set.');
  process.exit(1);
}

const prisma = new PrismaClient();

async function main() {
  console.log('Seeding database with Phase 1 & 2 default users and sample data...');

  const salt = await bcrypt.genSalt(10);
  const adminPassword = await bcrypt.hash(DEMO_PASSWORD ? randomBytes(24).toString('hex') : 'Admin1234#', salt);
  const employeePassword = await bcrypt.hash(DEMO_PASSWORD || 'Employee1234#', salt);

  // 1. Create Default Demo Users (covering all 4 RBAC roles)
  const usersToSeed = [
    {
      name: 'System Administrator',
      email: 'admin@assetflow.com',
      password: adminPassword,
      role: 'ADMIN',
      status: 'ACTIVE',
    },
    {
      name: 'Asset Manager',
      email: 'assetmanager@assetflow.com',
      password: employeePassword,
      role: 'ASSET_MANAGER',
      status: 'ACTIVE',
    },
    {
      name: 'IT Department Head',
      email: 'manager@assetflow.com',
      password: employeePassword,
      role: 'DEPARTMENT_HEAD',
      status: 'ACTIVE',
    },
    {
      name: 'John Doe',
      email: 'employee@assetflow.com',
      password: employeePassword,
      role: 'EMPLOYEE',
      status: 'ACTIVE',
    },
  ];

  const seededUsers = {};

  for (const u of usersToSeed) {
    const user = await prisma.user.upsert({
      where: { email: u.email },
      update: {
        role: u.role,
        name: u.name,
        password: u.password,
        status: u.status,
      },
      create: u,
    });
    console.log(`Seeded user: ${user.email} as ${user.role}`);
    seededUsers[user.email] = user;
  }

  // 2. Create Sample Departments
  const departmentsToSeed = [
    {
      name: 'Information Technology',
      code: 'IT',
      description: 'IT and Systems Support',
      status: 'ACTIVE',
    },
    {
      name: 'Human Resources',
      code: 'HR',
      description: 'People Operations and Talent Acquisition',
      status: 'ACTIVE',
    },
    {
      name: 'Finance & Accounts',
      code: 'FIN',
      description: 'Corporate financial planning and accounting',
      status: 'ACTIVE',
    },
  ];

  const seededDepartments = {};

  for (const d of departmentsToSeed) {
    const dept = await prisma.department.upsert({
      where: { code: d.code },
      update: {
        name: d.name,
        description: d.description,
        status: d.status,
      },
      create: {
        ...d,
        createdById: seededUsers['admin@assetflow.com'].uuid,
      },
    });
    console.log(`Seeded department: ${dept.name} (${dept.code})`);
    seededDepartments[dept.code] = dept;
  }

  // A person can head one department, so release this one before assigning it again
  await prisma.department.updateMany({
    where: { headId: seededUsers['manager@assetflow.com'].uuid },
    data: { headId: null },
  });

  // Set IT Department Head as Asset Manager User for demo
  await prisma.department.update({
    where: { id: seededDepartments['IT'].id },
    data: {
      headId: seededUsers['manager@assetflow.com'].uuid,
    },
  });
  
  // Promote the manager to DEPARTMENT_HEAD and assign to IT department
  await prisma.user.update({
    where: { id: seededUsers['manager@assetflow.com'].id },
    data: {
      role: 'DEPARTMENT_HEAD',
      departmentId: seededDepartments['IT'].id,
    },
  });

  // The demo employee needs a department to receive assets and make bookings
  await prisma.user.update({
    where: { email: 'employee@assetflow.com' },
    data: { departmentId: seededDepartments['IT'].id },
  });

  // 3. Create Sample Categories
  const categoriesToSeed = [
    { name: 'Laptops & Workstations', description: 'Developer laptops, desktop towers', warrantyMonths: 36, depreciationYears: 3 },
    { name: 'Monitors & Displays', description: 'Office monitors and screens', warrantyMonths: 24, depreciationYears: 5 },
    { name: 'Office Chairs & Furniture', description: 'Ergonomic chairs and desks', warrantyMonths: 60, depreciationYears: 10 },
  ];

  let chairCat;
  for (const c of categoriesToSeed) {
    const cat = await prisma.category.upsert({
      where: { name: c.name },
      update: c,
      create: c,
    });
    console.log(`Seeded category: ${cat.name}`);
    if (cat.name === 'Office Chairs & Furniture') {
      chairCat = cat;
    }
  }

  // 4. Create Sample Assets
  console.log('Seeding sample assets...');
  const laptopCat = await prisma.category.findFirst({ where: { name: 'Laptops & Workstations' } });
  const monitorCat = await prisma.category.findFirst({ where: { name: 'Monitors & Displays' } });

  const itDept = await prisma.department.findFirst({ where: { code: 'IT' } });
  const hrDept = await prisma.department.findFirst({ where: { code: 'HR' } });
  const adminUser = await prisma.user.findFirst({ where: { email: 'admin@assetflow.com' } });

  const assetsToSeed = [
    {
      assetTag: 'AF-0001',
      name: 'MacBook Pro 16" M3 Max',
      categoryId: laptopCat.id,
      departmentId: itDept.id,
      serialNumber: 'SN-MBP-M3-9992',
      qrCode: 'AF-QR-AF-0001-XYZ12',
      acquisitionDate: new Date('2026-01-10'),
      acquisitionCost: 3499.00,
      manufacturer: 'Apple Inc.',
      vendor: 'Apple Business Manager',
      condition: 'NEW',
      location: 'HQ - Floor 4',
      isBookable: false,
      warrantyExpiry: new Date('2029-01-10'),
      status: 'AVAILABLE',
      createdBy: adminUser.uuid,
    },
    {
      assetTag: 'AF-0002',
      name: 'Dell UltraSharp U2723QE',
      categoryId: monitorCat.id,
      departmentId: itDept.id,
      serialNumber: 'SN-DELL-U27-3829',
      qrCode: 'AF-QR-AF-0002-ABC45',
      acquisitionDate: new Date('2026-02-15'),
      acquisitionCost: 649.99,
      manufacturer: 'Dell Technologies',
      vendor: 'CDW Corporation',
      condition: 'GOOD',
      location: 'HQ - Floor 4',
      isBookable: true,
      warrantyExpiry: new Date('2028-02-15'),
      status: 'AVAILABLE',
      createdBy: adminUser.uuid,
    },
    {
      assetTag: 'AF-0003',
      name: 'Steelcase Gesture Ergonomic Chair',
      categoryId: chairCat.id,
      departmentId: hrDept.id,
      serialNumber: 'SN-STEEL-CHAIR-11',
      qrCode: 'AF-QR-AF-0003-DEF78',
      acquisitionDate: new Date('2026-03-01'),
      acquisitionCost: 1299.00,
      manufacturer: 'Steelcase',
      vendor: 'Steelcase Direct',
      condition: 'NEW',
      location: 'HQ - Floor 2',
      isBookable: false,
      warrantyExpiry: new Date('2036-03-01'),
      status: 'AVAILABLE',
      createdBy: adminUser.uuid,
    },
  ];

  for (const a of assetsToSeed) {
    const asset = await prisma.asset.upsert({
      where: { assetTag: a.assetTag },
      update: a,
      create: a,
    });
    console.log(`Seeded asset: ${asset.name} (${asset.assetTag})`);
  }

  // Continue after the highest tag in use, so the next registered asset never repeats one
  await prisma.$executeRaw`
    SELECT setval('asset_tag_seq', greatest(3, (SELECT max(substring("assetTag" FROM '^AF-([0-9]+)$')::int) FROM assets), (SELECT last_value FROM asset_tag_seq)))`;

  console.log('Database seeding completed successfully.');
}

main()
  .catch((e) => {
    console.error('Error during seeding:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
