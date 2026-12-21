import { AccountStatus, CommunityStatus, OpportunityApprovalStatus, OpportunityStatus, Prisma } from "../../../generated/prisma/client.js";
import { AppError } from "../../middleware/errors.js";
import { prisma } from "../../infrastructure/database.js";
import { env } from "../../config/env.js";

const userSelect = { id: true, email: true, status: true, createdAt: true, profile: { select: { displayName: true } }, verifications: { select: { kind: true, status: true, requestedAt: true } }, platformRoleAssignments: { select: { role: true } } } as const;

async function writeAudit(actorId: string, action: string, targetType: string, targetId: string | null, metadata?: Prisma.InputJsonValue) {
  await prisma.auditLog.create({ data: { actorId, action, targetType, targetId, ...(metadata ? { metadata } : {}) } });
}

export async function overview() {
  const [members, active, suspended, communities, activeCommunities, opportunities, openOpportunities, pendingReports, pendingVerifications, activity] = await Promise.all([
    prisma.user.count(),
    prisma.user.count({ where: { status: AccountStatus.ACTIVE, deletedAt: null } }),
    prisma.user.count({ where: { status: AccountStatus.SUSPENDED, deletedAt: null } }),
    prisma.community.count(),
    prisma.community.count({ where: { status: CommunityStatus.ACTIVE, deletedAt: null } }),
    prisma.opportunity.count({ where: { deletedAt: null } }),
    prisma.opportunity.count({ where: { status: OpportunityStatus.OPEN, deletedAt: null } }),
    prisma.memberReport.count({ where: { status: { in: ["OPEN", "UNDER_REVIEW"] } } }),
    prisma.verificationRecord.count({ where: { status: "PENDING", kind: "IDENTITY" } }),
    prisma.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 12, select: { id: true, action: true, targetType: true, targetId: true, metadata: true, createdAt: true, actor: { select: { id: true, email: true, profile: { select: { displayName: true } } } } } }),
  ]);
  return { members: { total: members, active, suspended }, communities: { total: communities, active: activeCommunities }, opportunities: { total: opportunities, open: openOpportunities }, pendingReports, pendingVerifications, activity };
}

export async function listMembers(search: string) {
  return prisma.user.findMany({ where: { ...(search ? { OR: [{ email: { contains: search, mode: "insensitive" } }, { profile: { is: { displayName: { contains: search, mode: "insensitive" } } } }] } : {}) }, orderBy: { createdAt: "desc" }, take: 100, select: userSelect });
}

export async function memberDetail(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { ...userSelect, auditEvents: { orderBy: { createdAt: "desc" }, take: 30, select: { id: true, action: true, targetType: true, createdAt: true, metadata: true } } } });
  if (!user) throw new AppError(404, "MEMBER_NOT_FOUND", "Member was not found.");
  return user;
}

export async function changeMemberStatus(actorId: string, userId: string, status: "SUSPENDED" | "ACTIVE" | "CLOSED", reason: string) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.user.findUnique({ where: { id: userId }, select: { id: true, status: true } });
    if (!existing) throw new AppError(404, "MEMBER_NOT_FOUND", "Member was not found.");
    if (status !== "ACTIVE" && await tx.platformRoleAssignment.count({ where: { userId, role: "SUPER_ADMIN" } })) throw new AppError(409, "ADMIN_ACCOUNT_PROTECTED", "Revoke Super Admin access before changing this account status.");
    const updated = await tx.user.update({ where: { id: userId }, data: { status, ...(status === "CLOSED" ? { deletedAt: new Date() } : status === "ACTIVE" ? { deletedAt: null } : {}) }, select: userSelect });
    if (status !== "ACTIVE") await tx.authenticationSession.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
    await tx.auditLog.create({ data: { actorId, action: `platform.member.${status.toLowerCase()}`, targetType: "USER", targetId: userId, metadata: { from: existing.status, to: status, reason } } });
    return updated;
  });
}

export async function listCommunities(search: string) {
  return prisma.community.findMany({ where: { ...(search ? { OR: [{ name: { contains: search, mode: "insensitive" } }, { slug: { contains: search, mode: "insensitive" } }] } : {}) }, take: 100, orderBy: { createdAt: "desc" }, select: { id: true, name: true, slug: true, status: true, visibility: true, createdAt: true, category: { select: { name: true } }, memberships: { where: { status: "ACTIVE", role: { is: { name: "OWNER" } } }, take: 3, select: { user: { select: { id: true, email: true, profile: { select: { displayName: true } } } } } } } });
}

export async function changeCommunityStatus(actorId: string, id: string, status: "ACTIVE" | "PAUSED" | "ARCHIVED") {
  return prisma.$transaction(async (tx) => {
    const community = await tx.community.update({ where: { id }, data: { status }, select: { id: true, status: true } }).catch(() => { throw new AppError(404, "COMMUNITY_NOT_FOUND", "Community was not found."); });
    await tx.auditLog.create({ data: { actorId, action: `platform.community.${status.toLowerCase()}`, targetType: "COMMUNITY", targetId: id } });
    return community;
  });
}

export async function listOpportunities(search: string) {
  return prisma.opportunity.findMany({ where: { deletedAt: null, ...(search ? { OR: [{ title: { contains: search, mode: "insensitive" } }, { organisationName: { contains: search, mode: "insensitive" } }] } : {}) }, take: 100, orderBy: { createdAt: "desc" }, select: { id: true, title: true, organisationName: true, status: true, approvalStatus: true, organisationVerification: true, createdAt: true, publisher: { select: { id: true, email: true, profile: { select: { displayName: true } } } }, category: { select: { label: true } } } });
}

export async function moderateOpportunity(actorId: string, id: string, decision: "APPROVED" | "REJECTED" | "PAUSED" | "CLOSED", note: string) {
  const data = decision === "APPROVED" ? { approvalStatus: OpportunityApprovalStatus.APPROVED, status: OpportunityStatus.OPEN, reviewedById: actorId, reviewedAt: new Date(), moderationNote: note } : decision === "REJECTED" ? { approvalStatus: OpportunityApprovalStatus.REJECTED, status: OpportunityStatus.CLOSED, reviewedById: actorId, reviewedAt: new Date(), moderationNote: note } : { status: decision === "PAUSED" ? OpportunityStatus.PAUSED : OpportunityStatus.CLOSED, moderationNote: note };
  return prisma.$transaction(async (tx) => {
    const result = await tx.opportunity.update({ where: { id }, data, select: { id: true, status: true, approvalStatus: true } }).catch(() => { throw new AppError(404, "OPPORTUNITY_NOT_FOUND", "Opportunity was not found."); });
    await tx.auditLog.create({ data: { actorId, action: `platform.opportunity.${decision.toLowerCase()}`, targetType: "OPPORTUNITY", targetId: id, metadata: { note } } });
    return result;
  });
}

export async function listReports() {
  return prisma.memberReport.findMany({ where: { status: { in: ["OPEN", "UNDER_REVIEW"] } }, take: 100, orderBy: { createdAt: "asc" }, select: { id: true, targetType: true, targetId: true, category: true, details: true, status: true, createdAt: true, reporter: { select: { id: true, profile: { select: { displayName: true } } } } } });
}

export async function reviewReport(actorId: string, id: string, decision: "ACTIONED" | "DISMISSED", notes: string) {
  return prisma.$transaction(async (tx) => {
    const report = await tx.memberReport.update({ where: { id }, data: { status: decision }, select: { id: true, targetType: true, targetId: true } }).catch(() => { throw new AppError(404, "REPORT_NOT_FOUND", "Report was not found."); });
    await tx.moderationReview.create({ data: { reportId: id, reviewerId: actorId, decision: decision === "ACTIONED" ? "APPROVED" : "DECLINED", notes } });
    await tx.auditLog.create({ data: { actorId, action: `platform.report.${decision.toLowerCase()}`, targetType: report.targetType, targetId: report.targetId, metadata: { reportId: id, notes } } });
    return { ...report, status: decision };
  });
}

export async function listAudit() {
  return prisma.auditLog.findMany({ take: 100, orderBy: { createdAt: "desc" }, select: { id: true, action: true, targetType: true, targetId: true, metadata: true, createdAt: true, actor: { select: { email: true, profile: { select: { displayName: true } } } } } });
}

export async function listVerifications() {
  return prisma.verificationRecord.findMany({ where: { status: "PENDING", kind: "IDENTITY" }, take: 100, orderBy: { requestedAt: "asc" }, select: { id: true, kind: true, status: true, requestedAt: true, user: { select: { id: true, email: true, profile: { select: { displayName: true } } } } } });
}

export async function reviewVerification(actorId: string, id: string, decision: "VERIFIED" | "REJECTED") {
  return prisma.$transaction(async (tx) => {
    const result = await tx.verificationRecord.update({ where: { id }, data: { status: decision, reviewedById: actorId, reviewedAt: new Date() }, select: { id: true, kind: true, status: true, userId: true } }).catch(() => { throw new AppError(404, "VERIFICATION_NOT_FOUND", "Verification request was not found."); });
    await tx.auditLog.create({ data: { actorId, action: `platform.verification.${decision.toLowerCase()}`, targetType: "VERIFICATION", targetId: id, metadata: { userId: result.userId, kind: result.kind } } });
    return result;
  });
}

export async function assignRole(actorId: string, userId: string, role: "SUPER_ADMIN" | "PLATFORM_ADMIN") {
  const existingUser = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, status: true, deletedAt: true } });
  if (!existingUser) throw new AppError(404, "MEMBER_NOT_FOUND", "Member was not found.");
  if (existingUser.status !== AccountStatus.ACTIVE || existingUser.deletedAt) throw new AppError(409, "ACCOUNT_NOT_ACTIVE", "Platform roles can only be assigned to active accounts.");
  const assignment = await prisma.platformRoleAssignment.upsert({ where: { userId_role: { userId, role } }, create: { userId, role, grantedBy: actorId }, update: {}, select: { userId: true, role: true, createdAt: true } });
  await writeAudit(actorId, "platform.role.assigned", "USER", userId, { role });
  return assignment;
}

export async function revokeRole(actorId: string, userId: string, role: "SUPER_ADMIN" | "PLATFORM_ADMIN") {
  return prisma.$transaction(async (tx) => {
    if (role === "SUPER_ADMIN") {
      const count = await tx.platformRoleAssignment.count({ where: { role: "SUPER_ADMIN" } });
      if (count <= 1) throw new AppError(409, "LAST_SUPER_ADMIN", "The last Super Admin cannot be removed.");
    }
    await tx.platformRoleAssignment.deleteMany({ where: { userId, role } });
    await tx.auditLog.create({ data: { actorId, action: "platform.role.revoked", targetType: "USER", targetId: userId, metadata: { role } } });
    return { userId, role, revoked: true };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export async function platformConfiguration() {
  const [communityCategories, opportunityCategories, settings] = await Promise.all([
    prisma.communityCategory.findMany({ orderBy: { name: "asc" }, include: { _count: { select: { communities: true } } } }),
    prisma.opportunityCategory.findMany({ orderBy: { label: "asc" }, include: { _count: { select: { opportunities: true } } } }),
    prisma.platformSetting.findMany({ orderBy: { key: "asc" } }),
  ]);
  return { communityCategories, opportunityCategories, settings, integrations: { smtpConfigured: Boolean(env.EMAIL_SMTP_HOST && env.EMAIL_SMTP_USER && env.EMAIL_SMTP_PASSWORD && env.EMAIL_FROM_ADDRESS), database: "connected" } };
}

export async function createCommunityCategory(actorId: string, name: string) {
  const category = await prisma.communityCategory.create({ data: { name } });
  await writeAudit(actorId, "platform.category.community.created", "COMMUNITY_CATEGORY", category.id);
  return category;
}

export async function createOpportunityCategory(actorId: string, key: string, label: string, type: "EMPLOYMENT" | "INTERNSHIP" | "TRAINING" | "BUSINESS" | "VOLUNTEERING" | "SCHOLARSHIP" | "REFERRAL") {
  const category = await prisma.opportunityCategory.create({ data: { key, label, type } });
  await writeAudit(actorId, "platform.category.opportunity.created", "OPPORTUNITY_CATEGORY", category.id);
  return category;
}

export async function updateSetting(actorId: string, key: string, value: Prisma.InputJsonValue) {
  const setting = await prisma.platformSetting.upsert({ where: { key }, create: { key, value, updatedBy: actorId, updatedAt: new Date() }, update: { value, updatedBy: actorId } });
  await writeAudit(actorId, "platform.setting.updated", "PLATFORM_SETTING", null, { key });
  return setting;
}
