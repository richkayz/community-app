import { createHash, randomBytes } from "node:crypto";
import { ApplicationStatus, CommunityStatus, CommunityVisibility, InvitationStatus, MembershipStatus, Prisma } from "../../../generated/prisma/client.js";
import { AppError } from "../../middleware/errors.js";
import { prisma } from "../../infrastructure/database.js";

const categoryNames = ["Peer support", "Professional", "Education", "Business", "Local community", "Health", "Arts & culture"];

const permissionDefinitions = [
  ["community:update", "Edit community information"],
  ["community:archive", "Archive the community"],
  ["membership:review", "Review membership applications"],
  ["membership:invite", "Invite prospective members"],
  ["membership:manage", "Suspend, remove and restore members"],
  ["membership:roles:manage", "Assign community roles"],
  ["announcement:manage", "Create, edit and archive announcements"],
] as const;

const rolePermissionKeys: Record<string, string[]> = {
  OWNER: permissionDefinitions.map(([key]) => key),
  ADMINISTRATOR: ["community:update", "community:archive", "membership:review", "membership:invite", "membership:manage", "membership:roles:manage", "announcement:manage"],
  MODERATOR: ["membership:review", "membership:invite", "membership:manage"],
  MEMBER: [],
};

export type CommunityInput = {
  name: string;
  description: string;
  categoryId: string;
  location?: string | null | undefined;
  coverImageKey?: string | null | undefined;
  visibility: "PUBLIC" | "PRIVATE" | "INVITE_ONLY";
  directoryVisibility: "ADMINS_ONLY" | "MEMBERS_ONLY" | "PUBLIC";
  requiresApproval: boolean;
};

export async function listCategories() {
  await Promise.all(categoryNames.map((name) => prisma.communityCategory.upsert({ where: { name }, update: {}, create: { name } })));
  return prisma.communityCategory.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } });
}

function communitySelection() {
  return { category: { select: { id: true, name: true } } } as const;
}

export async function discoverCommunities(filters: { search?: string; categoryId?: string; location?: string; take?: number }) {
  return prisma.community.findMany({
    where: {
      status: CommunityStatus.ACTIVE,
      deletedAt: null,
      visibility: CommunityVisibility.PUBLIC,
      ...(filters.categoryId ? { categoryId: filters.categoryId } : {}),
      ...(filters.location ? { location: { contains: filters.location, mode: "insensitive" as const } } : {}),
      ...(filters.search ? { OR: [
        { name: { contains: filters.search, mode: "insensitive" } },
        { description: { contains: filters.search, mode: "insensitive" } },
        { category: { name: { contains: filters.search, mode: "insensitive" } } },
      ] } : {}),
    },
    include: communitySelection(),
    orderBy: [{ name: "asc" }],
    take: filters.take ?? 60,
  });
}

function toSlug(name: string): string {
  const value = name.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 140);
  return `${value || "community"}-${randomBytes(4).toString("hex")}`;
}

async function ensureRoles(communityId: string, tx: Prisma.TransactionClient) {
  const permissions = await Promise.all(permissionDefinitions.map(([key, description]) =>
    tx.communityPermission.upsert({ where: { key }, update: { description }, create: { key, description } }),
  ));
  const permissionIds = new Map(permissions.map((permission) => [permission.key, permission.id]));
  const roles = new Map<string, string>();
  for (const name of Object.keys(rolePermissionKeys)) {
    const role = await tx.communityRole.upsert({
      where: { communityId_name: { communityId, name } },
      update: {},
      create: { communityId, name, isSystem: true },
      select: { id: true },
    });
    roles.set(name, role.id);
    const permissionIdsForRole = rolePermissionKeys[name]!.map((key) => permissionIds.get(key)!).filter(Boolean);
    if (permissionIdsForRole.length) {
      await tx.communityRolePermission.createMany({
        data: permissionIdsForRole.map((permissionId) => ({ roleId: role.id, permissionId })),
        skipDuplicates: true,
      });
    }
  }
  return roles;
}

function audit(tx: Prisma.TransactionClient, actorId: string, action: string, targetId: string, metadata?: Prisma.InputJsonValue) {
  return tx.auditLog.create({ data: { actorId, action, targetType: "COMMUNITY", targetId, ...(metadata ? { metadata } : {}) } });
}

function history(tx: Prisma.TransactionClient, input: {
  communityId: string; userId: string; membershipId?: string; actorId?: string;
  fromStatus?: MembershipStatus; toStatus: MembershipStatus; reason?: string;
}) {
  return tx.membershipHistory.create({ data: input });
}

export async function createCommunity(actorId: string, input: CommunityInput) {
  const category = await prisma.communityCategory.findUnique({ where: { id: input.categoryId } });
  if (!category) throw new AppError(400, "COMMUNITY_CATEGORY_NOT_FOUND", "Choose an available community category.");
  const community = await prisma.$transaction(async (tx) => {
    const created = await tx.community.create({
      data: {
        name: input.name,
        slug: toSlug(input.name),
        description: input.description,
        categoryId: input.categoryId,
        location: input.location || null,
        coverImageKey: input.coverImageKey || null,
        visibility: input.visibility,
        directoryVisibility: input.directoryVisibility,
        requiresApproval: input.requiresApproval,
        status: CommunityStatus.ACTIVE,
      },
    });
    const roles = await ensureRoles(created.id, tx);
    const owner = await tx.communityMembership.create({
      data: { communityId: created.id, userId: actorId, roleId: roles.get("OWNER")!, status: MembershipStatus.ACTIVE, joinedAt: new Date() },
    });
    await history(tx, { communityId: created.id, userId: actorId, membershipId: owner.id, actorId, toStatus: MembershipStatus.ACTIVE, reason: "Community created by owner" });
    await audit(tx, actorId, "community.created", created.id, { visibility: input.visibility });
    return created;
  });
  return prisma.community.findUniqueOrThrow({ where: { id: community.id }, include: communitySelection() });
}

async function activeMembership(communityId: string, userId: string) {
  return prisma.communityMembership.findFirst({
    where: { communityId, userId, status: MembershipStatus.ACTIVE },
    include: { role: { include: { permissions: { include: { permission: true } } } } },
  });
}

async function hasPermission(communityId: string, userId: string, permissionKey: string) {
  const membership = await activeMembership(communityId, userId);
  return Boolean(membership?.role?.permissions.some((item) => item.permission.key === permissionKey));
}

export async function requireCommunityPermission(communityId: string, userId: string, permissionKey: string) {
  const community = await prisma.community.findFirst({ where: { id: communityId, deletedAt: null, status: { not: CommunityStatus.ARCHIVED } } });
  if (!community) throw new AppError(404, "COMMUNITY_NOT_FOUND", "This community could not be found.");
  if (!(await hasPermission(communityId, userId, permissionKey))) {
    throw new AppError(403, "COMMUNITY_PERMISSION_REQUIRED", "You do not have permission to do that in this community.");
  }
  return community;
}

export async function getCommunity(communityId: string, actorId?: string) {
  const community = await prisma.community.findFirst({
    where: { id: communityId, deletedAt: null, status: { not: CommunityStatus.ARCHIVED } },
    include: communitySelection(),
  });
  if (!community) throw new AppError(404, "COMMUNITY_NOT_FOUND", "This community could not be found.");
  let membership = null;
  let application = null;
  let invited = false;
  let canManage = false;
  let directoryOptIn = false;
  if (actorId) {
    membership = await prisma.communityMembership.findUnique({ where: { communityId_userId: { communityId, userId: actorId } }, include: { role: true } });
    application = await prisma.membershipApplication.findFirst({ where: { communityId, applicantId: actorId, status: ApplicationStatus.PENDING }, select: { id: true, status: true } });
    const user = await prisma.user.findUnique({ where: { id: actorId }, select: { email: true, profile: { select: { showInCommunityDirectory: true } } } });
    directoryOptIn = user?.profile?.showInCommunityDirectory ?? false;
    invited = Boolean(await prisma.communityInvitation.findFirst({
      where: { communityId, status: InvitationStatus.PENDING, expiresAt: { gt: new Date() }, OR: [
        { inviteeUserId: actorId }, ...(user?.email ? [{ inviteeEmail: user.email.toLowerCase() }] : []),
      ] }, select: { id: true },
    }));
    canManage = await hasPermission(communityId, actorId, "community:update");
  }
  if (community.visibility !== CommunityVisibility.PUBLIC && membership?.status !== MembershipStatus.ACTIVE && !invited) {
    throw new AppError(404, "COMMUNITY_NOT_FOUND", "This community could not be found.");
  }
  return {
    ...community,
    membership: membership ? { status: membership.status, role: membership.role?.name ?? "MEMBER" } : null,
    application,
    invited,
    canManage,
    directoryOptIn,
  };
}

export async function updateCommunity(actorId: string, communityId: string, input: Partial<CommunityInput>) {
  await requireCommunityPermission(communityId, actorId, "community:update");
  if (input.categoryId && !(await prisma.communityCategory.findUnique({ where: { id: input.categoryId }, select: { id: true } }))) {
    throw new AppError(400, "COMMUNITY_CATEGORY_NOT_FOUND", "Choose an available community category.");
  }
  const data: Prisma.CommunityUpdateInput = {
    ...(input.name !== undefined ? { name: input.name } : {}),
    ...(input.description !== undefined ? { description: input.description } : {}),
    ...(input.categoryId !== undefined ? { category: { connect: { id: input.categoryId } } } : {}),
    ...(input.location !== undefined ? { location: input.location || null } : {}),
    ...(input.coverImageKey !== undefined ? { coverImageKey: input.coverImageKey || null } : {}),
    ...(input.visibility !== undefined ? { visibility: input.visibility } : {}),
    ...(input.directoryVisibility !== undefined ? { directoryVisibility: input.directoryVisibility } : {}),
    ...(input.requiresApproval !== undefined ? { requiresApproval: input.requiresApproval } : {}),
  };
  return prisma.$transaction(async (tx) => {
    const result = await tx.community.update({ where: { id: communityId }, data, include: communitySelection() });
    await audit(tx, actorId, "community.updated", communityId, { fields: Object.keys(input) });
    return result;
  });
}

export async function archiveCommunity(actorId: string, communityId: string) {
  await requireCommunityPermission(communityId, actorId, "community:archive");
  return prisma.$transaction(async (tx) => {
    const result = await tx.community.update({ where: { id: communityId }, data: { status: CommunityStatus.ARCHIVED, deletedAt: new Date() } });
    await audit(tx, actorId, "community.archived", communityId);
    return result;
  });
}

export async function myCommunities(actorId: string) {
  const profile = await prisma.user.findUnique({ where: { id: actorId }, select: { email: true } });
  const [memberships, applications, invitations] = await Promise.all([
    prisma.communityMembership.findMany({ where: { userId: actorId, status: MembershipStatus.ACTIVE }, include: { community: { include: communitySelection() }, role: true }, orderBy: { joinedAt: "desc" } }),
    prisma.membershipApplication.findMany({ where: { applicantId: actorId }, include: { community: { include: communitySelection() } }, orderBy: { createdAt: "desc" }, take: 30 }),
    prisma.communityInvitation.findMany({ where: { status: InvitationStatus.PENDING, expiresAt: { gt: new Date() }, OR: [
      { inviteeUserId: actorId }, ...(profile?.email ? [{ inviteeEmail: profile.email.toLowerCase() }] : []),
    ] }, include: { community: { include: communitySelection() }, inviter: { select: { profile: { select: { displayName: true } } } }, }, orderBy: { createdAt: "desc" } }),
  ]);
  return { memberships, applications, invitations };
}

export async function applyToCommunity(actorId: string, communityId: string, answers?: string) {
  const community = await prisma.community.findFirst({ where: { id: communityId, status: CommunityStatus.ACTIVE, deletedAt: null } });
  if (!community) throw new AppError(404, "COMMUNITY_NOT_FOUND", "This community could not be found.");
  if (community.visibility === CommunityVisibility.INVITE_ONLY) throw new AppError(403, "INVITATION_REQUIRED", "This community accepts members by invitation.");
  return prisma.$transaction(async (tx) => {
    const [active, pending] = await Promise.all([
      tx.communityMembership.findUnique({ where: { communityId_userId: { communityId, userId: actorId } } }),
      tx.membershipApplication.findFirst({ where: { communityId, applicantId: actorId, status: ApplicationStatus.PENDING } }),
    ]);
    if (active?.status === MembershipStatus.ACTIVE) throw new AppError(409, "ALREADY_A_MEMBER", "You already belong to this community.");
    if (pending) throw new AppError(409, "APPLICATION_ALREADY_PENDING", "You already have a pending application.");
    const automatic = !community.requiresApproval;
    const application = await tx.membershipApplication.create({
      data: {
        communityId, applicantId: actorId,
        status: automatic ? ApplicationStatus.APPROVED : ApplicationStatus.PENDING,
        answers: answers ? { message: answers } : Prisma.JsonNull,
        ...(automatic ? { reviewedById: actorId, reviewedAt: new Date() } : {}),
      },
    });
    if (automatic) {
      const memberRole = await tx.communityRole.upsert({
        where: { communityId_name: { communityId, name: "MEMBER" } },
        update: {}, create: { communityId, name: "MEMBER", isSystem: true }, select: { id: true },
      });
      const membership = active
        ? await tx.communityMembership.update({ where: { id: active.id }, data: { status: MembershipStatus.ACTIVE, roleId: memberRole.id, joinedAt: new Date(), endedAt: null } })
        : await tx.communityMembership.create({ data: { communityId, userId: actorId, roleId: memberRole.id, status: MembershipStatus.ACTIVE, joinedAt: new Date() } });
      await history(tx, { communityId, userId: actorId, membershipId: membership.id, actorId, ...(active ? { fromStatus: active.status } : {}), toStatus: MembershipStatus.ACTIVE, reason: "Application approved automatically by community settings" });
    }
    await audit(tx, actorId, "membership.application.submitted", communityId, { applicationId: application.id, automatic });
    return { application, membershipStatus: automatic ? MembershipStatus.ACTIVE : MembershipStatus.PENDING };
  });
}

export async function withdrawApplication(actorId: string, applicationId: string) {
  const application = await prisma.membershipApplication.findUnique({ where: { id: applicationId } });
  if (!application || application.applicantId !== actorId || application.status !== ApplicationStatus.PENDING) {
    throw new AppError(404, "APPLICATION_NOT_FOUND", "A pending application could not be found.");
  }
  return prisma.$transaction(async (tx) => {
    const result = await tx.membershipApplication.update({ where: { id: applicationId }, data: { status: ApplicationStatus.WITHDRAWN } });
    await audit(tx, actorId, "membership.application.withdrawn", application.communityId, { applicationId });
    return result;
  });
}

export async function listApplications(actorId: string, communityId: string) {
  await requireCommunityPermission(communityId, actorId, "membership:review");
  return prisma.membershipApplication.findMany({
    where: { communityId, status: ApplicationStatus.PENDING },
    include: { applicant: { select: { id: true, profile: { select: { displayName: true } } } } },
    orderBy: { createdAt: "asc" },
  });
}

export async function reviewApplication(actorId: string, communityId: string, applicationId: string, decision: "APPROVED" | "REJECTED", reason?: string) {
  await requireCommunityPermission(communityId, actorId, "membership:review");
  return prisma.$transaction(async (tx) => {
    const application = await tx.membershipApplication.findFirst({ where: { id: applicationId, communityId, status: ApplicationStatus.PENDING } });
    if (!application) throw new AppError(404, "APPLICATION_NOT_FOUND", "A pending application could not be found.");
    const status = decision === "APPROVED" ? ApplicationStatus.APPROVED : ApplicationStatus.REJECTED;
    const updated = await tx.membershipApplication.update({ where: { id: applicationId }, data: { status, reviewedById: actorId, reviewedAt: new Date() } });
    if (decision === "APPROVED") {
      const role = await tx.communityRole.upsert({ where: { communityId_name: { communityId, name: "MEMBER" } }, update: {}, create: { communityId, name: "MEMBER", isSystem: true }, select: { id: true } });
      const existing = await tx.communityMembership.findUnique({ where: { communityId_userId: { communityId, userId: application.applicantId } } });
      const membership = existing
        ? await tx.communityMembership.update({ where: { id: existing.id }, data: { status: MembershipStatus.ACTIVE, roleId: role.id, joinedAt: new Date(), endedAt: null } })
        : await tx.communityMembership.create({ data: { communityId, userId: application.applicantId, roleId: role.id, status: MembershipStatus.ACTIVE, joinedAt: new Date() } });
      await history(tx, { communityId, userId: application.applicantId, membershipId: membership.id, actorId, ...(existing ? { fromStatus: existing.status } : {}), toStatus: MembershipStatus.ACTIVE, reason: "Membership application approved" });
    }
    await audit(tx, actorId, `membership.application.${decision.toLowerCase()}`, communityId, { applicationId, ...(reason ? { reason } : {}) });
    return updated;
  });
}

export async function inviteToCommunity(actorId: string, communityId: string, email: string) {
  await requireCommunityPermission(communityId, actorId, "membership:invite");
  const normalizedEmail = email.trim().toLowerCase();
  const [target, existing] = await Promise.all([
    prisma.user.findUnique({ where: { email: normalizedEmail }, select: { id: true } }),
    prisma.communityInvitation.findFirst({ where: { communityId, inviteeEmail: normalizedEmail, status: InvitationStatus.PENDING, expiresAt: { gt: new Date() } } }),
  ]);
  if (existing) throw new AppError(409, "INVITATION_ALREADY_PENDING", "An invitation is already pending for that address.");
  if (target?.id === actorId) throw new AppError(400, "CANNOT_INVITE_SELF", "You cannot invite your own account.");
  if (target && await prisma.communityMembership.findFirst({ where: { communityId, userId: target.id, status: MembershipStatus.ACTIVE } })) {
    throw new AppError(409, "ALREADY_A_MEMBER", "This account already belongs to the community.");
  }
  const invitation = await prisma.$transaction(async (tx) => {
    const result = await tx.communityInvitation.create({ data: {
      communityId,
      inviteeEmail: normalizedEmail,
      inviteeUserId: target?.id ?? null,
      inviterId: actorId,
      tokenHash: createHash("sha256").update(randomBytes(32)).digest("hex"),
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    } });
    await audit(tx, actorId, "membership.invitation.created", communityId, { invitationId: result.id });
    return result;
  });
  return { id: invitation.id, email: invitation.inviteeEmail, expiresAt: invitation.expiresAt, delivery: "in_app" as const };
}

export async function respondToInvitation(actorId: string, invitationId: string, decision: "ACCEPTED" | "DECLINED") {
  const [invitation, user] = await Promise.all([
    prisma.communityInvitation.findUnique({ where: { id: invitationId }, include: { community: true } }),
    prisma.user.findUnique({ where: { id: actorId }, select: { email: true } }),
  ]);
  if (!invitation || invitation.status !== InvitationStatus.PENDING || invitation.expiresAt <= new Date() ||
      (invitation.inviteeUserId !== actorId && invitation.inviteeEmail?.toLowerCase() !== user?.email?.toLowerCase())) {
    throw new AppError(404, "INVITATION_NOT_FOUND", "A current invitation for your account could not be found.");
  }
  return prisma.$transaction(async (tx) => {
    const updated = await tx.communityInvitation.update({ where: { id: invitationId }, data: { status: decision, ...(decision === "ACCEPTED" ? { acceptedAt: new Date() } : {}) } });
    if (decision === "ACCEPTED") {
      const role = await tx.communityRole.upsert({ where: { communityId_name: { communityId: invitation.communityId, name: "MEMBER" } }, update: {}, create: { communityId: invitation.communityId, name: "MEMBER", isSystem: true }, select: { id: true } });
      const existing = await tx.communityMembership.findUnique({ where: { communityId_userId: { communityId: invitation.communityId, userId: actorId } } });
      const membership = existing
        ? await tx.communityMembership.update({ where: { id: existing.id }, data: { roleId: role.id, status: MembershipStatus.ACTIVE, joinedAt: new Date(), endedAt: null } })
        : await tx.communityMembership.create({ data: { communityId: invitation.communityId, userId: actorId, roleId: role.id, status: MembershipStatus.ACTIVE, joinedAt: new Date() } });
      await history(tx, { communityId: invitation.communityId, userId: actorId, membershipId: membership.id, actorId, ...(existing ? { fromStatus: existing.status } : {}), toStatus: MembershipStatus.ACTIVE, reason: "Invitation accepted" });
    }
    await audit(tx, actorId, `membership.invitation.${decision.toLowerCase()}`, invitation.communityId, { invitationId });
    return updated;
  });
}

export async function leaveCommunity(actorId: string, communityId: string) {
  const membership = await prisma.communityMembership.findUnique({ where: { communityId_userId: { communityId, userId: actorId } }, include: { role: true } });
  if (!membership || membership.status !== MembershipStatus.ACTIVE) throw new AppError(404, "ACTIVE_MEMBERSHIP_NOT_FOUND", "You are not an active member of this community.");
  if (membership.role?.name === "OWNER") throw new AppError(409, "OWNER_TRANSFER_REQUIRED", "Transfer community ownership before leaving.");
  return prisma.$transaction(async (tx) => {
    const updated = await tx.communityMembership.update({ where: { id: membership.id }, data: { status: MembershipStatus.LEFT, endedAt: new Date() } });
    await history(tx, { communityId, userId: actorId, membershipId: membership.id, actorId, fromStatus: MembershipStatus.ACTIVE, toStatus: MembershipStatus.LEFT });
    await audit(tx, actorId, "membership.left", communityId);
    return updated;
  });
}

export async function manageMember(actorId: string, communityId: string, targetUserId: string, input: { action: "SUSPEND" | "REMOVE" | "RESTORE" | "SET_ROLE"; role?: "ADMINISTRATOR" | "MODERATOR" | "MEMBER"; reason?: string }) {
  const permission = input.action === "SET_ROLE" ? "membership:roles:manage" : "membership:manage";
  await requireCommunityPermission(communityId, actorId, permission);
  if (actorId === targetUserId) throw new AppError(409, "CANNOT_MANAGE_SELF", "Use the ownership transfer or leave process to change your own membership.");
  return prisma.$transaction(async (tx) => {
    const target = await tx.communityMembership.findUnique({ where: { communityId_userId: { communityId, userId: targetUserId } }, include: { role: true } });
    if (!target || target.role?.name === "OWNER") throw new AppError(404, "MANAGEABLE_MEMBER_NOT_FOUND", "A manageable community member could not be found.");
    if (input.action === "SET_ROLE") {
      if (!input.role) throw new AppError(400, "ROLE_REQUIRED", "Choose a community role.");
      if (input.role === "ADMINISTRATOR") {
        const actor = await tx.communityMembership.findUnique({ where: { communityId_userId: { communityId, userId: actorId } }, include: { role: true } });
        if (actor?.role?.name !== "OWNER") throw new AppError(403, "OWNER_REQUIRED", "Only the community owner can appoint another administrator.");
      }
      const role = await tx.communityRole.findUnique({ where: { communityId_name: { communityId, name: input.role } } });
      if (!role) throw new AppError(400, "ROLE_NOT_FOUND", "That community role is not available.");
      const updated = await tx.communityMembership.update({ where: { id: target.id }, data: { roleId: role.id } });
      await audit(tx, actorId, "membership.role.changed", communityId, { targetUserId, fromRole: target.role?.name ?? "MEMBER", toRole: input.role });
      return updated;
    }
    if (input.action === "RESTORE" && target.status !== MembershipStatus.SUSPENDED) throw new AppError(409, "MEMBER_NOT_SUSPENDED", "Only a suspended member can be restored.");
    if (input.action !== "RESTORE" && target.status !== MembershipStatus.ACTIVE) throw new AppError(409, "MEMBER_NOT_ACTIVE", "Only an active member can be suspended or removed.");
    const status = input.action === "SUSPEND" ? MembershipStatus.SUSPENDED : input.action === "REMOVE" ? MembershipStatus.REMOVED : MembershipStatus.ACTIVE;
    const updated = await tx.communityMembership.update({ where: { id: target.id }, data: { status, endedAt: status === MembershipStatus.ACTIVE ? null : new Date() } });
    await history(tx, { communityId, userId: targetUserId, membershipId: target.id, actorId, fromStatus: target.status, toStatus: status, ...(input.reason ? { reason: input.reason } : {}) });
    await audit(tx, actorId, `membership.${input.action.toLowerCase()}`, communityId, { targetUserId, ...(input.reason ? { reason: input.reason } : {}) });
    return updated;
  });
}

export async function managedMembers(actorId: string, communityId: string) {
  await requireCommunityPermission(communityId, actorId, "membership:manage");
  return prisma.communityMembership.findMany({
    where: { communityId, status: { in: [MembershipStatus.ACTIVE, MembershipStatus.SUSPENDED] } },
    include: { role: { select: { name: true } }, user: { select: { id: true, profile: { select: { displayName: true } } } } },
    orderBy: { createdAt: "asc" },
  });
}

export async function communityDirectory(actorId: string | undefined, communityId: string) {
  const community = await prisma.community.findFirst({ where: { id: communityId, status: CommunityStatus.ACTIVE, deletedAt: null } });
  if (!community) throw new AppError(404, "COMMUNITY_NOT_FOUND", "This community could not be found.");
  const isMember = actorId ? Boolean(await activeMembership(communityId, actorId)) : false;
  const isManager = actorId ? await hasPermission(communityId, actorId, "membership:manage") : false;
  if (community.visibility !== CommunityVisibility.PUBLIC && !isMember) throw new AppError(404, "COMMUNITY_NOT_FOUND", "This community could not be found.");
  const allowed = community.directoryVisibility === "PUBLIC" && community.visibility === CommunityVisibility.PUBLIC
    ? true
    : community.directoryVisibility === "MEMBERS_ONLY" && isMember
      ? true
      : community.directoryVisibility === "ADMINS_ONLY" && isManager;
  if (!allowed) throw new AppError(403, "DIRECTORY_NOT_AVAILABLE", "The community directory is not available to your account.");
  return prisma.communityMembership.findMany({
    where: { communityId, status: MembershipStatus.ACTIVE, user: { profile: { is: { showInCommunityDirectory: true } } } },
    select: {
      user: { select: { id: true, profile: { select: { displayName: true, bio: true, location: true, avatarKey: true } } } },
      role: { select: { name: true } },
      joinedAt: true,
    },
    orderBy: { joinedAt: "asc" },
  });
}

export async function updateDirectoryPreference(actorId: string, visible: boolean) {
  await prisma.memberProfile.update({ where: { userId: actorId }, data: { showInCommunityDirectory: visible } });
  return { showInCommunityDirectory: visible };
}

export async function transferOwnership(actorId: string, communityId: string, targetUserId: string) {
  const community = await requireCommunityPermission(communityId, actorId, "membership:roles:manage");
  void community;
  return prisma.$transaction(async (tx) => {
    const [currentOwner, successor] = await Promise.all([
      tx.communityMembership.findUnique({ where: { communityId_userId: { communityId, userId: actorId } }, include: { role: true } }),
      tx.communityMembership.findUnique({ where: { communityId_userId: { communityId, userId: targetUserId } }, include: { role: true } }),
    ]);
    if (currentOwner?.role?.name !== "OWNER") throw new AppError(403, "OWNER_REQUIRED", "Only the current owner can transfer ownership.");
    if (!successor || successor.status !== MembershipStatus.ACTIVE || successor.role?.name === "OWNER") throw new AppError(400, "SUCCESSOR_MUST_BE_MEMBER", "Choose another active community member.");
    const ownerRole = await tx.communityRole.findUniqueOrThrow({ where: { communityId_name: { communityId, name: "OWNER" } } });
    const adminRole = await tx.communityRole.findUniqueOrThrow({ where: { communityId_name: { communityId, name: "ADMINISTRATOR" } } });
    await tx.communityMembership.update({ where: { id: successor.id }, data: { roleId: ownerRole.id } });
    await tx.communityMembership.update({ where: { id: currentOwner.id }, data: { roleId: adminRole.id } });
    await audit(tx, actorId, "community.ownership.transferred", communityId, { fromUserId: actorId, toUserId: targetUserId });
    return { ownerUserId: targetUserId };
  });
}

export async function listAnnouncements(actorId: string | undefined, communityId: string) {
  const community = await prisma.community.findFirst({ where: { id: communityId, deletedAt: null, status: { not: CommunityStatus.ARCHIVED } } });
  if (!community) throw new AppError(404, "COMMUNITY_NOT_FOUND", "This community could not be found.");
  if (community.visibility !== CommunityVisibility.PUBLIC) {
    if (!actorId || !(await activeMembership(communityId, actorId))) throw new AppError(404, "COMMUNITY_NOT_FOUND", "This community could not be found.");
  }
  return prisma.communityAnnouncement.findMany({
    where: { communityId, archivedAt: null },
    include: { author: { select: { profile: { select: { displayName: true } } } } },
    orderBy: { createdAt: "desc" },
  });
}

export async function createAnnouncement(actorId: string, communityId: string, input: { title: string; body: string }) {
  await requireCommunityPermission(communityId, actorId, "announcement:manage");
  return prisma.$transaction(async (tx) => {
    const result = await tx.communityAnnouncement.create({ data: { communityId, authorId: actorId, ...input } });
    await audit(tx, actorId, "community.announcement.created", communityId, { announcementId: result.id });
    return result;
  });
}

export async function updateAnnouncement(actorId: string, communityId: string, announcementId: string, input: { title?: string; body?: string; archive?: boolean }) {
  await requireCommunityPermission(communityId, actorId, "announcement:manage");
  return prisma.$transaction(async (tx) => {
    const announcement = await tx.communityAnnouncement.findFirst({ where: { id: announcementId, communityId } });
    if (!announcement) throw new AppError(404, "ANNOUNCEMENT_NOT_FOUND", "This announcement could not be found.");
    const result = await tx.communityAnnouncement.update({ where: { id: announcementId }, data: {
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.body !== undefined ? { body: input.body } : {}),
      ...(input.archive !== undefined ? { archivedAt: input.archive ? new Date() : null } : {}),
    } });
    await audit(tx, actorId, input.archive ? "community.announcement.archived" : "community.announcement.updated", communityId, { announcementId });
    return result;
  });
}
