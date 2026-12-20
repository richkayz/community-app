-- Additive fields for community privacy, approval and announcements.
CREATE TYPE "CommunityDirectoryVisibility" AS ENUM ('ADMINS_ONLY', 'MEMBERS_ONLY', 'PUBLIC');

ALTER TABLE "Community"
  ADD COLUMN "directoryVisibility" "CommunityDirectoryVisibility" NOT NULL DEFAULT 'MEMBERS_ONLY',
  ADD COLUMN "location" VARCHAR(180),
  ADD COLUMN "requiresApproval" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "MemberProfile"
  ADD COLUMN "showInCommunityDirectory" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "CommunityAnnouncement" (
  "id" UUID NOT NULL,
  "communityId" UUID NOT NULL,
  "authorId" UUID NOT NULL,
  "title" VARCHAR(180) NOT NULL,
  "body" VARCHAR(4000) NOT NULL,
  "archivedAt" TIMESTAMPTZ(3),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "CommunityAnnouncement_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "CommunityAnnouncement_communityId_archivedAt_createdAt_idx"
  ON "CommunityAnnouncement"("communityId", "archivedAt", "createdAt");

ALTER TABLE "CommunityAnnouncement"
  ADD CONSTRAINT "CommunityAnnouncement_communityId_fkey"
  FOREIGN KEY ("communityId") REFERENCES "Community"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "CommunityAnnouncement"
  ADD CONSTRAINT "CommunityAnnouncement_authorId_fkey"
  FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
