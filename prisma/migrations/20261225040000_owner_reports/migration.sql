-- Owners can report problems too: in units where nobody lives, and in the shared parts of a building.
-- So a request is about a unit or about a building, and it can be without a tenant.
-- The version of the app that is online keeps working: all its requests have a unit and a tenant.
ALTER TABLE "MaintenanceRequest"
  ALTER COLUMN "unitId" DROP NOT NULL,
  ALTER COLUMN "tenancyId" DROP NOT NULL,
  ALTER COLUMN "tenantId" DROP NOT NULL,
  ADD COLUMN "buildingId" TEXT;

ALTER TABLE "MaintenanceRequest" ADD CONSTRAINT "MaintenanceRequest_buildingId_fkey"
  FOREIGN KEY ("buildingId") REFERENCES "Building"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "MaintenanceRequest_buildingId_status_updatedAt_idx" ON "MaintenanceRequest"("buildingId", "status", "updatedAt");

-- One place, never none or both. A tenant always comes with a tenancy, and only in a unit.
ALTER TABLE "MaintenanceRequest" ADD CONSTRAINT "MaintenanceRequest_one_place" CHECK (num_nonnulls("unitId", "buildingId") = 1);
ALTER TABLE "MaintenanceRequest" ADD CONSTRAINT "MaintenanceRequest_tenant_in_unit"
  CHECK (("tenantId" IS NULL) = ("tenancyId" IS NULL) AND ("tenantId" IS NULL OR "unitId" IS NOT NULL));
