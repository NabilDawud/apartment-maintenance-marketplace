-- Part 1: repair rows left behind by bugs in earlier versions, so the rules in part 3 can be added.
-- Nothing is deleted.

-- A join request could be approved twice, which created two active tenancies. Keep the oldest.
UPDATE "Tenancy" t SET "endedAt" = now(), "endReason" = 'DUPLICATE'
WHERE t."endedAt" IS NULL AND EXISTS (
  SELECT 1 FROM "Tenancy" o
  WHERE o."tenantId" = t."tenantId" AND o."unitId" = t."unitId" AND o."endedAt" IS NULL
    AND (o."startedAt", o."id") < (t."startedAt", t."id")
);

UPDATE "MembershipRequest" m SET "state" = 'WITHDRAWN', "decisionTime" = now(), "decisionReason" = 'DUPLICATE'
WHERE m."state" = 'PENDING' AND EXISTS (
  SELECT 1 FROM "MembershipRequest" o
  WHERE o."tenantId" = m."tenantId" AND o."unitId" = m."unitId" AND o."state" = 'PENDING'
    AND (o."submittedAt", o."id") < (m."submittedAt", m."id")
);

-- Cancelling a request used to leave its tender open.
UPDATE "Procurement" p SET "state" = 'CANCELLED', "closedAt" = now()
FROM "MaintenanceRequest" r
WHERE r."id" = p."requestId" AND p."state" = 'OPEN' AND r."status" IN ('CANCELLED', 'REJECTED', 'CLOSED');

UPDATE "Procurement" p SET "state" = 'CLOSED_NO_AWARD', "closedAt" = now()
WHERE p."state" = 'OPEN' AND EXISTS (
  SELECT 1 FROM "Procurement" o
  WHERE o."requestId" = p."requestId" AND o."state" = 'OPEN' AND o."roundNumber" > p."roundNumber"
);

UPDATE "Notification" n SET "deduplicationKey" = n."deduplicationKey" || ':' || n."id"
WHERE EXISTS (
  SELECT 1 FROM "Notification" o WHERE o."deduplicationKey" = n."deduplicationKey" AND o."id" < n."id"
);

-- Start, finish, confirmation and closing times were never saved. A request only changed when its
-- status did, so its last update is the time of the stage it is in now.
UPDATE "WorkOrder" w SET
  "startedAt"   = CASE WHEN r."status" = 'IN_PROGRESS' THEN COALESCE(w."startedAt", r."updatedAt") ELSE w."startedAt" END,
  "completedAt" = CASE WHEN r."status" = 'AWAITING_TENANT_CONFIRMATION' THEN COALESCE(w."completedAt", r."updatedAt") ELSE w."completedAt" END,
  "confirmedAt" = CASE WHEN r."status" = 'TENANT_CONFIRMED' THEN COALESCE(w."confirmedAt", r."updatedAt") ELSE w."confirmedAt" END,
  "closedAt"    = CASE WHEN r."status" = 'CLOSED' THEN COALESCE(w."closedAt", r."updatedAt") ELSE w."closedAt" END
FROM "MaintenanceRequest" r WHERE r."id" = w."requestId";

-- Part 2: tables and indexes.

-- DropIndex
DROP INDEX "UnitOwnershipRequest_applicantId_unitId_state_key";

-- CreateTable
CREATE TABLE "RateLimit" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "count" INTEGER NOT NULL,
    "lastRequest" BIGINT NOT NULL,

    CONSTRAINT "RateLimit_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "RateLimit_key_key" ON "RateLimit"("key");

-- CreateIndex
CREATE INDEX "Account_userId_idx" ON "Account"("userId");

-- CreateIndex
CREATE INDEX "AuditEvent_resourceType_resourceId_timestamp_idx" ON "AuditEvent"("resourceType", "resourceId", "timestamp");

-- CreateIndex
CREATE INDEX "Building_ownerId_idx" ON "Building"("ownerId");

-- CreateIndex
CREATE INDEX "Comment_requestId_createdAt_idx" ON "Comment"("requestId", "createdAt");

-- CreateIndex
CREATE INDEX "MaintenanceRequest_tenantId_status_updatedAt_idx" ON "MaintenanceRequest"("tenantId", "status", "updatedAt");

-- CreateIndex
CREATE INDEX "MaintenanceRequest_unitId_status_updatedAt_idx" ON "MaintenanceRequest"("unitId", "status", "updatedAt");

-- CreateIndex
CREATE INDEX "MaintenanceRequest_status_updatedAt_idx" ON "MaintenanceRequest"("status", "updatedAt");

-- CreateIndex
CREATE INDEX "MembershipRequest_tenantId_submittedAt_idx" ON "MembershipRequest"("tenantId", "submittedAt");

-- CreateIndex
CREATE INDEX "MembershipRequest_unitId_state_idx" ON "MembershipRequest"("unitId", "state");

-- CreateIndex
CREATE UNIQUE INDEX "Notification_deduplicationKey_key" ON "Notification"("deduplicationKey");

-- CreateIndex
CREATE INDEX "Notification_recipientId_createdAt_idx" ON "Notification"("recipientId", "createdAt");

-- CreateIndex
CREATE INDEX "Offer_workerId_state_idx" ON "Offer"("workerId", "state");

-- CreateIndex
CREATE INDEX "OfferMessage_offerId_createdAt_idx" ON "OfferMessage"("offerId", "createdAt");

-- CreateIndex
CREATE INDEX "OwnerFeedback_workerId_createdAt_idx" ON "OwnerFeedback"("workerId", "createdAt");

-- CreateIndex
CREATE INDEX "Procurement_state_mode_idx" ON "Procurement"("state", "mode");

-- CreateIndex
CREATE INDEX "Session_userId_idx" ON "Session"("userId");

-- CreateIndex
CREATE INDEX "Tenancy_tenantId_endedAt_idx" ON "Tenancy"("tenantId", "endedAt");

-- CreateIndex
CREATE INDEX "Tenancy_unitId_endedAt_idx" ON "Tenancy"("unitId", "endedAt");

-- CreateIndex
CREATE INDEX "TenantFeedback_workerId_createdAt_idx" ON "TenantFeedback"("workerId", "createdAt");

-- CreateIndex
CREATE INDEX "TenderInvitation_workerId_response_idx" ON "TenderInvitation"("workerId", "response");

-- CreateIndex
CREATE INDEX "Unit_ownerId_idx" ON "Unit"("ownerId");

-- CreateIndex
CREATE INDEX "UnitOwnershipRequest_applicantId_submittedAt_idx" ON "UnitOwnershipRequest"("applicantId", "submittedAt");

-- CreateIndex
CREATE INDEX "UnitOwnershipRequest_unitId_state_idx" ON "UnitOwnershipRequest"("unitId", "state");

-- CreateIndex
CREATE INDEX "Verification_identifier_idx" ON "Verification"("identifier");

-- CreateIndex
CREATE INDEX "WorkOrder_workerId_idx" ON "WorkOrder"("workerId");

-- CreateIndex
CREATE INDEX "WorkerCategory_categoryId_idx" ON "WorkerCategory"("categoryId");

-- CreateIndex
CREATE INDEX "WorkerProfile_status_submittedAt_idx" ON "WorkerProfile"("status", "submittedAt");

-- CreateIndex
CREATE INDEX "WorkerServiceArea_areaId_idx" ON "WorkerServiceArea"("areaId");

-- CreateIndex
CREATE INDEX "WorkerSubmission_workerId_revision_idx" ON "WorkerSubmission"("workerId", "revision");

-- AddForeignKey
ALTER TABLE "AuditEvent" ADD CONSTRAINT "AuditEvent_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Part 3: rules Prisma's schema language cannot express. Prisma ignores partial indexes when it
-- compares the schema with the database, so they stay in place.
CREATE UNIQUE INDEX "MembershipRequest_one_pending" ON "MembershipRequest"("tenantId", "unitId") WHERE "state" = 'PENDING';
CREATE UNIQUE INDEX "UnitOwnershipRequest_one_pending" ON "UnitOwnershipRequest"("applicantId", "unitId") WHERE "state" = 'PENDING';
CREATE UNIQUE INDEX "Tenancy_one_active" ON "Tenancy"("tenantId", "unitId") WHERE "endedAt" IS NULL;
CREATE UNIQUE INDEX "Procurement_one_open" ON "Procurement"("requestId") WHERE "state" = 'OPEN';
