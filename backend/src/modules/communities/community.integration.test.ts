import "dotenv/config";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";
import request from "supertest";
import type { AuthDeliveryProvider, DeliveryStatus, VerificationDeliveryMessage } from "../auth/auth.delivery.js";

process.env.NODE_ENV = "test";
process.env.AUTH_ACCESS_TOKEN_SECRET ??= randomBytes(48).toString("base64url");
const connection = process.env.DATABASE_URL;
if (!connection) throw new Error("Community integration tests require the local DATABASE_URL.");
const databaseUrl = new URL(connection);
if (!new Set(["localhost", "127.0.0.1", "::1"]).has(databaseUrl.hostname) || !databaseUrl.pathname.endsWith("/communitylink_db")) {
  throw new Error("Community integration tests only run against local communitylink_db.");
}
const [{ createApp }, { prisma }] = await Promise.all([import("../../app.js"), import("../../infrastructure/database.js")]);

class TestDelivery implements AuthDeliveryProvider {
  tokens = new Map<string, string>();
  async sendEmailVerification(message: VerificationDeliveryMessage): Promise<DeliveryStatus> { this.tokens.set(message.recipient, message.token); return "sent"; }
  async sendPhoneVerification(): Promise<DeliveryStatus> { return "not_configured"; }
  async sendPasswordResetEmail(): Promise<DeliveryStatus> { return "not_configured"; }
  async sendPasswordResetPhone(): Promise<DeliveryStatus> { return "not_configured"; }
}

test("community APIs enforce applications, privacy, roles, invitations, and owner transfer", async (t) => {
  const suffix = randomUUID().replaceAll("-", "").slice(0, 12);
  const ownerEmail = `community-owner-${suffix}@example.test`;
  const memberEmail = `community-member-${suffix}@example.test`;
  const inviteEmail = `community-invite-${suffix}@example.test`;
  const password = `ClTest!${randomBytes(12).toString("base64url")}`;
  const delivery = new TestDelivery();
  const app = createApp({ deliveryProvider: delivery, loginRateLimit: 100 });
  let communityId = "";
  const communityIds: string[] = [];
  const emails = [ownerEmail, memberEmail, inviteEmail];
  t.after(async () => {
    for (const id of communityIds) {
      await prisma.communityAnnouncement.deleteMany({ where: { communityId: id } });
      await prisma.communityInvitation.deleteMany({ where: { communityId: id } });
      await prisma.membershipHistory.deleteMany({ where: { communityId: id } });
      await prisma.membershipApplication.deleteMany({ where: { communityId: id } });
      await prisma.communityMembership.deleteMany({ where: { communityId: id } });
      await prisma.community.delete({ where: { id } });
    }
    await prisma.user.deleteMany({ where: { email: { in: emails } } });
    await prisma.$disconnect();
  });

  async function register(email: string, displayName: string) {
    await request(app).post("/api/auth/register").send({ displayName, email, password }).expect(201);
    const token = delivery.tokens.get(email);
    assert.ok(token);
    await request(app).post("/api/auth/verify/email").send({ token }).expect(200);
    const agent = request.agent(app);
    await agent.post("/api/auth/login").send({ identifier: email, password }).expect(200);
    return agent;
  }
  const owner = await register(ownerEmail, "Test Community Owner");
  const member = await register(memberEmail, "Test Community Member");
  const invitee = await register(inviteEmail, "Test Community Invitee");

  await request(app).post("/api/communities").send({}).expect(401);
  const categoryResponse = await request(app).get("/api/communities/categories").expect(200);
  const categoryId = categoryResponse.body.data[0]?.id as string;
  assert.ok(categoryId);
  const created = await owner.post("/api/communities").send({ name: `Community ${suffix}`, description: "A test community for integration coverage and trusted connection.", categoryId, location: "Kampala", visibility: "PUBLIC", directoryVisibility: "MEMBERS_ONLY", requiresApproval: true }).expect(201);
  communityId = created.body.data.id as string;
  communityIds.push(communityId);
  assert.equal(created.body.data.name, `Community ${suffix}`);
  const listed = await request(app).get(`/api/communities?search=${suffix}`).expect(200);
  assert.equal(listed.body.data.some((item: { id: string }) => item.id === communityId), true);
  await request(app).get(`/api/communities/${communityId}/members`).expect(401);

  const withdrawnApplication = await member.post(`/api/communities/${communityId}/applications`).send({ message: "I would like to participate." }).expect(201);
  await member.delete(`/api/communities/applications/${withdrawnApplication.body.data.application.id}`).expect(200);
  const application = await member.post(`/api/communities/${communityId}/applications`).send({ message: "I am applying again." }).expect(201);
  await member.get(`/api/communities/${communityId}/applications`).expect(403);
  const pending = await owner.get(`/api/communities/${communityId}/applications`).expect(200);
  assert.equal(pending.body.data.length, 1);
  await owner.patch(`/api/communities/${communityId}/applications/${application.body.data.application.id}`).send({ decision: "APPROVED" }).expect(200);
  const details = await member.get(`/api/communities/${communityId}`).expect(200);
  assert.equal(details.body.data.membership.status, "ACTIVE");
  const hiddenDirectory = await member.get(`/api/communities/${communityId}/directory`).expect(200);
  assert.equal(hiddenDirectory.body.data.length, 0);
  await member.patch("/api/communities/me/directory-preference").send({ visible: true }).expect(200);
  const directory = await member.get(`/api/communities/${communityId}/directory`).expect(200);
  assert.equal(directory.body.data[0].user.profile.displayName, "Test Community Member");
  assert.equal(JSON.stringify(directory.body.data).includes(memberEmail), false);
  await member.post(`/api/communities/${communityId}/announcements`).send({ title: "Not allowed", body: "Member cannot publish this." }).expect(403);
  const memberUserForModeration = await prisma.user.findUniqueOrThrow({ where: { email: memberEmail }, select: { id: true } });
  await member.patch(`/api/communities/${communityId}/members/${memberUserForModeration.id}`).send({ action: "SUSPEND" }).expect(403);
  await owner.patch(`/api/communities/${communityId}/members/${memberUserForModeration.id}`).send({ action: "SUSPEND" }).expect(200);
  await member.get(`/api/communities/${communityId}/directory`).expect(403);
  await owner.patch(`/api/communities/${communityId}/members/${memberUserForModeration.id}`).send({ action: "RESTORE" }).expect(200);
  await owner.post(`/api/communities/${communityId}/announcements`).send({ title: "Welcome", body: "A real announcement from the owner." }).expect(201);
  assert.equal((await request(app).get(`/api/communities/${communityId}/announcements`).expect(200)).body.data.length, 1);

  const invitation = await owner.post(`/api/communities/${communityId}/invitations`).send({ email: inviteEmail }).expect(201);
  assert.equal(invitation.body.data.delivery, "in_app");
  assert.equal((await invitee.get("/api/communities/mine").expect(200)).body.data.invitations.length, 1);
  await invitee.post(`/api/communities/invitations/${invitation.body.data.id}/respond`).send({ decision: "ACCEPTED" }).expect(200);
  const memberUser = await prisma.user.findUniqueOrThrow({ where: { email: memberEmail }, select: { id: true } });
  const inviteeUser = await prisma.user.findUniqueOrThrow({ where: { email: inviteEmail }, select: { id: true } });
  await owner.patch(`/api/communities/${communityId}/members/${memberUser.id}`).send({ action: "SET_ROLE", role: "ADMINISTRATOR" }).expect(200);
  await member.patch(`/api/communities/${communityId}/members/${inviteeUser.id}`).send({ action: "SET_ROLE", role: "ADMINISTRATOR" }).expect(403);
  await owner.patch(`/api/communities/${communityId}/members/${memberUser.id}`).send({ action: "SET_ROLE", role: "MEMBER" }).expect(200);
  await owner.post(`/api/communities/${communityId}/ownership/transfer`).send({ userId: memberUser.id }).expect(200);
  await owner.post(`/api/communities/${communityId}/leave`).expect(200);
  await member.post(`/api/communities/${communityId}/leave`).expect(409);
  await member.post(`/api/communities/${communityId}/ownership/transfer`).send({ userId: inviteeUser.id }).expect(200);
  await member.post(`/api/communities/${communityId}/leave`).expect(200);
  const privateCommunity = await owner.post("/api/communities").send({ name: `Private ${suffix}`, description: "This private community should stay hidden from the public.", categoryId, visibility: "PRIVATE", directoryVisibility: "MEMBERS_ONLY", requiresApproval: true }).expect(201);
  const privateId = privateCommunity.body.data.id as string;
  communityIds.push(privateId);
  assert.equal((await request(app).get(`/api/communities/${privateId}`).expect(404)).body.error.code, "COMMUNITY_NOT_FOUND");
});
