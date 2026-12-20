import { CommunityStatus, MembershipStatus, OpportunityApplicationMethod, OpportunityApplicationStatus, OpportunityApprovalStatus, OpportunityContactVisibility, OpportunityExperienceLevel, OpportunityStatus, OpportunityType, OpportunityWorkArrangement, OrganizationVerificationStatus, Prisma, ReportStatus, ReviewDecision } from "../../../generated/prisma/client.js";
import { AppError } from "../../middleware/errors.js";
import { prisma } from "../../infrastructure/database.js";

const categorySeed = [
  { key: "employment", label: "Employment and jobs", type: OpportunityType.EMPLOYMENT },
  { key: "internships", label: "Internships and graduate placements", type: OpportunityType.INTERNSHIP },
  { key: "training", label: "Training and professional development", type: OpportunityType.TRAINING },
  { key: "scholarships", label: "Scholarships and education", type: OpportunityType.SCHOLARSHIP },
  { key: "business", label: "Business and entrepreneurship", type: OpportunityType.BUSINESS },
  { key: "referrals", label: "Professional referrals", type: OpportunityType.REFERRAL },
] as const;

export interface OpportunityInput {
  title: string; categoryId: string; description: string; organisationName: string; location?: string | null | undefined;
  workArrangement: OpportunityWorkArrangement; qualifications?: string | null | undefined; skills?: string | null | undefined;
  experienceLevel: OpportunityExperienceLevel; compensation?: string | null | undefined; applicationInstructions?: string | null | undefined;
  applicationMethod: OpportunityApplicationMethod; applicationUrl?: string | null | undefined; closesAt?: string | null | undefined;
  contactEmail?: string | null | undefined; contactVisibility: OpportunityContactVisibility; communityId?: string | null | undefined;
}
export interface OpportunityFilters {
  search?: string; categoryId?: string; location?: string; workArrangement?: OpportunityWorkArrangement;
  experienceLevel?: OpportunityExperienceLevel; closingFrom?: string; closingTo?: string; page?: number; pageSize?: number;
}

function audit(tx: Prisma.TransactionClient, actorId: string, action: string, opportunityId: string, metadata?: Prisma.InputJsonValue) {
  return tx.auditLog.create({ data: { actorId, action, targetType: "OPPORTUNITY", targetId: opportunityId, ...(metadata ? { metadata } : {}) } });
}

export async function listCategories() {
  await Promise.all(categorySeed.map((category) => prisma.opportunityCategory.upsert({ where: { key: category.key }, update: { label: category.label, type: category.type }, create: category })));
  return prisma.opportunityCategory.findMany({ orderBy: { label: "asc" }, select: { id: true, key: true, label: true, type: true } });
}

async function closeExpiredOpportunities() {
  await prisma.opportunity.updateMany({
    where: { status: OpportunityStatus.OPEN, closesAt: { lte: new Date() } },
    data: { status: OpportunityStatus.CLOSED },
  });
}

export async function discoverOpportunities(filters: OpportunityFilters, actorId?: string) {
  await closeExpiredOpportunities();
  const page = filters.page ?? 1;
  const pageSize = filters.pageSize ?? 12;
  const where: Prisma.OpportunityWhereInput = {
    status: OpportunityStatus.OPEN,
    approvalStatus: OpportunityApprovalStatus.APPROVED,
    deletedAt: null,
    OR: [{ closesAt: null }, { closesAt: { gt: new Date() } }],
    ...(filters.categoryId ? { categoryId: filters.categoryId } : {}),
    ...(filters.workArrangement ? { workArrangement: filters.workArrangement } : {}),
    ...(filters.experienceLevel ? { experienceLevel: filters.experienceLevel } : {}),
    ...(filters.location ? { location: { contains: filters.location, mode: "insensitive" } } : {}),
    ...(filters.closingFrom || filters.closingTo ? { closesAt: { ...(filters.closingFrom ? { gte: new Date(filters.closingFrom) } : {}), ...(filters.closingTo ? { lte: new Date(filters.closingTo) } : {}) } } : {}),
    ...(filters.search ? { AND: [{ OR: [
      { title: { contains: filters.search, mode: "insensitive" } },
      { organisationName: { contains: filters.search, mode: "insensitive" } },
      { description: { contains: filters.search, mode: "insensitive" } },
      { skills: { contains: filters.search, mode: "insensitive" } },
    ] }] } : {}),
  };
  const [items, total] = await prisma.$transaction([
    prisma.opportunity.findMany({ where, include: { category: true }, orderBy: [{ closesAt: { sort: "asc", nulls: "last" } }, { createdAt: "desc" }], skip: (page - 1) * pageSize, take: pageSize }),
    prisma.opportunity.count({ where }),
  ]);
  const saved = actorId && items.length ? await prisma.savedOpportunity.findMany({ where: { userId: actorId, opportunityId: { in: items.map((item) => item.id) } }, select: { opportunityId: true } }) : [];
  const savedIds = new Set(saved.map((entry) => entry.opportunityId));
  return { items: items.map((item) => { const { contactEmail, moderationNote, reviewedById, ...publicFields } = item; void contactEmail; void moderationNote; void reviewedById; return { ...publicFields, isSaved: savedIds.has(item.id) }; }), pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) } };
}

async function requireOpportunity(opportunityId: string) {
  const opportunity = await prisma.opportunity.findFirst({ where: { id: opportunityId, deletedAt: null }, include: { category: true } });
  if (!opportunity) throw new AppError(404, "OPPORTUNITY_NOT_FOUND", "This opportunity could not be found.");
  return opportunity;
}

export async function getOpportunity(opportunityId: string, actorId?: string) {
  await closeExpiredOpportunities();
  const opportunity = await requireOpportunity(opportunityId);
  let application: { id: string; status: OpportunityApplicationStatus } | null = null;
  let isSaved = false;
  let mayViewContact: boolean;
  if (actorId) {
    application = await prisma.opportunityApplication.findUnique({ where: { opportunityId_applicantId: { opportunityId, applicantId: actorId } }, select: { id: true, status: true } });
    isSaved = Boolean(await prisma.savedOpportunity.findUnique({ where: { userId_opportunityId: { userId: actorId, opportunityId } }, select: { opportunityId: true } }));
    mayViewContact = opportunity.contactVisibility === OpportunityContactVisibility.PUBLIC || opportunity.publisherId === actorId || Boolean(application && opportunity.contactVisibility === OpportunityContactVisibility.APPLICANTS_ONLY);
  } else {
    mayViewContact = opportunity.contactVisibility === OpportunityContactVisibility.PUBLIC;
  }
  const published = opportunity.approvalStatus === OpportunityApprovalStatus.APPROVED && (opportunity.status === OpportunityStatus.OPEN || opportunity.status === OpportunityStatus.CLOSED);
  if (!published && opportunity.publisherId !== actorId) throw new AppError(404, "OPPORTUNITY_NOT_FOUND", "This opportunity could not be found.");
  const isOwner = opportunity.publisherId === actorId;
  const { contactEmail, moderationNote, reviewedById, ...publicFields } = opportunity;
  void reviewedById;
  return { ...publicFields, ...(isOwner ? { moderationNote } : {}), contactEmail: mayViewContact ? contactEmail : null, isSaved, application };
}

async function requireOwner(opportunityId: string, actorId: string) {
  const opportunity = await requireOpportunity(opportunityId);
  if (opportunity.publisherId !== actorId) throw new AppError(403, "OPPORTUNITY_OWNER_REQUIRED", "Only the opportunity publisher can perform this action.");
  return opportunity;
}

export async function createOpportunity(actorId: string, input: OpportunityInput) {
  const category = await prisma.opportunityCategory.findUnique({ where: { id: input.categoryId } });
  if (!category) throw new AppError(400, "OPPORTUNITY_CATEGORY_NOT_FOUND", "Choose an available opportunity category.");
  if (input.communityId) {
    const community = await prisma.community.findFirst({ where: { id: input.communityId, status: CommunityStatus.ACTIVE, deletedAt: null, memberships: { some: { userId: actorId, status: MembershipStatus.ACTIVE } } }, select: { id: true } });
    if (!community) throw new AppError(404, "COMMUNITY_MEMBERSHIP_REQUIRED", "Join the selected community before publishing an opportunity there.");
  }
  if (input.applicationMethod === OpportunityApplicationMethod.EXTERNAL && !input.applicationUrl) throw new AppError(400, "APPLICATION_URL_REQUIRED", "Provide an external application URL.");
  if (input.applicationMethod === OpportunityApplicationMethod.INTERNAL && input.applicationUrl) throw new AppError(400, "APPLICATION_METHOD_CONFLICT", "Internal applications cannot include an external application URL.");
  const result = await prisma.$transaction(async (tx) => {
    const opportunity = await tx.opportunity.create({ data: {
      publisherId: actorId, categoryId: category.id, communityId: input.communityId ?? null,
      title: input.title, description: input.description, type: category.type,
      organisationName: input.organisationName, location: input.location ?? null,
      workArrangement: input.workArrangement, qualifications: input.qualifications ?? null, skills: input.skills ?? null,
      experienceLevel: input.experienceLevel, compensation: input.compensation ?? null,
      applicationInstructions: input.applicationInstructions ?? null, applicationMethod: input.applicationMethod,
      applicationUrl: input.applicationUrl ?? null, closesAt: input.closesAt ? new Date(input.closesAt) : null,
      contactEmail: input.contactEmail ?? null, contactVisibility: input.contactVisibility,
      status: OpportunityStatus.DRAFT, approvalStatus: OpportunityApprovalStatus.NOT_SUBMITTED,
      organisationVerification: OrganizationVerificationStatus.UNVERIFIED,
    }, include: { category: true } });
    await audit(tx, actorId, "opportunity.created", opportunity.id, { categoryId: category.id });
    return opportunity;
  });
  return result;
}

export async function updateOpportunity(actorId: string, opportunityId: string, input: Partial<OpportunityInput>) {
  await requireOwner(opportunityId, actorId);
  const category = input.categoryId ? await prisma.opportunityCategory.findUnique({ where: { id: input.categoryId } }) : null;
  if (input.categoryId && !category) throw new AppError(400, "OPPORTUNITY_CATEGORY_NOT_FOUND", "Choose an available opportunity category.");
  if (input.applicationMethod === OpportunityApplicationMethod.EXTERNAL && input.applicationUrl === null) throw new AppError(400, "APPLICATION_URL_REQUIRED", "Provide an external application URL.");
  if (input.applicationMethod === OpportunityApplicationMethod.INTERNAL && input.applicationUrl) throw new AppError(400, "APPLICATION_METHOD_CONFLICT", "Internal applications cannot include an external application URL.");
  return prisma.$transaction(async (tx) => {
    const data: Prisma.OpportunityUpdateInput = {
      ...(input.categoryId && category ? { category: { connect: { id: category.id } }, type: category.type } : {}),
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.organisationName !== undefined ? { organisationName: input.organisationName } : {}),
      ...(input.location !== undefined ? { location: input.location } : {}),
      ...(input.workArrangement !== undefined ? { workArrangement: input.workArrangement } : {}),
      ...(input.qualifications !== undefined ? { qualifications: input.qualifications } : {}),
      ...(input.skills !== undefined ? { skills: input.skills } : {}),
      ...(input.experienceLevel !== undefined ? { experienceLevel: input.experienceLevel } : {}),
      ...(input.compensation !== undefined ? { compensation: input.compensation } : {}),
      ...(input.applicationInstructions !== undefined ? { applicationInstructions: input.applicationInstructions } : {}),
      ...(input.applicationMethod !== undefined ? { applicationMethod: input.applicationMethod } : {}),
      ...(input.applicationUrl !== undefined ? { applicationUrl: input.applicationUrl } : {}),
      ...(input.closesAt !== undefined ? { closesAt: input.closesAt ? new Date(input.closesAt) : null } : {}),
      ...(input.contactEmail !== undefined ? { contactEmail: input.contactEmail } : {}),
      ...(input.contactVisibility !== undefined ? { contactVisibility: input.contactVisibility } : {}),
      ...(input.communityId !== undefined ? { communityId: input.communityId } : {}),
      status: OpportunityStatus.DRAFT, approvalStatus: OpportunityApprovalStatus.NOT_SUBMITTED,
      reviewer: { disconnect: true }, reviewedAt: null, moderationNote: null,
    };
    const result = await tx.opportunity.update({ where: { id: opportunityId }, data, include: { category: true } });
    await audit(tx, actorId, "opportunity.updated", opportunityId, { fields: Object.keys(input) });
    return result;
  });
}

export async function publishOpportunity(actorId: string, opportunityId: string) {
  const opportunity = await requireOwner(opportunityId, actorId);
  if (opportunity.status === OpportunityStatus.ARCHIVED || opportunity.status === OpportunityStatus.CLOSED) throw new AppError(409, "OPPORTUNITY_CANNOT_PUBLISH", "Closed or archived opportunities cannot be published.");
  if (opportunity.closesAt && opportunity.closesAt <= new Date()) throw new AppError(400, "OPPORTUNITY_EXPIRED", "Choose a future closing date before publishing.");
  return prisma.$transaction(async (tx) => {
    const result = await tx.opportunity.update({ where: { id: opportunityId }, data: { status: OpportunityStatus.DRAFT, approvalStatus: OpportunityApprovalStatus.PENDING, reviewer: { disconnect: true }, reviewedAt: null, moderationNote: null } });
    await audit(tx, actorId, "opportunity.submitted_for_review", opportunityId);
    return result;
  });
}

export async function moderateOpportunity(actorId: string, moderatorIds: string[], opportunityId: string, decision: "APPROVED" | "REJECTED", note?: string, verification?: "VERIFIED" | "REJECTED" | "PENDING") {
  if (!moderatorIds.includes(actorId)) throw new AppError(403, "OPPORTUNITY_MODERATOR_REQUIRED", "You do not have opportunity moderation access.");
  const opportunity = await requireOpportunity(opportunityId);
  if (!verification && opportunity.approvalStatus !== OpportunityApprovalStatus.PENDING) throw new AppError(409, "OPPORTUNITY_NOT_PENDING", "This listing is not awaiting moderation.");
  return prisma.$transaction(async (tx) => {
    const result = await tx.opportunity.update({ where: { id: opportunityId }, data: {
      ...(verification ? { organisationVerification: verification } : { approvalStatus: decision === "APPROVED" ? OpportunityApprovalStatus.APPROVED : OpportunityApprovalStatus.REJECTED, status: decision === "APPROVED" ? OpportunityStatus.OPEN : OpportunityStatus.DRAFT, reviewer: { connect: { id: actorId } }, reviewedAt: new Date() }),
      moderationNote: note ?? null,
    }, include: { category: true } });
    await audit(tx, actorId, verification ? "opportunity.organisation_verification.updated" : `opportunity.${decision.toLowerCase()}`, opportunityId, { previousApprovalStatus: opportunity.approvalStatus, ...(note ? { note } : {}), ...(verification ? { verification } : {}) });
    return result;
  });
}

export async function pendingModeration(actorId: string, moderatorIds: string[]) {
  if (!moderatorIds.includes(actorId)) throw new AppError(403, "OPPORTUNITY_MODERATOR_REQUIRED", "You do not have opportunity moderation access.");
  return prisma.opportunity.findMany({ where: { approvalStatus: OpportunityApprovalStatus.PENDING, deletedAt: null }, include: { category: true, publisher: { select: { id: true, profile: { select: { displayName: true } } } } }, orderBy: { updatedAt: "asc" } });
}

export async function listOwnOpportunities(actorId: string) {
  await closeExpiredOpportunities();
  return prisma.opportunity.findMany({ where: { publisherId: actorId, deletedAt: null }, include: { category: true, _count: { select: { applications: true } } }, orderBy: { updatedAt: "desc" } });
}

export async function closeOpportunity(actorId: string, opportunityId: string, archive = false) {
  await requireOwner(opportunityId, actorId);
  return prisma.$transaction(async (tx) => {
    const status = archive ? OpportunityStatus.ARCHIVED : OpportunityStatus.CLOSED;
    const result = await tx.opportunity.update({ where: { id: opportunityId }, data: { status, ...(archive ? { deletedAt: new Date() } : {}) } });
    await audit(tx, actorId, archive ? "opportunity.archived" : "opportunity.closed", opportunityId);
    return result;
  });
}

export async function saveOpportunity(actorId: string, opportunityId: string, save: boolean) {
  const opportunity = await requireOpportunity(opportunityId);
  if (save && (opportunity.status !== OpportunityStatus.OPEN || opportunity.approvalStatus !== OpportunityApprovalStatus.APPROVED || (opportunity.closesAt && opportunity.closesAt <= new Date()))) throw new AppError(409, "OPPORTUNITY_NOT_OPEN", "Only open opportunities can be saved.");
  if (save) await prisma.savedOpportunity.upsert({ where: { userId_opportunityId: { userId: actorId, opportunityId } }, update: {}, create: { userId: actorId, opportunityId } });
  else await prisma.savedOpportunity.deleteMany({ where: { userId: actorId, opportunityId } });
  return { opportunityId, saved: save };
}

export async function savedOpportunities(actorId: string, page = 1, pageSize = 12) {
  await closeExpiredOpportunities();
  const where = { userId: actorId, opportunity: { status: OpportunityStatus.OPEN, approvalStatus: OpportunityApprovalStatus.APPROVED, deletedAt: null, OR: [{ closesAt: null }, { closesAt: { gt: new Date() } }] } };
  const [rows, total] = await prisma.$transaction([
    prisma.savedOpportunity.findMany({ where, include: { opportunity: { include: { category: true } } }, orderBy: { createdAt: "desc" }, skip: (page - 1) * pageSize, take: pageSize }),
    prisma.savedOpportunity.count({ where }),
  ]);
  return { items: rows.map(({ opportunity }) => ({ ...opportunity, contactEmail: undefined, isSaved: true })), pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) } };
}

export async function applyToOpportunity(actorId: string, opportunityId: string, message?: string) {
  const opportunity = await requireOpportunity(opportunityId);
  if (opportunity.publisherId === actorId) throw new AppError(409, "CANNOT_APPLY_TO_OWN_OPPORTUNITY", "You cannot apply to an opportunity you published.");
  if (opportunity.applicationMethod !== OpportunityApplicationMethod.INTERNAL) throw new AppError(409, "EXTERNAL_APPLICATION", "Apply using the external application link provided by the publisher.");
  if (opportunity.status !== OpportunityStatus.OPEN || opportunity.approvalStatus !== OpportunityApprovalStatus.APPROVED || (opportunity.closesAt && opportunity.closesAt <= new Date())) throw new AppError(409, "OPPORTUNITY_NOT_OPEN", "This opportunity is not currently accepting applications.");
  const existing = await prisma.opportunityApplication.findUnique({ where: { opportunityId_applicantId: { opportunityId, applicantId: actorId } } });
  if (existing && existing.status !== OpportunityApplicationStatus.WITHDRAWN) throw new AppError(409, "APPLICATION_ALREADY_EXISTS", "You already have an application for this opportunity.");
  try {
    return await prisma.$transaction(async (tx) => {
    const application = existing
      ? await tx.opportunityApplication.update({ where: { id: existing.id }, data: { status: OpportunityApplicationStatus.SUBMITTED, message: message ?? null, decisionNote: null, submittedAt: new Date() } })
      : await tx.opportunityApplication.create({ data: { opportunityId, applicantId: actorId, message: message ?? null } });
    await tx.notification.create({ data: { userId: opportunity.publisherId, kind: "OPPORTUNITY", title: "New opportunity application", body: "A CommunityLink member applied to your opportunity.", targetType: "OPPORTUNITY_APPLICATION", targetId: application.id } });
    await audit(tx, actorId, "opportunity.application.submitted", opportunityId, { applicationId: application.id });
      return application;
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw new AppError(409, "APPLICATION_ALREADY_EXISTS", "You already have an application for this opportunity.");
    throw error;
  }
}

export async function withdrawApplication(actorId: string, applicationId: string) {
  const application = await prisma.opportunityApplication.findUnique({ where: { id: applicationId } });
  if (!application || application.applicantId !== actorId) throw new AppError(404, "APPLICATION_NOT_FOUND", "This application could not be found.");
  const terminalStatuses: OpportunityApplicationStatus[] = [OpportunityApplicationStatus.ACCEPTED, OpportunityApplicationStatus.REJECTED, OpportunityApplicationStatus.WITHDRAWN];
  if (terminalStatuses.includes(application.status)) throw new AppError(409, "APPLICATION_CANNOT_WITHDRAW", "This application can no longer be withdrawn.");
  return prisma.$transaction(async (tx) => {
    const result = await tx.opportunityApplication.update({ where: { id: applicationId }, data: { status: OpportunityApplicationStatus.WITHDRAWN } });
    await audit(tx, actorId, "opportunity.application.withdrawn", application.opportunityId, { applicationId });
    return result;
  });
}

export async function listMyApplications(actorId: string) {
  const applications = await prisma.opportunityApplication.findMany({ where: { applicantId: actorId }, include: { opportunity: { include: { category: true } } }, orderBy: { submittedAt: "desc" } });
  return applications.map((application) => {
    const { contactEmail, moderationNote, reviewedById, ...opportunity } = application.opportunity;
    void moderationNote;
    void reviewedById;
    const mayViewContact = application.opportunity.contactVisibility === OpportunityContactVisibility.PUBLIC || application.opportunity.contactVisibility === OpportunityContactVisibility.APPLICANTS_ONLY;
    return { ...application, opportunity: { ...opportunity, contactEmail: mayViewContact ? contactEmail : null } };
  });
}

export async function listApplications(actorId: string, opportunityId: string) {
  await requireOwner(opportunityId, actorId);
  return prisma.opportunityApplication.findMany({ where: { opportunityId }, include: { applicant: { select: { id: true, profile: { select: { displayName: true } } } } }, orderBy: { submittedAt: "asc" } });
}

export async function reviewApplication(actorId: string, opportunityId: string, applicationId: string, status: OpportunityApplicationStatus, note?: string) {
  await requireOwner(opportunityId, actorId);
  const application = await prisma.opportunityApplication.findFirst({ where: { id: applicationId, opportunityId } });
  if (!application) throw new AppError(404, "APPLICATION_NOT_FOUND", "This application could not be found.");
  const terminalStatuses: OpportunityApplicationStatus[] = [OpportunityApplicationStatus.WITHDRAWN, OpportunityApplicationStatus.ACCEPTED, OpportunityApplicationStatus.REJECTED];
  if (terminalStatuses.includes(application.status)) throw new AppError(409, "APPLICATION_ALREADY_DECIDED", "This application is closed and cannot be changed.");
  return prisma.$transaction(async (tx) => {
    const updated = await tx.opportunityApplication.update({ where: { id: applicationId }, data: { status, decisionNote: note ?? null } });
    await tx.notification.create({ data: { userId: application.applicantId, kind: "OPPORTUNITY", title: "Application status updated", body: `Your application status changed to ${status.toLowerCase().replaceAll("_", " ")}.`, targetType: "OPPORTUNITY_APPLICATION", targetId: applicationId } });
    await audit(tx, actorId, "opportunity.application.status_changed", opportunityId, { applicationId, status });
    return updated;
  });
}

export async function reportOpportunity(actorId: string, opportunityId: string, category: string, details: string) {
  await requireOpportunity(opportunityId);
  const report = await prisma.memberReport.create({ data: { reporterId: actorId, targetType: "OPPORTUNITY", targetId: opportunityId, category, details } });
  await prisma.auditLog.create({ data: { actorId, action: "opportunity.reported", targetType: "OPPORTUNITY", targetId: opportunityId, metadata: { reportId: report.id } } });
  return { id: report.id, status: ReportStatus.OPEN };
}

export async function listOpportunityReports(actorId: string, moderatorIds: string[]) {
  if (!moderatorIds.includes(actorId)) throw new AppError(403, "OPPORTUNITY_MODERATOR_REQUIRED", "You do not have opportunity moderation access.");
  return prisma.memberReport.findMany({ where: { targetType: "OPPORTUNITY", status: { in: [ReportStatus.OPEN, ReportStatus.UNDER_REVIEW] } }, include: { reporter: { select: { id: true, profile: { select: { displayName: true } } } } }, orderBy: { createdAt: "asc" } });
}

export async function reviewOpportunityReport(actorId: string, moderatorIds: string[], reportId: string, decision: "APPROVED" | "DECLINED" | "NEEDS_INFORMATION", notes?: string) {
  if (!moderatorIds.includes(actorId)) throw new AppError(403, "OPPORTUNITY_MODERATOR_REQUIRED", "You do not have opportunity moderation access.");
  const report = await prisma.memberReport.findFirst({ where: { id: reportId, targetType: "OPPORTUNITY" } });
  if (!report) throw new AppError(404, "OPPORTUNITY_REPORT_NOT_FOUND", "This opportunity report could not be found.");
  const status = decision === "APPROVED" ? ReportStatus.ACTIONED : decision === "DECLINED" ? ReportStatus.DISMISSED : ReportStatus.UNDER_REVIEW;
  return prisma.$transaction(async (tx) => {
    const updated = await tx.memberReport.update({ where: { id: reportId }, data: { status } });
    await tx.moderationReview.create({ data: { reportId, reviewerId: actorId, decision: decision === "APPROVED" ? ReviewDecision.APPROVED : decision === "DECLINED" ? ReviewDecision.DECLINED : ReviewDecision.NEEDS_INFORMATION, notes: notes ?? null } });
    await audit(tx, actorId, "opportunity.report.reviewed", report.targetId, { reportId, decision });
    return updated;
  });
}

