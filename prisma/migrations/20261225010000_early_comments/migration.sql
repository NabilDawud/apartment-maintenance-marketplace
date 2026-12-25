-- The form for comments says "The tenant and the owner read it" until a worker is chosen, but such comments
-- were saved as readable for everyone on the job. Then the worker who was chosen later could read them.
UPDATE "Comment" c SET "audience" = 'TENANT_OWNER'
WHERE c."audience" = 'JOB_PARTICIPANTS'
  AND NOT EXISTS (SELECT 1 FROM "WorkOrder" w WHERE w."requestId" = c."requestId" AND w."assignedAt" <= c."createdAt");
