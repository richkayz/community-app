import "dotenv/config";
import { createHash } from "node:crypto";
import argon2 from "argon2";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, AccountStatus, ApplicationStatus, CommunityStatus, CommunityVisibility, CommunityDirectoryVisibility, InvitationStatus, MembershipStatus, OpportunityApplicationStatus, OpportunityApplicationMethod, OpportunityApprovalStatus, OpportunityContactVisibility, OpportunityExperienceLevel, OpportunityStatus, OpportunityType, OpportunityWorkArrangement, OrganizationVerificationStatus } from "../generated/prisma/client.js";

const databaseUrl = process.env.DATABASE_URL;
if (process.env.NODE_ENV === "production") throw new Error("Synthetic test seeding is disabled in production.");
const isRemoval = process.argv.includes("--remove");
const testPassword = process.env.COMMUNITYLINK_TEST_PASSWORD;
if (!databaseUrl) throw new Error("DATABASE_URL is required to seed synthetic test records.");
if (!isRemoval && (!testPassword || testPassword.length < 12)) throw new Error("Set COMMUNITYLINK_TEST_PASSWORD to a test-only password with at least 12 characters.");
const requiredDatabaseUrl = databaseUrl;
const requiredTestPassword = testPassword ?? "";

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: requiredDatabaseUrl, max: 4 }) });
const marker = "[TEST DATA]";
function stableId(key: string) {
  const bytes = createHash("sha256").update(`communitylink-seed-v1:${key}`).digest().subarray(0, 16);
  bytes[6] = (bytes[6]! & 0x0f) | 0x50;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
function stableToken(key: string) { return createHash("sha256").update(`communitylink-seed-token:${key}`).digest("hex"); }
const rolePermissions: Record<string, string[]> = {
  OWNER: ["community:update", "community:archive", "membership:review", "membership:invite", "membership:manage", "membership:roles:manage", "announcement:manage"],
  ADMINISTRATOR: ["community:update", "community:archive", "membership:review", "membership:invite", "membership:manage", "membership:roles:manage", "announcement:manage"],
  MODERATOR: ["membership:review", "membership:invite", "membership:manage"], MEMBER: [],
};
const permissions: Array<[string, string]> = [
  ["community:update", "Edit community information"], ["community:archive", "Archive the community"],
  ["membership:review", "Review membership applications"], ["membership:invite", "Invite prospective members"],
  ["membership:manage", "Suspend, remove and restore members"], ["membership:roles:manage", "Assign community roles"],
  ["announcement:manage", "Create, edit and archive announcements"],
];
const memberSeed = [
  { key: "owner", displayName: `${marker} Amina Namusoke`, location: "Kampala, Uganda", bio: `${marker} Synthetic community organiser profile for manual system testing.`, email: "seed-owner@communitylink.test", skills: ["Community organising", "Project coordination"] },
  { key: "admin", displayName: `${marker} Daniel Okello`, location: "Gulu, Uganda", bio: `${marker} Synthetic education mentor profile for manual system testing.`, email: "seed-admin@communitylink.test", skills: ["Mentoring", "Education"] },
  { key: "member1", displayName: `${marker} Sarah Nanyonga`, location: "Wakiso, Uganda", bio: `${marker} Synthetic small business profile for manual system testing.`, email: "seed-member1@communitylink.test", skills: ["Bookkeeping", "Small business"] },
  { key: "member2", displayName: `${marker} Peter Mugisha`, location: "Mbarara, Uganda", bio: `${marker} Synthetic software profile for manual system testing.`, email: "seed-member2@communitylink.test", skills: ["Web development", "Data analysis"] },
  { key: "member3", displayName: `${marker} Grace Atim`, location: "Entebbe, Uganda", bio: `${marker} Synthetic graduate profile for manual system testing.`, email: "seed-member3@communitylink.test", skills: ["Communications", "Research"] },
  { key: "member4", displayName: `${marker} Isaac Kato`, location: "Jinja, Uganda", bio: `${marker} Synthetic training participant profile for manual system testing.`, email: "seed-member4@communitylink.test", skills: ["Electrical work", "Customer service"] },
];
const communitySeed = [
  { key: "kampala-digital", name: `${marker} Kampala Digital Skills Circle`, category: "Professional", location: "Kampala, Uganda", description: `${marker} Test community for technology learning, peer mentoring and professional development. These records are synthetic and are not an operating organisation.`, owner: "owner", visibility: CommunityVisibility.PUBLIC },
  { key: "wakiso-enterprise", name: `${marker} Wakiso Small Enterprise Network`, category: "Business", location: "Wakiso, Uganda", description: `${marker} Test community for small business learning, peer exchange and entrepreneurship discussions. This is not a registered business network.`, owner: "member1", visibility: CommunityVisibility.PUBLIC },
  { key: "gulu-education", name: `${marker} Gulu Education and Mentorship Circle`, category: "Education", location: "Gulu, Uganda", description: `${marker} Test community for education resources, mentorship and learning discussions. People and activities are synthetic.`, owner: "admin", visibility: CommunityVisibility.PUBLIC },
  { key: "mbarara-wellbeing", name: `${marker} Mbarara Community Wellbeing Group`, category: "Health", location: "Mbarara, Uganda", description: `${marker} Private test community used to check visibility and membership permissions. No real health support is provided.`, owner: "owner", visibility: CommunityVisibility.PRIVATE },
];
const opportunitySeed = [
  { key: "kampala-employment", type: OpportunityType.EMPLOYMENT, title: `${marker} Community outreach coordinator (test listing)`, organisationName: `${marker} Kampala Community Lab (synthetic)`, location: "Kampala, Uganda", arrangement: OpportunityWorkArrangement.HYBRID, experience: OpportunityExperienceLevel.MID, skills: "Community engagement, reporting", compensation: "Synthetic test value: UGX 1,800,000 monthly", category: "employment", publisher: "owner" },
  { key: "wakiso-internship", type: OpportunityType.INTERNSHIP, title: `${marker} Graduate software internship (test listing)`, organisationName: `${marker} Wakiso Digital Studio (synthetic)`, location: "Wakiso, Uganda", arrangement: OpportunityWorkArrangement.ON_SITE, experience: OpportunityExperienceLevel.ENTRY, skills: "TypeScript, web development", compensation: "Synthetic test value: stipend not specified", category: "internships", publisher: "admin" },
  { key: "gulu-training", type: OpportunityType.TRAINING, title: `${marker} Digital bookkeeping workshop (test listing)`, organisationName: `${marker} Northern Skills Hub (synthetic)`, location: "Gulu, Uganda", arrangement: OpportunityWorkArrangement.HYBRID, experience: OpportunityExperienceLevel.ANY, skills: "Bookkeeping, spreadsheets", compensation: "No real fee or payment; synthetic listing", category: "training", publisher: "member1" },
  { key: "national-scholarship", type: OpportunityType.SCHOLARSHIP, title: `${marker} Graduate learning award (test listing)`, organisationName: `${marker} Uganda Learning Initiative (synthetic)`, location: "Uganda-wide", arrangement: OpportunityWorkArrangement.REMOTE, experience: OpportunityExperienceLevel.ENTRY, skills: "Graduate study, application writing", compensation: "Synthetic example only; no award is available", category: "scholarships", publisher: "member2" },
  { key: "jinja-business", type: OpportunityType.BUSINESS, title: `${marker} Small enterprise planning clinic (test listing)`, organisationName: `${marker} Jinja Enterprise Practice Group (synthetic)`, location: "Jinja, Uganda", arrangement: OpportunityWorkArrangement.ON_SITE, experience: OpportunityExperienceLevel.ANY, skills: "Business planning, customer research", compensation: "No funding or financial transaction; synthetic listing", category: "business", publisher: "member3" },
  { key: "remote-referral", type: OpportunityType.REFERRAL, title: `${marker} Junior data analyst referral exercise (test listing)`, organisationName: `${marker} East Africa Data Practice (synthetic)`, location: "Remote · Uganda", arrangement: OpportunityWorkArrangement.REMOTE, experience: OpportunityExperienceLevel.ENTRY, skills: "SQL, spreadsheets, communication", compensation: "Synthetic testing record; not a vacancy", category: "referrals", publisher: "member4" },
];

async function seed() {
  const passwordHash = await argon2.hash(requiredTestPassword, { type: argon2.argon2id });
  const users = new Map<string, string>();
  for (const account of memberSeed) {
    const id = stableId(`user:${account.key}`);
    const existing = await prisma.user.findUnique({ where: { email: account.email }, include: { profile: true } });
    if (existing && (!existing.profile?.displayName.startsWith(marker) || existing.id !== id)) throw new Error(`Refusing to overwrite a non-seed account at ${account.email}.`);
    const user = existing
      ? await prisma.user.update({ where: { id }, data: { status: AccountStatus.ACTIVE, deletedAt: null, profile: { update: { displayName: account.displayName, bio: account.bio, location: account.location, showInCommunityDirectory: true } } }, select: { id: true } })
      : await prisma.user.create({ data: { id, email: account.email, status: AccountStatus.ACTIVE, profile: { create: { displayName: account.displayName, bio: account.bio, location: account.location, showInCommunityDirectory: true } }, credential: { create: { passwordHash } } }, select: { id: true } });
    await prisma.passwordCredential.upsert({ where: { userId: user.id }, update: { passwordHash }, create: { userId: user.id, passwordHash } });
    users.set(account.key, user.id);
    const profileId = (await prisma.memberProfile.findUniqueOrThrow({ where: { userId: user.id }, select: { id: true } })).id;
    for (const skillName of account.skills) {
      const skill = await prisma.skill.upsert({ where: { name: skillName }, update: {}, create: { name: skillName } });
      await prisma.memberSkill.upsert({ where: { profileId_skillId: { profileId, skillId: skill.id } }, update: {}, create: { profileId, skillId: skill.id, level: "TEST PROFILE" } });
    }
  }

  for (const [name] of permissions) await prisma.communityPermission.upsert({ where: { key: name }, update: {}, create: { key: name, description: name } });
  const permissionRecords = await prisma.communityPermission.findMany({ where: { key: { in: permissions.map(([key]) => key) } } });
  const permissionIds = new Map(permissionRecords.map((permission) => [permission.key, permission.id]));
  const communityIds = new Map<string, string>();
  for (const community of communitySeed) {
    const id = stableId(`community:${community.key}`);
    const category = await prisma.communityCategory.upsert({ where: { name: community.category }, update: {}, create: { name: community.category } });
    const old = await prisma.community.findUnique({ where: { slug: `synthetic-test-${community.key}` } });
    const oldById = await prisma.community.findUnique({ where: { id } });
    if ((old && (!old.name.startsWith(marker) || old.id !== id)) || (oldById && !oldById.name.startsWith(marker))) throw new Error(`Refusing to alter a non-seed community (${community.key}).`);
    await prisma.community.upsert({ where: { id }, update: { categoryId: category.id, name: community.name, description: community.description, location: community.location, visibility: community.visibility, status: CommunityStatus.ACTIVE, deletedAt: null }, create: { id, categoryId: category.id, name: community.name, slug: `synthetic-test-${community.key}`, description: community.description, location: community.location, visibility: community.visibility, directoryVisibility: CommunityDirectoryVisibility.MEMBERS_ONLY, requiresApproval: true, status: CommunityStatus.ACTIVE } });
    communityIds.set(community.key, id);
    const roleIds = new Map<string, string>();
    for (const roleName of Object.keys(rolePermissions)) {
      const role = await prisma.communityRole.upsert({ where: { communityId_name: { communityId: id, name: roleName } }, update: { isSystem: true }, create: { communityId: id, name: roleName, isSystem: true } });
      roleIds.set(roleName, role.id);
      const selectedIds = rolePermissions[roleName]!.map((key) => permissionIds.get(key)!).filter(Boolean);
      if (selectedIds.length) await prisma.communityRolePermission.createMany({ data: selectedIds.map((permissionId) => ({ roleId: role.id, permissionId })), skipDuplicates: true });
    }
    const ownerId = users.get(community.owner)!;
    await prisma.communityMembership.upsert({ where: { communityId_userId: { communityId: id, userId: ownerId } }, update: { status: MembershipStatus.ACTIVE, roleId: roleIds.get("OWNER"), joinedAt: new Date("2026-11-01T09:00:00Z"), endedAt: null }, create: { id: stableId(`membership:${community.key}:${community.owner}`), communityId: id, userId: ownerId, roleId: roleIds.get("OWNER"), status: MembershipStatus.ACTIVE, joinedAt: new Date("2026-11-01T09:00:00Z") } });
  }
  const links: Array<[string, string, string]> = [["kampala-digital", "admin", "ADMINISTRATOR"], ["kampala-digital", "member2", "MEMBER"], ["kampala-digital", "member3", "MEMBER"], ["wakiso-enterprise", "owner", "ADMINISTRATOR"], ["wakiso-enterprise", "member4", "MEMBER"], ["gulu-education", "owner", "ADMINISTRATOR"], ["gulu-education", "member3", "MEMBER"], ["mbarara-wellbeing", "member1", "MEMBER"]];
  for (const [communityKey, memberKey, roleName] of links) {
    const communityId = communityIds.get(communityKey)!; const userId = users.get(memberKey)!;
    const role = await prisma.communityRole.findUniqueOrThrow({ where: { communityId_name: { communityId, name: roleName } } });
    await prisma.communityMembership.upsert({ where: { communityId_userId: { communityId, userId } }, update: { status: MembershipStatus.ACTIVE, roleId: role.id, endedAt: null }, create: { id: stableId(`membership:${communityKey}:${memberKey}`), communityId, userId, roleId: role.id, status: MembershipStatus.ACTIVE, joinedAt: new Date("2026-11-02T09:00:00Z") } });
  }
  const applicationRows = [["kampala-digital", "member4", ApplicationStatus.PENDING], ["gulu-education", "member2", ApplicationStatus.REJECTED]] as const;
  for (const [communityKey, memberKey, status] of applicationRows) {
    const id = stableId(`community-application:${communityKey}:${memberKey}`); const communityId = communityIds.get(communityKey)!; const applicantId = users.get(memberKey)!;
    const existing = await prisma.membershipApplication.findUnique({ where: { id } });
    if (existing) await prisma.membershipApplication.update({ where: { id }, data: { communityId, applicantId, status, answers: { note: `${marker} Synthetic membership application used for manual testing.` } } });
    else await prisma.membershipApplication.create({ data: { id, communityId, applicantId, status, answers: { note: `${marker} Synthetic membership application used for manual testing.` } } });
  }
  const invitationId = stableId("invitation:kampala-member3");
  await prisma.communityInvitation.upsert({ where: { id: invitationId }, update: { status: InvitationStatus.PENDING, expiresAt: new Date("2027-12-31T23:59:59Z") }, create: { id: invitationId, communityId: communityIds.get("kampala-digital")!, inviteeEmail: "seed-member3@communitylink.test", inviteeUserId: users.get("member3"), inviterId: users.get("owner")!, tokenHash: stableToken("invitation:kampala-member3"), status: InvitationStatus.PENDING, expiresAt: new Date("2027-12-31T23:59:59Z") } });
  const announcementSpecs = [["kampala-digital", "Digital learning session · test record", "[TEST DATA] This synthetic announcement is for checking the CommunityLink announcement display and contains no real event details."], ["wakiso-enterprise", "Small business peer exchange · test record", "[TEST DATA] This synthetic announcement is only for manual testing. It does not announce a real meeting or organisation activity."], ["gulu-education", "Mentorship topics · test record", "[TEST DATA] Synthetic announcement for testing community detail and dashboard views."]];
  for (const [key, title, body] of announcementSpecs) {
    const communityId = communityIds.get(key)!; const authorId = users.get(communitySeed.find((entry) => entry.key === key)!.owner)!; const id = stableId(`announcement:${key}`);
    const existing = await prisma.communityAnnouncement.findUnique({ where: { id }, select: { title: true } });
    if (existing && !existing.title.startsWith(marker)) throw new Error(`Refusing to alter a non-seed announcement (${key}).`);
    await prisma.communityAnnouncement.upsert({ where: { id }, update: { communityId, authorId, title: `${marker} ${title}`, body, archivedAt: null }, create: { id, communityId, authorId, title: `${marker} ${title}`, body } });
  }

  const categorySpecs = [["employment", "Employment and jobs", OpportunityType.EMPLOYMENT], ["internships", "Internships and graduate placements", OpportunityType.INTERNSHIP], ["training", "Training and professional development", OpportunityType.TRAINING], ["scholarships", "Scholarships and education", OpportunityType.SCHOLARSHIP], ["business", "Business and entrepreneurship", OpportunityType.BUSINESS], ["referrals", "Professional referrals", OpportunityType.REFERRAL]] as const;
  for (const [key, label, type] of categorySpecs) await prisma.opportunityCategory.upsert({ where: { key }, update: {}, create: { key, label, type } });
  const categories = await prisma.opportunityCategory.findMany();
  const categoryIds = new Map(categories.map((category) => [category.key, category.id]));
  const opportunityIds = new Map<string, string>();
  for (const item of opportunitySeed) {
    const id = stableId(`opportunity:${item.key}`); const existing = await prisma.opportunity.findUnique({ where: { id } });
    if (existing && !existing.title.startsWith(marker)) throw new Error(`Refusing to alter a non-seed opportunity (${item.key}).`);
    await prisma.opportunity.upsert({ where: { id }, update: { categoryId: categoryIds.get(item.category)!, publisherId: users.get(item.publisher)!, title: item.title, organisationName: item.organisationName, description: `${marker} Synthetic opportunity content created only for manual testing. This is not a genuine job, placement, course, scholarship, referral or business offer.`, type: item.type, location: item.location, workArrangement: item.arrangement, experienceLevel: item.experience, skills: item.skills, qualifications: `${marker} No real qualifications are being requested.`, compensation: item.compensation, applicationInstructions: `${marker} Do not contact a real organisation. Use this record only to test CommunityLink.`, applicationMethod: OpportunityApplicationMethod.INTERNAL, contactEmail: null, contactVisibility: OpportunityContactVisibility.PRIVATE, status: OpportunityStatus.OPEN, approvalStatus: OpportunityApprovalStatus.APPROVED, organisationVerification: OrganizationVerificationStatus.UNVERIFIED, closesAt: new Date("2027-12-31T23:59:59Z"), deletedAt: null, reviewedAt: new Date("2026-12-01T10:00:00Z") }, create: { id, categoryId: categoryIds.get(item.category)!, publisherId: users.get(item.publisher)!, title: item.title, organisationName: item.organisationName, description: `${marker} Synthetic opportunity content created only for manual testing. This is not a genuine job, placement, course, scholarship, referral or business offer.`, type: item.type, location: item.location, workArrangement: item.arrangement, experienceLevel: item.experience, skills: item.skills, qualifications: `${marker} No real qualifications are being requested.`, compensation: item.compensation, applicationInstructions: `${marker} Do not contact a real organisation. Use this record only to test CommunityLink.`, applicationMethod: OpportunityApplicationMethod.INTERNAL, contactVisibility: OpportunityContactVisibility.PRIVATE, status: OpportunityStatus.OPEN, approvalStatus: OpportunityApprovalStatus.APPROVED, organisationVerification: OrganizationVerificationStatus.UNVERIFIED, closesAt: new Date("2027-12-31T23:59:59Z"), reviewedAt: new Date("2026-12-01T10:00:00Z") } });
    opportunityIds.set(item.key, id);
  }
  const savedPairs: Array<[string, string]> = [["member1", "kampala-employment"], ["member2", "wakiso-internship"], ["member3", "gulu-training"]];
  for (const [userKey, opportunityKey] of savedPairs) await prisma.savedOpportunity.upsert({ where: { userId_opportunityId: { userId: users.get(userKey)!, opportunityId: opportunityIds.get(opportunityKey)! } }, update: {}, create: { userId: users.get(userKey)!, opportunityId: opportunityIds.get(opportunityKey)! } });
  const applicationSeed: Array<[string, string, OpportunityApplicationStatus]> = [["member1", "kampala-employment", OpportunityApplicationStatus.UNDER_REVIEW], ["member2", "kampala-employment", OpportunityApplicationStatus.SHORTLISTED], ["member3", "wakiso-internship", OpportunityApplicationStatus.SUBMITTED], ["member4", "gulu-training", OpportunityApplicationStatus.ACCEPTED], ["member1", "national-scholarship", OpportunityApplicationStatus.REJECTED]];
  for (const [userKey, opportunityKey, status] of applicationSeed) {
    const opportunityId = opportunityIds.get(opportunityKey)!; const applicantId = users.get(userKey)!; const id = stableId(`opportunity-application:${userKey}:${opportunityKey}`);
    await prisma.opportunityApplication.upsert({ where: { opportunityId_applicantId: { opportunityId, applicantId } }, update: { status, message: `${marker} Synthetic application for testing application status and owner review.`, decisionNote: status === OpportunityApplicationStatus.REJECTED ? `${marker} No real hiring decision was made.` : null }, create: { id, opportunityId, applicantId, status, message: `${marker} Synthetic application for testing application status and owner review.`, decisionNote: status === OpportunityApplicationStatus.REJECTED ? `${marker} No real hiring decision was made.` : null } });
  }
  const notifId = stableId("notification:member1:opportunity");
  const existingNotification = await prisma.notification.findUnique({ where: { id: notifId }, select: { title: true } });
  if (existingNotification && !existingNotification.title.startsWith(marker)) throw new Error("Refusing to alter a non-seed notification.");
  await prisma.notification.upsert({ where: { id: notifId }, update: { title: `${marker} Application status updated`, body: `${marker} Synthetic notification used to test the database record only.`, readAt: null }, create: { id: notifId, userId: users.get("member1")!, kind: "OPPORTUNITY", title: `${marker} Application status updated`, body: `${marker} Synthetic notification used to test the database record only.`, targetType: "OPPORTUNITY", targetId: opportunityIds.get("kampala-employment")! } });
  console.log(`Seed complete: ${memberSeed.length} synthetic accounts, ${communitySeed.length} communities, ${opportunitySeed.length} opportunities, ${applicationSeed.length} opportunity applications.`);
  console.log(`Test accounts: ${memberSeed.map((account) => account.email).join(", ")}`);
  console.log("All seed accounts use COMMUNITYLINK_TEST_PASSWORD; no email or SMS was sent.");
}

async function removeSeed() {
  const userIds = memberSeed.map((account) => stableId(`user:${account.key}`));
  const communityIds = communitySeed.map((community) => stableId(`community:${community.key}`));
  const opportunityIds = opportunitySeed.map((item) => stableId(`opportunity:${item.key}`));
  const unsafeUsers = await prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, profile: { select: { displayName: true } } } });
  if (unsafeUsers.some((user) => !user.profile?.displayName.startsWith(marker))) throw new Error("Refusing cleanup because a targeted account is not marked synthetic.");
  const unsafeCommunities = await prisma.community.findMany({ where: { id: { in: communityIds } }, select: { name: true } });
  if (unsafeCommunities.some((community) => !community.name.startsWith(marker))) throw new Error("Refusing cleanup because a targeted community is not marked synthetic.");
  const unsafeOpportunities = await prisma.opportunity.findMany({ where: { id: { in: opportunityIds } }, select: { title: true } });
  if (unsafeOpportunities.some((opportunity) => !opportunity.title.startsWith(marker))) throw new Error("Refusing cleanup because a targeted opportunity is not marked synthetic.");
  await prisma.$transaction(async (tx) => {
    await tx.notification.deleteMany({ where: { userId: { in: userIds }, title: { startsWith: marker } } });
    await tx.savedOpportunity.deleteMany({ where: { userId: { in: userIds }, opportunityId: { in: opportunityIds } } });
    await tx.opportunityApplication.deleteMany({ where: { applicantId: { in: userIds }, opportunityId: { in: opportunityIds } } });
    await tx.opportunity.deleteMany({ where: { id: { in: opportunityIds }, title: { startsWith: marker } } });
    await tx.communityAnnouncement.deleteMany({ where: { communityId: { in: communityIds }, title: { startsWith: marker } } });
    await tx.membershipApplication.deleteMany({ where: { id: { in: [stableId("community-application:kampala-digital:member4"), stableId("community-application:gulu-education:member2")] }, communityId: { in: communityIds }, applicantId: { in: userIds } } });
    await tx.communityInvitation.deleteMany({ where: { communityId: { in: communityIds }, inviterId: { in: userIds }, tokenHash: stableToken("invitation:kampala-member3") } });
    await tx.communityMembership.deleteMany({ where: { communityId: { in: communityIds }, userId: { in: userIds } } });
    await tx.communityRolePermission.deleteMany({ where: { role: { communityId: { in: communityIds } } } });
    await tx.communityRole.deleteMany({ where: { communityId: { in: communityIds } } });
    await tx.community.deleteMany({ where: { id: { in: communityIds }, name: { startsWith: marker } } });
    await tx.user.deleteMany({ where: { id: { in: userIds }, profile: { is: { displayName: { startsWith: marker } } } } });
  });
  console.log("Removed only the marked synthetic CommunityLink seed records. Shared categories and skills were retained.");
}

try {
  if (isRemoval) await removeSeed(); else await seed();
} finally { await prisma.$disconnect(); }
