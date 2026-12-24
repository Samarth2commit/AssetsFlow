-- Reports read every allocation, repair and status change of each asset
CREATE INDEX "allocations_assetId_allocatedDate_idx" ON "allocations"("assetId", "allocatedDate");
CREATE INDEX "maintenance_requests_assetId_createdAt_idx" ON "maintenance_requests"("assetId", "createdAt");
CREATE INDEX "asset_status_histories_assetId_createdAt_idx" ON "asset_status_histories"("assetId", "createdAt");
CREATE INDEX "bookings_resourceId_startDateTime_idx" ON "bookings"("resourceId", "startDateTime");
