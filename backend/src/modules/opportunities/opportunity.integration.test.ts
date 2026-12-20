import "dotenv/config";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";
import request from "supertest";
import type { AuthDeliveryProvider, DeliveryStatus, VerificationDeliveryMessage } from "../auth/auth.delivery.js";

process.env.NODE_ENV = "test";
process.env.AUTH_ACCESS_TOKEN_SECRET ??= randomBytes(48).toString("base64url");
const connection = process.env.DATABASE_URL;
if (!connection) throw new Error("Opportunity integration tests require the local DATABASE_URL.");
const connectionUrl = new URL(connection);
if (!new Set(["localhost", "127.0.0.1", "::1"]).has(connectionUrl.hostname) || !connectionUrl.pathname.endsWith("/communitylink_db")) throw new Error("Opportunity integration tests only run against local communitylink_db.");
const [{ createApp }, { prisma }] = await Promise.all([import("../../app.js"), import("../../infrastructure/database.js")]);

class TestDelivery implements AuthDeliveryProvider {
  readonly tokens = new Map<string, string>();
  async sendEmailVerification(message: VerificationDeliveryMessage): Promise<DeliveryStatus> { this.tokens.set(message.recipient, message.token); return "sent"; }
  async sendPhoneVerification(): Promise<DeliveryStatus> { return "not_configured"; }
  async sendPasswordResetEmail(): Promise<DeliveryStatus> { return "not_configured"; }
  async sendPasswordResetPhone(): Promise<DeliveryStatus> { return "not_configured"; }
}

test("opportunity publishing, moderation, discovery, saves, application privacy, reports, and expiry work", async (t) => {
  const suffix = randomUUID().replaceAll("-", "").slice(0, 12);
  const emails = [`opp-publisher-${suffix}@example.test`, `opp-applicant-${suffix}@example.test`, `opp-moderator-${suffix}@example.test`];
  const password = `ClTest!${randomBytes(12).toString("base64url")}`;
  const delivery = new TestDelivery();
  const opportunities: string[] = [];
  const reportIds: string[] = [];
  const bootstrapApp = createApp({ deliveryProvider: delivery, loginRateLimit: 100, opportunityRateLimit: 100, opportunitySensitiveRateLimit: 100 });
  const agents: Array<ReturnType<typeof request.agent>> = [];
  t.after(async () => {
    if (reportIds.length) {
      await prisma.moderationReview.deleteMany({ where: { reportId: { in: reportIds } } });
      await prisma.memberReport.deleteMany({ where: { id: { in: reportIds } } });
    }
    if (opportunities.length) {
      await prisma.opportunityApplication.deleteMany({ where: { opportunityId: { in: opportunities } } });
      await prisma.savedOpportunity.deleteMany({ where: { opportunityId: { in: opportunities } } });
      await prisma.opportunity.deleteMany({ where: { id: { in: opportunities } } });
    }
    await prisma.user.deleteMany({ where: { email: { in: emails } } });
    await prisma.$disconnect();
  });

  for (const [index, email] of emails.entries()) {
    await request(bootstrapApp).post("/api/auth/register").send({ displayName: ["Test Publisher", "Test Applicant", "Test Opportunity Moderator"][index], email, password }).expect(201);
    const token = delivery.tokens.get(email);
    assert.ok(token);
    await request(bootstrapApp).post("/api/auth/verify/email").send({ token }).expect(200);
    const agent = request.agent(bootstrapApp);
    await agent.post("/api/auth/login").send({ identifier: email, password }).expect(200);
    agents.push(agent);
  }
  const publisher = agents[0]!;
  const applicant = agents[1]!;
  const moderatorUser = await prisma.user.findUniqueOrThrow({ where: { email: emails[2]! }, select: { id: true } });
  const moderatorApp = createApp({ deliveryProvider: delivery, loginRateLimit: 100, opportunityRateLimit: 100, opportunitySensitiveRateLimit: 100, opportunityModeratorIds: [moderatorUser.id] });
  const moderator = request.agent(moderatorApp);
  await moderator.post("/api/auth/login").send({ identifier: emails[2], password }).expect(200);

  await request(bootstrapApp).post("/api/opportunities").send({}).expect(401);
  const categories = (await request(bootstrapApp).get("/api/opportunities/categories").expect(200)).body.data as Array<{ id: string; key: string }>;
  assert.equal(categories.length >= 6, true);
  const employment = categories.find((category) => category.key === "employment");
  assert.ok(employment);
  const draftResponse = await publisher.post("/api/opportunities").send({ title: `Product Designer ${suffix}`, categoryId: employment.id, description: "Join a team building accessible digital services for communities across Uganda.", organisationName: "Example Studio", location: "Kampala", workArrangement: "HYBRID", qualifications: "Portfolio and degree or equivalent experience.", skills: "Product design, Figma", experienceLevel: "MID", compensation: "UGX 2,000,000 monthly", applicationInstructions: "Share a short note about your recent work.", applicationMethod: "INTERNAL", contactEmail: emails[0], contactVisibility: "APPLICANTS_ONLY" }).expect(201);
  const opportunityId = draftResponse.body.data.id as string;
  opportunities.push(opportunityId);
  await request(bootstrapApp).get(`/api/opportunities/${opportunityId}`).expect(404);
  await applicant.post("/api/opportunities").send({ title: "Unauthorised edit", description: "No", categoryId: employment.id }).expect(400);
  await applicant.patch(`/api/opportunities/${opportunityId}`).send({ title: "Taken over" }).expect(403);
  await publisher.patch(`/api/opportunities/${opportunityId}`).send({ title: `Product Designer ${suffix} - Updated` }).expect(200);
  await publisher.post(`/api/opportunities/${opportunityId}/publish`).expect(200);
  await request(bootstrapApp).get("/api/opportunities").expect(200).then((response) => assert.equal(response.body.data.items.some((item: { id: string }) => item.id === opportunityId), false));
  await applicant.get("/api/opportunities/moderation/pending").expect(403);
  const moderationQueue = await moderator.get("/api/opportunities/moderation/pending").expect(200);
  assert.equal(moderationQueue.body.data.some((item: { id: string }) => item.id === opportunityId), true);
  await moderator.patch(`/api/opportunities/${opportunityId}/moderation`).send({ decision: "APPROVED", note: "Content reviewed." }).expect(200);
  await moderator.patch(`/api/opportunities/${opportunityId}/organisation-verification`).send({ status: "VERIFIED", note: "Organisation verification reviewed." }).expect(200);

  const discovery = await request(bootstrapApp).get(`/api/opportunities?search=${suffix}&categoryId=${employment.id}&location=kampala&workArrangement=HYBRID&experienceLevel=MID&page=1&pageSize=5`).expect(200);
  assert.equal(discovery.body.data.items.length, 1);
  assert.equal(discovery.body.data.items[0].contactEmail, undefined);
  assert.equal(discovery.body.data.pagination.total, 1);
  await publisher.post(`/api/opportunities/${opportunityId}/applications`).send({ message: "I am the listing publisher." }).expect(409);
  await applicant.post(`/api/opportunities/${opportunityId}/save`).expect(200);
  assert.equal((await applicant.get("/api/opportunities/saved").expect(200)).body.data.items.length, 1);
  await applicant.post(`/api/opportunities/${opportunityId}/save`).expect(200);
  await applicant.post(`/api/opportunities/${opportunityId}/applications`).send({ message: "I have relevant experience and would like to apply." }).expect(201);
  await applicant.post(`/api/opportunities/${opportunityId}/applications`).send({ message: "Duplicate." }).expect(409);
  const ownApplication = (await applicant.get("/api/opportunities/applications/mine").expect(200)).body.data[0];
  reportIds.push((await applicant.post(`/api/opportunities/${opportunityId}/report`).send({ category: "Incorrect information", details: "Please review the organisation details in this listing." }).expect(201)).body.data.id as string);
  await applicant.delete(`/api/opportunities/${opportunityId}/save`).expect(200);
  await publisher.get(`/api/opportunities/${opportunityId}/applications`).expect(200).then((response) => assert.equal(response.body.data.length, 1));
  await applicant.patch(`/api/opportunities/${opportunityId}/applications/${ownApplication.id}`).send({ status: "ACCEPTED" }).expect(403);
  const detailForApplicant = await applicant.get(`/api/opportunities/${opportunityId}`).expect(200);
  assert.equal(detailForApplicant.body.data.contactEmail, emails[0]);
  await publisher.patch(`/api/opportunities/${opportunityId}/applications/${ownApplication.id}`).send({ status: "UNDER_REVIEW", note: "Reviewing the application." }).expect(200);
  assert.equal((await applicant.get("/api/opportunities/applications/mine").expect(200)).body.data[0].status, "UNDER_REVIEW");
  await publisher.patch(`/api/opportunities/${opportunityId}/applications/${ownApplication.id}`).send({ status: "ACCEPTED", note: "Selected for the role." }).expect(200);
  await applicant.delete(`/api/opportunities/applications/${ownApplication.id}`).expect(409);
  const reportQueue = await moderator.get("/api/opportunities/moderation/reports").expect(200);
  assert.equal(reportQueue.body.data.length, 1);
  await moderator.patch(`/api/opportunities/moderation/reports/${reportIds[0]}`).send({ decision: "NEEDS_INFORMATION", notes: "Review details." }).expect(200);
  assert.equal((await applicant.get("/api/opportunities/document-upload/status").expect(200)).body.data.available, false);
  await applicant.post(`/api/opportunities/${opportunityId}/applications/${ownApplication.id}/documents`).expect(503);
  await publisher.post(`/api/opportunities/${opportunityId}/close`).expect(200);
  const closedListingResults = await request(bootstrapApp).get("/api/opportunities").query({ search: `Product Designer ${suffix} - Updated` }).expect(200);
  assert.equal(closedListingResults.body.data.items.some((item: { id: string }) => item.id === opportunityId), false);

  const expiresSoon = await publisher.post("/api/opportunities").send({ title: `Expired role ${suffix}`, categoryId: employment.id, description: "A listing used to verify automatic closing date handling.", organisationName: "Example Studio", workArrangement: "REMOTE", experienceLevel: "ENTRY", applicationMethod: "INTERNAL", contactVisibility: "PRIVATE", closesAt: new Date(Date.now() + 60_000).toISOString() }).expect(201);
  const expiredId = expiresSoon.body.data.id as string;
  opportunities.push(expiredId);
  await publisher.post(`/api/opportunities/${expiredId}/publish`).expect(200);
  await moderator.patch(`/api/opportunities/${expiredId}/moderation`).send({ decision: "APPROVED" }).expect(200);
  await prisma.opportunity.update({ where: { id: expiredId }, data: { closesAt: new Date(Date.now() - 60_000) } });
  await request(bootstrapApp).get("/api/opportunities").expect(200);
  assert.equal((await prisma.opportunity.findUniqueOrThrow({ where: { id: expiredId }, select: { status: true } })).status, "CLOSED");
  await publisher.post(`/api/opportunities/${expiredId}/archive`).expect(200);
});
