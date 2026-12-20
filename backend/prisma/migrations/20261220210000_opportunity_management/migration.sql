CREATE TYPE "OpportunityApprovalStatus" AS ENUM ('NOT_SUBMITTED', 'PENDING', 'APPROVED', 'REJECTED');
CREATE TYPE "OpportunityWorkArrangement" AS ENUM ('REMOTE', 'HYBRID', 'ON_SITE');
CREATE TYPE "OpportunityExperienceLevel" AS ENUM ('ANY', 'ENTRY', 'MID', 'SENIOR', 'EXECUTIVE');
CREATE TYPE "OpportunityApplicationMethod" AS ENUM ('INTERNAL', 'EXTERNAL');
CREATE TYPE "OpportunityContactVisibility" AS ENUM ('PRIVATE', 'APPLICANTS_ONLY', 'PUBLIC');
CREATE TYPE "OrganizationVerificationStatus" AS ENUM ('UNVERIFIED', 'PENDING', 'VERIFIED', 'REJECTED');

ALTER TYPE "OpportunityType" ADD VALUE 'SCHOLARSHIP';
ALTER TYPE "OpportunityType" ADD VALUE 'REFERRAL';

ALTER TABLE "Opportunity"
  ADD COLUMN "applicationInstructions" VARCHAR(3000),
  ADD COLUMN "applicationMethod" "OpportunityApplicationMethod" NOT NULL DEFAULT 'INTERNAL',
  ADD COLUMN "approvalStatus" "OpportunityApprovalStatus" NOT NULL DEFAULT 'NOT_SUBMITTED',
  ADD COLUMN "categoryId" UUID,
  ADD COLUMN "compensation" VARCHAR(300),
  ADD COLUMN "contactEmail" VARCHAR(320),
  ADD COLUMN "contactVisibility" "OpportunityContactVisibility" NOT NULL DEFAULT 'APPLICANTS_ONLY',
  ADD COLUMN "experienceLevel" "OpportunityExperienceLevel" NOT NULL DEFAULT 'ANY',
  ADD COLUMN "moderationNote" VARCHAR(1000),
  ADD COLUMN "organisationName" VARCHAR(180),
  ADD COLUMN "organisationVerification" "OrganizationVerificationStatus" NOT NULL DEFAULT 'UNVERIFIED',
  ADD COLUMN "qualifications" VARCHAR(4000),
  ADD COLUMN "reviewedAt" TIMESTAMPTZ(3),
  ADD COLUMN "reviewedById" UUID,
  ADD COLUMN "skills" VARCHAR(1200),
  ADD COLUMN "workArrangement" "OpportunityWorkArrangement" NOT NULL DEFAULT 'ON_SITE';

ALTER TABLE "OpportunityApplication" ADD COLUMN "decisionNote" VARCHAR(2000);

CREATE TABLE "OpportunityCategory" (
  "id" UUID NOT NULL,
  "key" VARCHAR(80) NOT NULL,
  "label" VARCHAR(120) NOT NULL,
  "type" "OpportunityType" NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "OpportunityCategory_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "SavedOpportunity" (
  "userId" UUID NOT NULL,
  "opportunityId" UUID NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SavedOpportunity_pkey" PRIMARY KEY ("userId", "opportunityId")
);

CREATE UNIQUE INDEX "OpportunityCategory_key_key" ON "OpportunityCategory"("key");
CREATE UNIQUE INDEX "OpportunityCategory_label_key" ON "OpportunityCategory"("label");
CREATE INDEX "SavedOpportunity_userId_createdAt_idx" ON "SavedOpportunity"("userId", "createdAt");
CREATE INDEX "Opportunity_categoryId_status_closesAt_idx" ON "Opportunity"("categoryId", "status", "closesAt");
CREATE INDEX "Opportunity_workArrangement_status_closesAt_idx" ON "Opportunity"("workArrangement", "status", "closesAt");
CREATE INDEX "Opportunity_experienceLevel_status_closesAt_idx" ON "Opportunity"("experienceLevel", "status", "closesAt");
CREATE INDEX "Opportunity_location_status_idx" ON "Opportunity"("location", "status");

INSERT INTO "OpportunityCategory" ("id", "key", "label", "type") VALUES
  ('10000000-0000-4000-8000-000000000001', 'employment', 'Employment and jobs', 'EMPLOYMENT'),
  ('10000000-0000-4000-8000-000000000002', 'internships', 'Internships and graduate placements', 'INTERNSHIP'),
  ('10000000-0000-4000-8000-000000000003', 'training', 'Training and professional development', 'TRAINING'),
  ('10000000-0000-4000-8000-000000000004', 'scholarships', 'Scholarships and education', 'SCHOLARSHIP'),
  ('10000000-0000-4000-8000-000000000005', 'business', 'Business and entrepreneurship', 'BUSINESS'),
  ('10000000-0000-4000-8000-000000000006', 'referrals', 'Professional referrals', 'REFERRAL'),
  ('10000000-0000-4000-8000-000000000007', 'volunteering', 'Volunteering and community opportunities', 'VOLUNTEERING');

UPDATE "Opportunity" AS opportunity
SET "categoryId" = category."id"
FROM "OpportunityCategory" AS category
WHERE category."type" = opportunity."type";

UPDATE "Opportunity" AS opportunity
SET "organisationName" = COALESCE(NULLIF(profile."displayName", ''), 'Independent member')
FROM "User" AS member
LEFT JOIN "MemberProfile" AS profile ON profile."userId" = member."id"
WHERE opportunity."publisherId" = member."id"
  AND opportunity."organisationName" IS NULL;

ALTER TABLE "Opportunity"
  ALTER COLUMN "categoryId" SET NOT NULL,
  ALTER COLUMN "organisationName" SET NOT NULL;

ALTER TABLE "Opportunity"
  ADD CONSTRAINT "Opportunity_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "OpportunityCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "Opportunity_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "SavedOpportunity"
  ADD CONSTRAINT "SavedOpportunity_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "SavedOpportunity_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "Opportunity"("id") ON DELETE CASCADE ON UPDATE CASCADE;
