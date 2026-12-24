-- Preventive maintenance
CREATE TYPE "IntervalUnit" AS ENUM ('DAY', 'WEEK', 'MONTH', 'YEAR');

CREATE TABLE "maintenance_schedules" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "instructions" TEXT,
    "assetId" TEXT,
    "categoryId" TEXT,
    "intervalCount" INTEGER NOT NULL,
    "intervalUnit" "IntervalUnit" NOT NULL,
    "startDate" DATE NOT NULL,
    "nextDueDate" DATE NOT NULL,
    "priority" "MaintenancePriority" NOT NULL DEFAULT 'MEDIUM',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "maintenance_schedules_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "maintenance_schedules_one_target" CHECK (("assetId" IS NULL) <> ("categoryId" IS NULL)),
    CONSTRAINT "maintenance_schedules_interval" CHECK ("intervalCount" > 0)
);
CREATE INDEX "maintenance_schedules_isActive_nextDueDate_idx" ON "maintenance_schedules"("isActive", "nextDueDate");
ALTER TABLE "maintenance_schedules" ADD CONSTRAINT "maintenance_schedules_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "assets"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "maintenance_schedules" ADD CONSTRAINT "maintenance_schedules_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "categories"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "maintenance_schedules" ADD CONSTRAINT "maintenance_schedules_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("uuid") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "maintenance_requests"
    ADD COLUMN "repairCost" DECIMAL(12,2),
    ADD COLUMN "scheduleId" TEXT,
    ADD COLUMN "dueDate" DATE;
ALTER TABLE "maintenance_requests" ADD CONSTRAINT "maintenance_requests_scheduleId_fkey" FOREIGN KEY ("scheduleId") REFERENCES "maintenance_schedules"("id") ON DELETE SET NULL ON UPDATE CASCADE;
-- One ticket for each service, asset and date, however often the job runs
CREATE UNIQUE INDEX "maintenance_requests_scheduleId_assetId_dueDate_key" ON "maintenance_requests"("scheduleId", "assetId", "dueDate");

-- Kits
CREATE TABLE "kits" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "kits_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "kits_name_key" ON "kits"("name");

CREATE TABLE "kit_items" (
    "id" TEXT NOT NULL,
    "kitId" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    CONSTRAINT "kit_items_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "kit_items_quantity" CHECK ("quantity" > 0)
);
CREATE UNIQUE INDEX "kit_items_kitId_categoryId_key" ON "kit_items"("kitId", "categoryId");
ALTER TABLE "kit_items" ADD CONSTRAINT "kit_items_kitId_fkey" FOREIGN KEY ("kitId") REFERENCES "kits"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "kit_items" ADD CONSTRAINT "kit_items_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Offboarding
CREATE TABLE "offboardings" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "startedById" TEXT NOT NULL,
    "lastDay" DATE,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "offboardings_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "offboardings_one_open_per_person" ON "offboardings"("employeeId") WHERE "completedAt" IS NULL;
ALTER TABLE "offboardings" ADD CONSTRAINT "offboardings_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "users"("uuid") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "offboardings" ADD CONSTRAINT "offboardings_startedById_fkey" FOREIGN KEY ("startedById") REFERENCES "users"("uuid") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "offboarding_items" (
    "offboardingId" TEXT NOT NULL,
    "allocationId" TEXT NOT NULL,
    CONSTRAINT "offboarding_items_pkey" PRIMARY KEY ("offboardingId", "allocationId")
);
ALTER TABLE "offboarding_items" ADD CONSTRAINT "offboarding_items_offboardingId_fkey" FOREIGN KEY ("offboardingId") REFERENCES "offboardings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "offboarding_items" ADD CONSTRAINT "offboarding_items_allocationId_fkey" FOREIGN KEY ("allocationId") REFERENCES "allocations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
