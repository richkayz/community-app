import { Router, type RequestHandler } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { AppError } from "../../middleware/errors.js";
import { validateRequest } from "../../middleware/validate-request.js";
import { ACCESS_COOKIE, verifyAccessToken } from "../auth/auth.tokens.js";
import { requireAuth } from "../auth/require-auth.js";
import * as service from "./community.service.js";

const id = z.uuid();
const name = z.string().trim().min(3).max(120);
const communityBody = z.object({
  name,
  description: z.string().trim().min(20).max(4000),
  categoryId: id,
  location: z.string().trim().max(160).nullable().optional(),
  coverImageKey: z.string().trim().max(500).nullable().optional(),
  visibility: z.enum(["PUBLIC", "PRIVATE", "INVITE_ONLY"]),
  directoryVisibility: z.enum(["ADMINS_ONLY", "MEMBERS_ONLY", "PUBLIC"]),
  requiresApproval: z.boolean(),
});
const updateBody = communityBody.partial().refine((body) => Object.keys(body).length > 0, "Provide at least one field to update.");
const paramsId = z.object({ communityId: id });
const invitationParams = z.object({ invitationId: id });
const applicationParams = z.object({ communityId: id, applicationId: id });
const memberParams = z.object({ communityId: id, userId: id });
const announcementParams = z.object({ communityId: id, announcementId: id });
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: "draft-8", legacyHeaders: false });
const sensitiveLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 12, standardHeaders: "draft-8", legacyHeaders: false });
const optionalAuth: RequestHandler = async (request, response, next) => {
  const token = request.cookies?.[ACCESS_COOKIE];
  if (!token) return next();
  try {
    const auth = await verifyAccessToken(token);
    const { authenticateSession } = await import("../auth/auth.service.js");
    if (await authenticateSession(auth.userId, auth.sessionId)) response.locals.auth = auth;
    return next();
  } catch (error) {
    if (error instanceof AppError) return next(error);
    return next();
  }
};
const authId = (response: Parameters<RequestHandler>[1]) => response.locals.auth.userId as string;
const send = (response: Parameters<RequestHandler>[1], data: unknown, status = 200) => response.status(status).json({ data });
const validated = <T>(response: Parameters<RequestHandler>[1], key: "body" | "params" | "query") => response.locals.validatedRequest[key] as T;

export function createCommunityRouter() {
  const router = Router();
  router.get("/categories", async (_request, response) => send(response, await service.listCategories()));
  router.get("/", validateRequest({ query: z.object({ search: z.string().trim().max(120).optional(), categoryId: id.optional(), location: z.string().trim().max(160).optional() }) }), async (_request, response) => {
    const query = validated<{ search?: string; categoryId?: string; location?: string }>(response, "query");
    send(response, await service.discoverCommunities(query));
  });
  router.get("/mine", requireAuth, async (_request, response) => send(response, await service.myCommunities(authId(response))));
  router.patch("/me/directory-preference", requireAuth, validateRequest({ body: z.object({ visible: z.boolean() }) }), async (_request, response) => {
    send(response, await service.updateDirectoryPreference(authId(response), validated<{ visible: boolean }>(response, "body").visible));
  });
  router.post("/", requireAuth, sensitiveLimiter, validateRequest({ body: communityBody }), async (_request, response) => send(response, await service.createCommunity(authId(response), validated<z.infer<typeof communityBody>>(response, "body")), 201));
  router.get("/:communityId", optionalAuth, validateRequest({ params: paramsId }), async (_request, response) => send(response, await service.getCommunity(validated<{ communityId: string }>(response, "params").communityId, response.locals.auth?.userId)));
  router.patch("/:communityId", requireAuth, limiter, validateRequest({ params: paramsId, body: updateBody }), async (_request, response) => send(response, await service.updateCommunity(authId(response), validated<{ communityId: string }>(response, "params").communityId, validated<Partial<z.infer<typeof communityBody>>>(response, "body"))));
  router.post("/:communityId/archive", requireAuth, limiter, validateRequest({ params: paramsId }), async (_request, response) => send(response, await service.archiveCommunity(authId(response), validated<{ communityId: string }>(response, "params").communityId)));
  router.post("/:communityId/applications", requireAuth, sensitiveLimiter, validateRequest({ params: paramsId, body: z.object({ message: z.string().trim().max(2000).optional() }) }), async (_request, response) => send(response, await service.applyToCommunity(authId(response), validated<{ communityId: string }>(response, "params").communityId, validated<{ message?: string }>(response, "body").message), 201));
  router.delete("/applications/:applicationId", requireAuth, validateRequest({ params: z.object({ applicationId: id }) }), async (_request, response) => send(response, await service.withdrawApplication(authId(response), validated<{ applicationId: string }>(response, "params").applicationId)));
  router.get("/:communityId/applications", requireAuth, validateRequest({ params: paramsId }), async (_request, response) => send(response, await service.listApplications(authId(response), validated<{ communityId: string }>(response, "params").communityId)));
  router.patch("/:communityId/applications/:applicationId", requireAuth, limiter, validateRequest({ params: applicationParams, body: z.object({ decision: z.enum(["APPROVED", "REJECTED"]), reason: z.string().trim().max(500).optional() }) }), async (_request, response) => {
    const params = validated<{ communityId: string; applicationId: string }>(response, "params");
    const body = validated<{ decision: "APPROVED" | "REJECTED"; reason?: string }>(response, "body");
    send(response, await service.reviewApplication(authId(response), params.communityId, params.applicationId, body.decision, body.reason));
  });
  router.post("/:communityId/invitations", requireAuth, sensitiveLimiter, validateRequest({ params: paramsId, body: z.object({ email: z.email().trim().toLowerCase() }) }), async (_request, response) => send(response, await service.inviteToCommunity(authId(response), validated<{ communityId: string }>(response, "params").communityId, validated<{ email: string }>(response, "body").email), 201));
  router.post("/invitations/:invitationId/respond", requireAuth, sensitiveLimiter, validateRequest({ params: invitationParams, body: z.object({ decision: z.enum(["ACCEPTED", "DECLINED"]) }) }), async (_request, response) => send(response, await service.respondToInvitation(authId(response), validated<{ invitationId: string }>(response, "params").invitationId, validated<{ decision: "ACCEPTED" | "DECLINED" }>(response, "body").decision)));
  router.post("/:communityId/leave", requireAuth, limiter, validateRequest({ params: paramsId }), async (_request, response) => send(response, await service.leaveCommunity(authId(response), validated<{ communityId: string }>(response, "params").communityId)));
  router.get("/:communityId/members", requireAuth, validateRequest({ params: paramsId }), async (_request, response) => send(response, await service.managedMembers(authId(response), validated<{ communityId: string }>(response, "params").communityId)));
  router.patch("/:communityId/members/:userId", requireAuth, limiter, validateRequest({ params: memberParams, body: z.object({ action: z.enum(["SUSPEND", "REMOVE", "RESTORE", "SET_ROLE"]), role: z.enum(["ADMINISTRATOR", "MODERATOR", "MEMBER"]).optional(), reason: z.string().trim().max(500).optional() }) }), async (_request, response) => {
    const params = validated<{ communityId: string; userId: string }>(response, "params");
    send(response, await service.manageMember(authId(response), params.communityId, params.userId, validated<{ action: "SUSPEND" | "REMOVE" | "RESTORE" | "SET_ROLE"; role?: "ADMINISTRATOR" | "MODERATOR" | "MEMBER"; reason?: string }>(response, "body")));
  });
  router.post("/:communityId/ownership/transfer", requireAuth, sensitiveLimiter, validateRequest({ params: paramsId, body: z.object({ userId: id }) }), async (_request, response) => send(response, await service.transferOwnership(authId(response), validated<{ communityId: string }>(response, "params").communityId, validated<{ userId: string }>(response, "body").userId)));
  router.get("/:communityId/directory", optionalAuth, validateRequest({ params: paramsId }), async (_request, response) => send(response, await service.communityDirectory(response.locals.auth?.userId, validated<{ communityId: string }>(response, "params").communityId)));
  router.get("/:communityId/announcements", optionalAuth, validateRequest({ params: paramsId }), async (_request, response) => send(response, await service.listAnnouncements(response.locals.auth?.userId, validated<{ communityId: string }>(response, "params").communityId)));
  router.post("/:communityId/announcements", requireAuth, limiter, validateRequest({ params: paramsId, body: z.object({ title: z.string().trim().min(3).max(160), body: z.string().trim().min(1).max(10000) }) }), async (_request, response) => send(response, await service.createAnnouncement(authId(response), validated<{ communityId: string }>(response, "params").communityId, validated<{ title: string; body: string }>(response, "body")), 201));
  router.patch("/:communityId/announcements/:announcementId", requireAuth, limiter, validateRequest({ params: announcementParams, body: z.object({ title: z.string().trim().min(3).max(160).optional(), body: z.string().trim().min(1).max(10000).optional(), archive: z.boolean().optional() }).refine((body) => Object.keys(body).length > 0) }), async (_request, response) => {
    const params = validated<{ communityId: string; announcementId: string }>(response, "params");
    send(response, await service.updateAnnouncement(authId(response), params.communityId, params.announcementId, validated<{ title?: string; body?: string; archive?: boolean }>(response, "body")));
  });
  return router;
}
