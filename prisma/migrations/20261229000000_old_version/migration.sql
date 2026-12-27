-- Removes what is left of the first version: four tables, eight columns and two values that nothing uses.
-- The version before this one already works without them (`@ignore` in its schema).

-- They should all be empty. When one is not, this stops and changes nothing, so that somebody can look at the data first.
-- Requests to join can have one of two reasons that the first versions wrote by themselves. No person ever typed one.
DO $$
DECLARE
  found TEXT;
BEGIN
  SELECT string_agg(name, ', ') INTO found FROM (
    SELECT 'AdminEvaluation' AS name WHERE EXISTS (SELECT 1 FROM "AdminEvaluation")
    UNION ALL SELECT 'WorkerEvidence' WHERE EXISTS (SELECT 1 FROM "WorkerEvidence")
    UNION ALL SELECT 'Attachment' WHERE EXISTS (SELECT 1 FROM "Attachment")
    UNION ALL SELECT 'PaymentRecord' WHERE EXISTS (SELECT 1 FROM "PaymentRecord")
    UNION ALL SELECT 'MaintenanceRequest.desiredDate' WHERE EXISTS (SELECT 1 FROM "MaintenanceRequest" WHERE "desiredDate" IS NOT NULL)
    UNION ALL SELECT 'MaintenanceRequest.relatedRequestId' WHERE EXISTS (SELECT 1 FROM "MaintenanceRequest" WHERE "relatedRequestId" IS NOT NULL)
    UNION ALL SELECT 'Procurement.budget' WHERE EXISTS (SELECT 1 FROM "Procurement" WHERE "budget" IS NOT NULL)
    UNION ALL SELECT 'Procurement.directWorkerId' WHERE EXISTS (SELECT 1 FROM "Procurement" WHERE "directWorkerId" IS NOT NULL)
    UNION ALL SELECT 'Procurement.mode DIRECT' WHERE EXISTS (SELECT 1 FROM "Procurement" WHERE "mode" = 'DIRECT')
    UNION ALL SELECT 'AuditEvent.stateDiff' WHERE EXISTS (SELECT 1 FROM "AuditEvent" WHERE "stateDiff" IS NOT NULL)
    UNION ALL SELECT 'AuditEvent.correlationKey' WHERE EXISTS (SELECT 1 FROM "AuditEvent" WHERE "correlationKey" IS NOT NULL)
    UNION ALL SELECT 'MembershipRequest.decisionReason' WHERE EXISTS (SELECT 1 FROM "MembershipRequest" WHERE "decisionReason" NOT IN ('DUPLICATE', 'وحدة مرتبطة بمالك آخر'))
    UNION ALL SELECT 'UnitOwnershipRequest.decisionReason' WHERE EXISTS (SELECT 1 FROM "UnitOwnershipRequest" WHERE "decisionReason" NOT IN ('DUPLICATE', 'وحدة مرتبطة بمالك آخر'))
  ) AS leftovers;
  IF found IS NOT NULL THEN
    RAISE EXCEPTION 'Not empty: %. Nothing was removed.', found;
  END IF;
END $$;

DROP TABLE "WorkerEvidence";
DROP TABLE "Attachment";
DROP TABLE "AdminEvaluation";
DROP TABLE "PaymentRecord";
DROP TYPE "EvidenceKind";
DROP TYPE "AttachmentState";

ALTER TABLE "MaintenanceRequest" DROP COLUMN "desiredDate", DROP COLUMN "relatedRequestId";
ALTER TABLE "Procurement" DROP COLUMN "budget", DROP COLUMN "directWorkerId";
ALTER TABLE "AuditEvent" DROP COLUMN "stateDiff", DROP COLUMN "correlationKey";
ALTER TABLE "MembershipRequest" DROP COLUMN "decisionReason";
ALTER TABLE "UnitOwnershipRequest" DROP COLUMN "decisionReason";

-- The first version let people choose LOW. The app has shown it like NORMAL ever since.
UPDATE "MaintenanceRequest" SET "urgency" = 'NORMAL' WHERE "urgency" = 'LOW';

-- PostgreSQL can't take a value out of a type, so both types are made again.
ALTER TYPE "Urgency" RENAME TO "Urgency_old";
CREATE TYPE "Urgency" AS ENUM ('NORMAL', 'URGENT');
ALTER TABLE "MaintenanceRequest" ALTER COLUMN "urgency" DROP DEFAULT;
ALTER TABLE "MaintenanceRequest" ALTER COLUMN "urgency" TYPE "Urgency" USING ("urgency"::text::"Urgency");
ALTER TABLE "MaintenanceRequest" ALTER COLUMN "urgency" SET DEFAULT 'NORMAL';
DROP TYPE "Urgency_old";

ALTER TYPE "ProcurementMode" RENAME TO "ProcurementMode_old";
CREATE TYPE "ProcurementMode" AS ENUM ('PUBLIC', 'INVITED');
ALTER TABLE "Procurement" ALTER COLUMN "mode" TYPE "ProcurementMode" USING ("mode"::text::"ProcurementMode");
DROP TYPE "ProcurementMode_old";
