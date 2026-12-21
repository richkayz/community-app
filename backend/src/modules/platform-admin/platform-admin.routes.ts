import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../auth/require-auth.js";
import { requirePlatformAdmin, requireSuperAdmin } from "./platform-admin.auth.js";
import * as service from "./platform-admin.service.js";
import { validateRequest } from "../../middleware/validate-request.js";

const id = z.uuid();
const actor = (response: Parameters<import("express").RequestHandler>[1]) => response.locals.auth.userId as string;
const body = <T>(response: Parameters<import("express").RequestHandler>[1]) => response.locals.validatedRequest?.body as T;
const query = (response: Parameters<import("express").RequestHandler>[1]) => response.locals.validatedRequest?.query as { search?: string } | undefined;
const reply = (response: Parameters<import("express").RequestHandler>[1], data: unknown, status = 200) => response.status(status).json({ data });

export function createPlatformAdminRouter() {
  const router = Router();
  router.use(requireAuth, requirePlatformAdmin);
  router.get("/overview", async (_request, response) => reply(response, await service.overview()));
  router.get("/members", validateRequest({ query: z.object({ search: z.string().trim().max(160).optional() }) }), async (_request, response) => reply(response, await service.listMembers(query(response)?.search ?? "")));
  router.get("/members/:userId", validateRequest({ params: z.object({ userId: id }) }), async (_request, response) => reply(response, await service.memberDetail(response.locals.validatedRequest?.params.userId as string)));
  router.patch("/members/:userId/status", validateRequest({ params: z.object({ userId: id }), body: z.object({ status: z.enum(["ACTIVE", "SUSPENDED", "CLOSED"]), reason: z.string().trim().min(3).max(1000) }) }), async (_request, response) => {
    const params = response.locals.validatedRequest?.params as { userId: string };
    const input = body<{ status: "ACTIVE" | "SUSPENDED" | "CLOSED"; reason: string }>(response);
    reply(response, await service.changeMemberStatus(actor(response), params.userId, input.status, input.reason));
  });
  router.post("/members/:userId/roles", requireSuperAdmin, validateRequest({ params: z.object({ userId: id }), body: z.object({ role: z.enum(["SUPER_ADMIN", "PLATFORM_ADMIN"]) }) }), async (_request, response) => reply(response, await service.assignRole(actor(response), response.locals.validatedRequest?.params.userId as string, body<{ role: "SUPER_ADMIN" | "PLATFORM_ADMIN" }>(response).role), 201));
  router.delete("/members/:userId/roles/:role", requireSuperAdmin, validateRequest({ params: z.object({ userId: id, role: z.enum(["SUPER_ADMIN", "PLATFORM_ADMIN"]) }) }), async (_request, response) => { const params = response.locals.validatedRequest?.params as { userId: string; role: "SUPER_ADMIN" | "PLATFORM_ADMIN" }; reply(response, await service.revokeRole(actor(response), params.userId, params.role)); });
  router.get("/communities", validateRequest({ query: z.object({ search: z.string().trim().max(160).optional() }) }), async (_request, response) => reply(response, await service.listCommunities(query(response)?.search ?? "")));
  router.patch("/communities/:communityId/status", requireSuperAdmin, validateRequest({ params: z.object({ communityId: id }), body: z.object({ status: z.enum(["ACTIVE", "PAUSED", "ARCHIVED"]) }) }), async (_request, response) => reply(response, await service.changeCommunityStatus(actor(response), (response.locals.validatedRequest?.params as { communityId: string }).communityId, body<{ status: "ACTIVE" | "PAUSED" | "ARCHIVED" }>(response).status)));
  router.get("/opportunities", validateRequest({ query: z.object({ search: z.string().trim().max(160).optional() }) }), async (_request, response) => reply(response, await service.listOpportunities(query(response)?.search ?? "")));
  router.patch("/opportunities/:opportunityId/moderation", requireSuperAdmin, validateRequest({ params: z.object({ opportunityId: id }), body: z.object({ decision: z.enum(["APPROVED", "REJECTED", "PAUSED", "CLOSED"]), note: z.string().trim().min(3).max(1000) }) }), async (_request, response) => { const params = response.locals.validatedRequest?.params as { opportunityId: string }; const input = body<{ decision: "APPROVED" | "REJECTED" | "PAUSED" | "CLOSED"; note: string }>(response); reply(response, await service.moderateOpportunity(actor(response), params.opportunityId, input.decision, input.note)); });
  router.get("/reports", async (_request, response) => reply(response, await service.listReports()));
  router.patch("/reports/:reportId", validateRequest({ params: z.object({ reportId: id }), body: z.object({ decision: z.enum(["ACTIONED", "DISMISSED"]), notes: z.string().trim().min(3).max(2000) }) }), async (_request, response) => { const params = response.locals.validatedRequest?.params as { reportId: string }; const input = body<{ decision: "ACTIONED" | "DISMISSED"; notes: string }>(response); reply(response, await service.reviewReport(actor(response), params.reportId, input.decision, input.notes)); });
  router.get("/audit", requireSuperAdmin, async (_request, response) => reply(response, await service.listAudit()));
  router.get("/verifications", async (_request, response) => reply(response, await service.listVerifications()));
  router.patch("/verifications/:verificationId", validateRequest({ params: z.object({ verificationId: id }), body: z.object({ decision: z.enum(["VERIFIED", "REJECTED"]) }) }), async (_request, response) => reply(response, await service.reviewVerification(actor(response), (response.locals.validatedRequest?.params as { verificationId: string }).verificationId, body<{ decision: "VERIFIED" | "REJECTED" }>(response).decision)));
  router.get("/configuration", requireSuperAdmin, async (_request, response) => reply(response, await service.platformConfiguration()));
  router.post("/configuration/community-categories", requireSuperAdmin, validateRequest({ body: z.object({ name: z.string().trim().min(2).max(100) }) }), async (_request, response) => reply(response, await service.createCommunityCategory(actor(response), body<{ name: string }>(response).name), 201));
  router.post("/configuration/opportunity-categories", requireSuperAdmin, validateRequest({ body: z.object({ key: z.string().trim().min(2).max(80).regex(/^[a-z0-9-]+$/), label: z.string().trim().min(2).max(120), type: z.enum(["EMPLOYMENT", "INTERNSHIP", "TRAINING", "BUSINESS", "VOLUNTEERING", "SCHOLARSHIP", "REFERRAL"]) }) }), async (_request, response) => reply(response, await service.createOpportunityCategory(actor(response), body<{ key: string; label: string; type: "EMPLOYMENT" | "INTERNSHIP" | "TRAINING" | "BUSINESS" | "VOLUNTEERING" | "SCHOLARSHIP" | "REFERRAL" }>(response).key, body<{ key: string; label: string; type: "EMPLOYMENT" | "INTERNSHIP" | "TRAINING" | "BUSINESS" | "VOLUNTEERING" | "SCHOLARSHIP" | "REFERRAL" }>(response).label, body<{ key: string; label: string; type: "EMPLOYMENT" | "INTERNSHIP" | "TRAINING" | "BUSINESS" | "VOLUNTEERING" | "SCHOLARSHIP" | "REFERRAL" }>(response).type), 201));
  router.put("/configuration/settings/:key", requireSuperAdmin, validateRequest({ params: z.object({ key: z.enum(["features.communities", "features.opportunities", "homepage.announcement"]) }), body: z.object({ value: z.unknown() }) }), async (_request, response) => { const params = response.locals.validatedRequest?.params as { key: string }; const input = body<{ value: unknown }>(response); reply(response, await service.updateSetting(actor(response), params.key, input.value as import("../../../generated/prisma/client.js").Prisma.InputJsonValue)); });
  return router;
}
