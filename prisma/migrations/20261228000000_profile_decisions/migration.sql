-- Decisions about work profiles are in the history of the person from now on. Of the earlier ones, only the last
-- one of each worker was saved with its author and date. It is copied, unless it was a suspension being lifted.
INSERT INTO "AuditEvent" ("id", "actorId", "action", "resourceType", "resourceId", "reason", "timestamp")
SELECT gen_random_uuid()::text, admin."id",
  CASE profile."status" WHEN 'APPROVED' THEN 'PROFILE_APPROVED' WHEN 'CHANGES_REQUESTED' THEN 'PROFILE_RETURNED' ELSE 'PROFILE_REJECTED' END,
  'PERSON', profile."id", profile."decisionReason", profile."decisionTime"
FROM "WorkerProfile" profile
JOIN "User" admin ON admin."id" = profile."reviewedById"
WHERE profile."status" IN ('APPROVED', 'CHANGES_REQUESTED', 'REJECTED')
  AND profile."decisionTime" IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM "AuditEvent" event
    WHERE event."resourceType" = 'PERSON' AND event."resourceId" = profile."id"
      AND event."action" IN ('WORKER_REINSTATED', 'PROFILE_APPROVED', 'PROFILE_RETURNED', 'PROFILE_REJECTED')
      AND event."timestamp" BETWEEN profile."decisionTime" - INTERVAL '1 minute' AND profile."decisionTime" + INTERVAL '1 minute'
  );
