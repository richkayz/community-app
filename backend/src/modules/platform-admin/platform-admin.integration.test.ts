import "dotenv/config";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";
import request from "supertest";
import type { AuthDeliveryProvider, DeliveryStatus, VerificationDeliveryMessage } from "../auth/auth.delivery.js";

process.env.NODE_ENV = "test";
process.env.AUTH_ACCESS_TOKEN_SECRET ??= randomBytes(48).toString("base64url");
const connection = process.env.DATABASE_URL;
if (!connection) throw new Error("Platform administration integration tests require the local DATABASE_URL.");
const parsed = new URL(connection);
if (!new Set(["localhost", "127.0.0.1", "::1"]).has(parsed.hostname) || !parsed.pathname.endsWith("/communitylink_db")) throw new Error("Platform administration integration tests only run against local communitylink_db.");
const [{ createApp }, { prisma }] = await Promise.all([import("../../app.js"), import("../../infrastructure/database.js")]);

class TestDelivery implements AuthDeliveryProvider {
  readonly tokens = new Map<string, string>();
  async sendEmailVerification(message: VerificationDeliveryMessage): Promise<DeliveryStatus> { this.tokens.set(message.recipient, message.token); return "sent"; }
  async sendPhoneVerification(): Promise<DeliveryStatus> { return "not_configured"; }
  async sendPasswordResetEmail(): Promise<DeliveryStatus> { return "not_configured"; }
  async sendPasswordResetPhone(): Promise<DeliveryStatus> { return "not_configured"; }
}

test("platform admin authorization, member status, roles, last-admin protection and audit logging", async (t) => {
  const suffix = randomUUID().replaceAll("-", "").slice(0, 14);
  const emails = [`platform-root-${suffix}@example.test`, `platform-member-${suffix}@example.test`];
  const password = `ClTest!${randomBytes(12).toString("base64url")}`;
  const delivery = new TestDelivery();
  const app = createApp({ deliveryProvider: delivery, loginRateLimit: 100 });
  const agents: Array<ReturnType<typeof request.agent>> = [];
  t.after(async () => {
    const testUsers = await prisma.user.findMany({ where: { email: { in: emails } }, select: { id: true } });
    await prisma.platformRoleAssignment.deleteMany({ where: { userId: { in: testUsers.map((user) => user.id) } } });
    await prisma.user.deleteMany({ where: { email: { in: emails } } });
    await prisma.$disconnect();
  });
  for (const [index, email] of emails.entries()) {
    await request(app).post("/api/auth/register").send({ displayName: `Platform test ${index}`, email, password }).expect(201);
    const token = delivery.tokens.get(email);
    assert.ok(token);
    await request(app).post("/api/auth/verify/email").send({ token }).expect(200);
    const agent = request.agent(app);
    await agent.post("/api/auth/login").send({ identifier: email, password }).expect(200);
    agents.push(agent);
  }
  const users = await prisma.user.findMany({ where: { email: { in: emails } }, select: { id: true, email: true } });
  const rootId = users.find((user) => user.email === emails[0])!.id;
  const memberId = users.find((user) => user.email === emails[1])!.id;
  await prisma.platformRoleAssignment.create({ data: { userId: rootId, role: "SUPER_ADMIN" } });
  await agents[1]!.get("/api/platform-admin/overview").expect(403);
  await agents[0]!.get("/api/platform-admin/overview").expect(200);
  await agents[0]!.post(`/api/platform-admin/members/${memberId}/roles`).send({ role: "PLATFORM_ADMIN" }).expect(201);
  await agents[1]!.get("/api/platform-admin/overview").expect(200);
  await agents[0]!.delete(`/api/platform-admin/members/${memberId}/roles/PLATFORM_ADMIN`).expect(200);
  await agents[0]!.patch(`/api/platform-admin/members/${memberId}/status`).send({ status: "SUSPENDED", reason: "integration test" }).expect(200);
  await agents[0]!.patch(`/api/platform-admin/members/${memberId}/status`).send({ status: "ACTIVE", reason: "integration test restore" }).expect(200);
  await agents[0]!.delete(`/api/platform-admin/members/${rootId}/roles/SUPER_ADMIN`).expect(409);
  const entries = await prisma.auditLog.count({ where: { actorId: rootId, targetId: memberId, action: { startsWith: "platform." } } });
  assert.ok(entries >= 3);
});
