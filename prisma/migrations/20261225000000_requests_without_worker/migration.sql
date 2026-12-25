-- Earlier versions let the owner mark a request as assigned without choosing a worker, so nobody could
-- start the work. Such a request goes back to its offers, or to the beginning if it has none.
-- Nothing is deleted.
UPDATE "MaintenanceRequest" r SET
  "status" = CASE WHEN EXISTS (
    SELECT 1 FROM "Procurement" p WHERE p."requestId" = r."id" AND p."state" = 'OPEN'
  ) THEN 'PROCUREMENT' ELSE 'SUBMITTED' END::"RequestStatus",
  "version" = r."version" + 1
WHERE r."status" IN ('ASSIGNED', 'IN_PROGRESS', 'AWAITING_TENANT_CONFIRMATION', 'TENANT_CONFIRMED')
  AND NOT EXISTS (SELECT 1 FROM "WorkOrder" w WHERE w."requestId" = r."id");
