-- An asset marked as bookable is booked through one linked resource. Existing resources
-- (rooms and other things that are not tracked assets) keep an empty assetId.
ALTER TABLE "resources" ADD COLUMN "assetId" TEXT;
CREATE UNIQUE INDEX "resources_assetId_key" ON "resources"("assetId");
ALTER TABLE "resources" ADD CONSTRAINT "resources_assetId_fkey"
  FOREIGN KEY ("assetId") REFERENCES "assets"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Assets already marked as bookable could not be booked until now. Give each its resource.
INSERT INTO "resources" ("id", "uuid", "name", "category", "departmentId", "location", "assetId", "updatedAt")
SELECT gen_random_uuid()::text, gen_random_uuid()::text, a."name", c."name", a."departmentId", a."location", a."id", now() AT TIME ZONE 'UTC'
FROM "assets" a JOIN "categories" c ON c."id" = a."categoryId"
WHERE a."isBookable" AND a."deletedAt" IS NULL;
