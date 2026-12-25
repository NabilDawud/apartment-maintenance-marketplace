-- A worker who does not come can be replaced. The job of the earlier worker stays, with who ended it and why,
-- so a request can have several work orders: one after the other, and only one that has not ended.
-- The version of the app that is online keeps working with the new columns.
ALTER TABLE "WorkOrder" ADD COLUMN "endedAt" TIMESTAMP(3), ADD COLUMN "endedById" TEXT, ADD COLUMN "endReason" TEXT;

DROP INDEX "WorkOrder_requestId_key";
CREATE INDEX "WorkOrder_requestId_idx" ON "WorkOrder"("requestId");
CREATE UNIQUE INDEX "WorkOrder_one_active" ON "WorkOrder"("requestId") WHERE "endedAt" IS NULL;
