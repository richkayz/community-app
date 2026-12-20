import { Router, type RequestHandler } from "express";
import { rateLimit } from "express-rate-limit";
import { OpportunityApplicationStatus } from "../../../generated/prisma/client.js";
import { z } from "zod";
import { AppError } from "../../middleware/errors.js";
import { validateRequest } from "../../middleware/validate-request.js";
import { ACCESS_COOKIE, verifyAccessToken } from "../auth/auth.tokens.js";
import { authenticateSession } from "../auth/auth.service.js";
import { requireAuth } from "../auth/require-auth.js";
import * as service from "./opportunity.service.js";

const id = z.uuid();
const opportunityFields = z.object({
  title: z.string().trim().min(5).max(180), categoryId: id,
  description: z.string().trim().min(40).max(6000), organisationName: z.string().trim().min(2).max(180),
  location: z.string().trim().max(180).nullable().optional(),
  workArrangement: z.enum(["REMOTE", "HYBRID", "ON_SITE"]),
  qualifications: z.string().trim().max(4000).nullable().optional(), skills: z.string().trim().max(1200).nullable().optional(),
  experienceLevel: z.enum(["ANY", "ENTRY", "MID", "SENIOR", "EXECUTIVE"]),
  compensation: z.string().trim().max(300).nullable().optional(), applicationInstructions: z.string().trim().max(3000).nullable().optional(),
  applicationMethod: z.enum(["INTERNAL", "EXTERNAL"]), applicationUrl: z.url().max(2048).refine((value) => ["http:", "https:"].includes(new URL(value).protocol), "Use an HTTP or HTTPS application URL.").nullable().optional(),
  closesAt: z.iso.datetime({ offset: true }).nullable().optional(), contactEmail: z.email().trim().toLowerCase().nullable().optional(),
  contactVisibility: z.enum(["PRIVATE", "APPLICANTS_ONLY", "PUBLIC"]), communityId: id.nullable().optional(),
});
const opportunityBody = opportunityFields.refine((body) => body.applicationMethod !== "EXTERNAL" || Boolean(body.applicationUrl), { path: ["applicationUrl"], message: "Provide an external application URL." });
const updateBody = opportunityFields.partial().refine((body) => Object.keys(body).length > 0, "Provide at least one field to update.");
const params = z.object({ opportunityId: id });
const appParams = z.object({ opportunityId: id, applicationId: id });
const optionalAuth: RequestHandler = async (request, response, next) => {
  const token = request.cookies?.[ACCESS_COOKIE];
  if (!token) return next();
  try {
    const context = await verifyAccessToken(token);
    if (await authenticateSession(context.userId, context.sessionId)) response.locals.auth = context;
    return next();
  } catch { return next(); }
};
const actorId = (response: Parameters<RequestHandler>[1]) => response.locals.auth.userId as string;
const send = (response: Parameters<RequestHandler>[1], data: unknown, status = 200) => response.status(status).json({ data });
const valid = <T>(response: Parameters<RequestHandler>[1], key: "body" | "params" | "query") => response.locals.validatedRequest[key] as T;
const pageQuery = z.object({ page: z.coerce.number().int().min(1).max(10000).default(1), pageSize: z.coerce.number().int().min(1).max(50).default(12) });

export function createOpportunityRouter(moderatorIds: string[] = [], limits: { regularLimit?: number; sensitiveLimit?: number } = {}) {
  const router = Router();
  const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: limits.regularLimit ?? 30, standardHeaders: "draft-8", legacyHeaders: false });
  const sensitiveLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: limits.sensitiveLimit ?? 12, standardHeaders: "draft-8", legacyHeaders: false });
  router.get("/categories", async (_request, response) => send(response, await service.listCategories()));
  router.get("/", optionalAuth, validateRequest({ query: pageQuery.extend({ search: z.string().trim().max(160).optional(), categoryId: id.optional(), location: z.string().trim().max(180).optional(), workArrangement: z.enum(["REMOTE", "HYBRID", "ON_SITE"]).optional(), experienceLevel: z.enum(["ANY", "ENTRY", "MID", "SENIOR", "EXECUTIVE"]).optional(), closingFrom: z.iso.datetime({ offset: true }).optional(), closingTo: z.iso.datetime({ offset: true }).optional() }) }), async (_request, response) => send(response, await service.discoverOpportunities(valid<service.OpportunityFilters>(response, "query"), response.locals.auth?.userId)));
  router.get("/mine", requireAuth, async (_request, response) => send(response, await service.listOwnOpportunities(actorId(response))));
  router.get("/saved", requireAuth, validateRequest({ query: pageQuery }), async (_request, response) => { const query = valid<{ page: number; pageSize: number }>(response, "query"); send(response, await service.savedOpportunities(actorId(response), query.page, query.pageSize)); });
  router.get("/applications/mine", requireAuth, async (_request, response) => send(response, await service.listMyApplications(actorId(response))));
  router.get("/moderation/pending", requireAuth, async (_request, response) => send(response, await service.pendingModeration(actorId(response), moderatorIds)));
  router.get("/moderation/reports", requireAuth, async (_request, response) => send(response, await service.listOpportunityReports(actorId(response), moderatorIds)));
  router.patch("/moderation/reports/:reportId", requireAuth, sensitiveLimiter, validateRequest({ params: z.object({ reportId: id }), body: z.object({ decision: z.enum(["APPROVED", "DECLINED", "NEEDS_INFORMATION"]), notes: z.string().trim().max(3000).optional() }) }), async (_request, response) => { const body = valid<{ decision: "APPROVED" | "DECLINED" | "NEEDS_INFORMATION"; notes?: string }>(response, "body"); send(response, await service.reviewOpportunityReport(actorId(response), moderatorIds, valid<{ reportId: string }>(response, "params").reportId, body.decision, body.notes)); });
  router.get("/document-upload/status", requireAuth, async (_request, response) => send(response, { available: false, reason: "No secure document storage provider is configured." }));
  router.post("/", requireAuth, sensitiveLimiter, validateRequest({ body: opportunityBody }), async (_request, response) => send(response, await service.createOpportunity(actorId(response), valid<z.infer<typeof opportunityBody>>(response, "body")), 201));
  router.get("/:opportunityId", optionalAuth, validateRequest({ params }), async (_request, response) => send(response, await service.getOpportunity(valid<{ opportunityId: string }>(response, "params").opportunityId, response.locals.auth?.userId)));
  router.patch("/:opportunityId", requireAuth, limiter, validateRequest({ params, body: updateBody }), async (_request, response) => send(response, await service.updateOpportunity(actorId(response), valid<{ opportunityId: string }>(response, "params").opportunityId, valid<Partial<z.infer<typeof opportunityBody>>>(response, "body"))));
  router.post("/:opportunityId/publish", requireAuth, sensitiveLimiter, validateRequest({ params }), async (_request, response) => send(response, await service.publishOpportunity(actorId(response), valid<{ opportunityId: string }>(response, "params").opportunityId)));
  router.post("/:opportunityId/close", requireAuth, limiter, validateRequest({ params }), async (_request, response) => send(response, await service.closeOpportunity(actorId(response), valid<{ opportunityId: string }>(response, "params").opportunityId)));
  router.post("/:opportunityId/archive", requireAuth, limiter, validateRequest({ params }), async (_request, response) => send(response, await service.closeOpportunity(actorId(response), valid<{ opportunityId: string }>(response, "params").opportunityId, true)));
  router.patch("/:opportunityId/moderation", requireAuth, sensitiveLimiter, validateRequest({ params, body: z.object({ decision: z.enum(["APPROVED", "REJECTED"]), note: z.string().trim().max(1000).optional() }) }), async (_request, response) => { const body = valid<{ decision: "APPROVED" | "REJECTED"; note?: string }>(response, "body"); send(response, await service.moderateOpportunity(actorId(response), moderatorIds, valid<{ opportunityId: string }>(response, "params").opportunityId, body.decision, body.note)); });
  router.patch("/:opportunityId/organisation-verification", requireAuth, sensitiveLimiter, validateRequest({ params, body: z.object({ status: z.enum(["VERIFIED", "REJECTED", "PENDING"]), note: z.string().trim().max(1000).optional() }) }), async (_request, response) => { const body = valid<{ status: "VERIFIED" | "REJECTED" | "PENDING"; note?: string }>(response, "body"); send(response, await service.moderateOpportunity(actorId(response), moderatorIds, valid<{ opportunityId: string }>(response, "params").opportunityId, "REJECTED", body.note, body.status)); });
  router.post("/:opportunityId/save", requireAuth, limiter, validateRequest({ params }), async (_request, response) => send(response, await service.saveOpportunity(actorId(response), valid<{ opportunityId: string }>(response, "params").opportunityId, true)));
  router.delete("/:opportunityId/save", requireAuth, limiter, validateRequest({ params }), async (_request, response) => send(response, await service.saveOpportunity(actorId(response), valid<{ opportunityId: string }>(response, "params").opportunityId, false)));
  router.post("/:opportunityId/applications", requireAuth, sensitiveLimiter, validateRequest({ params, body: z.object({ message: z.string().trim().max(3000).optional() }) }), async (_request, response) => send(response, await service.applyToOpportunity(actorId(response), valid<{ opportunityId: string }>(response, "params").opportunityId, valid<{ message?: string }>(response, "body").message), 201));
  router.get("/:opportunityId/applications", requireAuth, validateRequest({ params }), async (_request, response) => send(response, await service.listApplications(actorId(response), valid<{ opportunityId: string }>(response, "params").opportunityId)));
  router.patch("/:opportunityId/applications/:applicationId", requireAuth, limiter, validateRequest({ params: appParams, body: z.object({ status: z.enum(["UNDER_REVIEW", "SHORTLISTED", "ACCEPTED", "REJECTED"]), note: z.string().trim().max(2000).optional() }) }), async (_request, response) => { const keys = valid<{ opportunityId: string; applicationId: string }>(response, "params"); const body = valid<{ status: OpportunityApplicationStatus; note?: string }>(response, "body"); send(response, await service.reviewApplication(actorId(response), keys.opportunityId, keys.applicationId, body.status, body.note)); });
  router.delete("/applications/:applicationId", requireAuth, limiter, validateRequest({ params: z.object({ applicationId: id }) }), async (_request, response) => send(response, await service.withdrawApplication(actorId(response), valid<{ applicationId: string }>(response, "params").applicationId)));
  router.post("/:opportunityId/report", requireAuth, sensitiveLimiter, validateRequest({ params, body: z.object({ category: z.string().trim().min(3).max(100), details: z.string().trim().min(10).max(3000) }) }), async (_request, response) => { const body = valid<{ category: string; details: string }>(response, "body"); send(response, await service.reportOpportunity(actorId(response), valid<{ opportunityId: string }>(response, "params").opportunityId, body.category, body.details), 201); });
  router.post("/:opportunityId/applications/:applicationId/documents", requireAuth, async (_request, _response, next) => next(new AppError(503, "DOCUMENT_STORAGE_NOT_CONFIGURED", "Secure CV upload is unavailable until a document storage provider is configured.")));
  return router;
}
