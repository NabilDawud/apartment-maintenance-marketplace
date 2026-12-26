-- The part of the country a building is in, from the same list as the areas of the workers.
ALTER TABLE "Building" ADD COLUMN "regionId" TEXT;

CREATE INDEX "Building_regionId_idx" ON "Building"("regionId");

ALTER TABLE "Building" ADD CONSTRAINT "Building_regionId_fkey" FOREIGN KEY ("regionId") REFERENCES "ServiceArea"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
