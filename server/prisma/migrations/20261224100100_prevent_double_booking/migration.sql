-- Last line of defence for two rules the services also check:
--   * an asset has at most one open allocation
--   * bookings of one resource never overlap
-- Stop with a readable message if existing data already breaks a rule. Nothing is changed in that case.
DO $$
DECLARE
  bad TEXT;
BEGIN
  SELECT string_agg(DISTINCT "assetId", ', ') INTO bad FROM (
    SELECT "assetId" FROM "allocations"
    WHERE "status" IN ('ACTIVE', 'OVERDUE', 'TRANSFER_PENDING') AND "deletedAt" IS NULL
    GROUP BY "assetId" HAVING COUNT(*) > 1
  ) d;
  IF bad IS NOT NULL THEN
    RAISE EXCEPTION 'Assets with more than one open allocation must be corrected first: %', bad;
  END IF;

  SELECT string_agg(a."id" || ' / ' || b."id", ', ') INTO bad
  FROM "bookings" a JOIN "bookings" b ON a."resourceId" = b."resourceId" AND a."id" < b."id"
  WHERE a."status" IN ('UPCOMING', 'ONGOING') AND b."status" IN ('UPCOMING', 'ONGOING')
    AND a."startDateTime" < b."endDateTime" AND b."startDateTime" < a."endDateTime";
  IF bad IS NOT NULL THEN
    RAISE EXCEPTION 'Overlapping bookings must be corrected first: %', bad;
  END IF;
END $$;

CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE UNIQUE INDEX "allocations_one_open_per_asset" ON "allocations" ("assetId")
  WHERE "status" IN ('ACTIVE', 'OVERDUE', 'TRANSFER_PENDING') AND "deletedAt" IS NULL;

-- '[)' excludes the end time, so 9:00-10:00 and 10:00-11:00 can sit side by side.
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_no_overlap" EXCLUDE USING gist (
  "resourceId" WITH =,
  tsrange("startDateTime", "endDateTime", '[)') WITH &&
) WHERE ("status" IN ('UPCOMING', 'ONGOING'));
