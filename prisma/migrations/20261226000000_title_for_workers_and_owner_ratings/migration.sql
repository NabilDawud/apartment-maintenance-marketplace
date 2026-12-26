-- The owner writes the title that workers read, like the description. Earlier rounds have none, and show the title of the request.
ALTER TABLE "Procurement" ADD COLUMN "title" TEXT;

-- Two owners can handle the requests of a unit. Each of them can rate the worker once.
-- The version of the app that is online keeps working: it saves one rating for a job, and no title.
CREATE UNIQUE INDEX "OwnerFeedback_workOrderId_ownerId_key" ON "OwnerFeedback"("workOrderId", "ownerId");
DROP INDEX "OwnerFeedback_workOrderId_key";
