-- Links that prove an email address belongs to the person of an account.
CREATE TABLE "EmailLink" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),

    CONSTRAINT "EmailLink_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "EmailLink_userId_createdAt_idx" ON "EmailLink"("userId", "createdAt");

CREATE INDEX "EmailLink_email_createdAt_idx" ON "EmailLink"("email", "createdAt");

ALTER TABLE "EmailLink" ADD CONSTRAINT "EmailLink_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
