import "dotenv/config";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";
import request from "supertest";
import type { AuthDeliveryProvider, DeliveryStatus, VerificationDeliveryMessage } from "./auth.delivery.js";

process.env.NODE_ENV = "test";
process.env.AUTH_ACCESS_TOKEN_SECRET ??= randomBytes(48).toString("base64url");

const connection = process.env.DATABASE_URL;
if (!connection) throw new Error("Authentication integration tests require the local DATABASE_URL.");
const databaseUrl = new URL(connection);
if (!new Set(["localhost", "127.0.0.1", "::1"]).has(databaseUrl.hostname) || !databaseUrl.pathname.endsWith("/communitylink_db")) {
  throw new Error("Authentication integration tests only run against local communitylink_db.");
}

const [{ createApp }, { prisma }, { hashToken }, { AccountStatus, VerificationKind, VerificationStatus }] = await Promise.all([
  import("../../app.js"),
  import("../../infrastructure/database.js"),
  import("./auth.tokens.js"),
  import("../../../generated/prisma/client.js"),
]);

class TestDeliveryProvider implements AuthDeliveryProvider {
  readonly verification = new Map<string, string>();
  readonly passwordReset = new Map<string, string>();

  async sendEmailVerification(message: VerificationDeliveryMessage): Promise<DeliveryStatus> {
    this.verification.set(`email:${message.recipient}`, message.token);
    return "sent";
  }

  async sendPhoneVerification(message: VerificationDeliveryMessage): Promise<DeliveryStatus> {
    this.verification.set(`phone:${message.recipient}`, message.token);
    return "sent";
  }

  async sendPasswordResetEmail(message: VerificationDeliveryMessage): Promise<DeliveryStatus> {
    this.passwordReset.set(`email:${message.recipient}`, message.token);
    return "sent";
  }

  async sendPasswordResetPhone(message: VerificationDeliveryMessage): Promise<DeliveryStatus> {
    this.passwordReset.set(`phone:${message.recipient}`, message.token);
    return "sent";
  }
}

function getCookie(response: request.Response, name: string): string {
  const header: unknown = response.headers["set-cookie"];
  assert.ok(header, "expected authentication cookies");
  const setCookies = Array.isArray(header) ? header : [String(header)];
  const cookie = setCookies.find((value) => String(value).startsWith(`${name}=`));
  assert.ok(cookie, `expected ${name} cookie`);
  return String(cookie).split(";", 1)[0] ?? "";
}

test("authentication flows enforce credential, token, session, delivery, and rate-limit rules", async (t) => {
  const suffix = randomUUID().replaceAll("-", "").slice(0, 12);
  const email = `auth-test-${suffix}@example.test`;
  const phone = `+2567${String(randomBytes(4).readUInt32BE(0) % 100_000_000).padStart(8, "0")}`;
  const initialPassword = `ClTest!${randomBytes(12).toString("base64url")}`;
  const resetPasswordValue = `ClReset!${randomBytes(12).toString("base64url")}`;
  const changedPasswordValue = `ClChange!${randomBytes(12).toString("base64url")}`;
  const delivery = new TestDeliveryProvider();
  const app = createApp({ deliveryProvider: delivery, loginRateLimit: 100 });
  const accountEmails = [email];
  const accountPhones = [phone];

  t.after(async () => {
    await prisma.user.deleteMany({
      where: { OR: [{ email: { in: accountEmails } }, { phone: { in: accountPhones } }] },
    });
    await prisma.$disconnect();
  });

  const registration = await request(app)
    .post("/api/auth/register")
    .send({ displayName: "Integration Member", email, password: initialPassword })
    .expect(201);
  assert.equal(registration.body.data.verification.delivery, "sent");
  assert.equal(JSON.stringify(registration.body).includes(delivery.verification.get(`email:${email}`) ?? "!missing!"), false);
  assert.equal(registration.body.data.member.status, "PENDING");

  const unconfiguredEmail = `no-delivery-${suffix}@example.test`;
  accountEmails.push(unconfiguredEmail);
  const unconfiguredRegistration = await request(createApp())
    .post("/api/auth/register")
    .send({ displayName: "No Delivery Member", email: unconfiguredEmail, password: initialPassword })
    .expect(201);
  assert.equal(unconfiguredRegistration.body.data.verification.delivery, "not_configured");
  assert.equal(JSON.stringify(unconfiguredRegistration.body).includes("token"), false);

  await request(app)
    .post("/api/auth/register")
    .send({ displayName: "Duplicate Email", email, password: initialPassword })
    .expect(409);
  await request(app)
    .post("/api/auth/register")
    .send({ displayName: "Invalid Password", email: `bad-${suffix}@example.test`, password: "short" })
    .expect(400);

  const emailVerificationToken = delivery.verification.get(`email:${email}`);
  assert.ok(emailVerificationToken);
  await request(app).post("/api/auth/verify/email").send({ token: emailVerificationToken }).expect(200);
  await request(app).post("/api/auth/verify/email").send({ token: emailVerificationToken }).expect(400);

  const memberAgent = request.agent(app);
  const login = await memberAgent
    .post("/api/auth/login")
    .send({ identifier: email, password: initialPassword })
    .expect(200);
  const originalRefreshCookie = getCookie(login, "communitylink_refresh");
  const originalRefreshToken = originalRefreshCookie.slice("communitylink_refresh=".length);
  assert.equal(login.body.data.member.emailVerified, true);
  assert.equal(login.body.accessToken, undefined);
  assert.match(String(login.headers["set-cookie"]), /HttpOnly/i);

  const profile = await memberAgent.get("/api/auth/me").expect(200);
  assert.equal(profile.body.data.member.email, email);
  await request(app).get("/api/auth/me").set("Cookie", "communitylink_access=invalid-token").expect(401);
  await request(app).post("/api/auth/login").send({ identifier: email, password: "incorrect-password" }).expect(401);
  const unknownLogin = await request(app)
    .post("/api/auth/login")
    .send({ identifier: `missing-${suffix}@example.test`, password: "incorrect-password" })
    .expect(401);
  assert.equal(unknownLogin.body.error.message, "The email/phone or password is incorrect.");

  const refresh = await request(app)
    .post("/api/auth/refresh")
    .set("Cookie", originalRefreshCookie)
    .expect(200);
  const rotatedCookie = getCookie(refresh, "communitylink_refresh");
  assert.notEqual(rotatedCookie, originalRefreshCookie);
  await request(app).post("/api/auth/refresh").set("Cookie", originalRefreshCookie).expect(401);
  const oldSession = await prisma.authenticationSession.findUnique({ where: { tokenHash: hashToken(originalRefreshToken) } });
  assert.ok(oldSession?.revokedAt);

  const member = await prisma.user.findUniqueOrThrow({ where: { email } });
  const expiredRefreshToken = randomBytes(32).toString("base64url");
  await prisma.authenticationSession.create({
    data: { userId: member.id, tokenHash: hashToken(expiredRefreshToken), expiresAt: new Date(Date.now() - 60_000) },
  });
  await request(app)
    .post("/api/auth/refresh")
    .set("Cookie", `communitylink_refresh=${expiredRefreshToken}`)
    .expect(401);

  const expiredVerificationToken = randomBytes(32).toString("base64url");
  await prisma.verificationRecord.create({
    data: {
      userId: member.id,
      kind: VerificationKind.EMAIL,
      status: VerificationStatus.PENDING,
      targetHash: hashToken(expiredVerificationToken),
      expiresAt: new Date(Date.now() - 60_000),
    },
  });
  await request(app).post("/api/auth/verify/email").send({ token: expiredVerificationToken }).expect(400);

  const recoveryMessage = await request(app)
    .post("/api/auth/forgot-password")
    .send({ identifier: email })
    .expect(202);
  const unknownRecovery = await request(app)
    .post("/api/auth/forgot-password")
    .send({ identifier: `nobody-${suffix}@example.test` })
    .expect(202);
  assert.deepEqual(recoveryMessage.body, unknownRecovery.body);

  const resetToken = delivery.passwordReset.get(`email:${email}`);
  assert.ok(resetToken);
  const expiredResetToken = randomBytes(32).toString("base64url");
  await prisma.passwordResetToken.create({
    data: { userId: member.id, tokenHash: hashToken(expiredResetToken), expiresAt: new Date(Date.now() - 60_000) },
  });
  await request(app)
    .post("/api/auth/reset-password")
    .send({ token: expiredResetToken, password: initialPassword })
    .expect(400);
  await request(app)
    .post("/api/auth/reset-password")
    .send({ token: resetToken, password: resetPasswordValue })
    .expect(200);
  await request(app)
    .post("/api/auth/reset-password")
    .send({ token: resetToken, password: initialPassword })
    .expect(400);
  await request(app).post("/api/auth/refresh").set("Cookie", rotatedCookie).expect(401);
  await request(app).post("/api/auth/login").send({ identifier: email, password: initialPassword }).expect(401);

  const resetAgent = request.agent(app);
  const resetLogin = await resetAgent
    .post("/api/auth/login")
    .send({ identifier: email, password: resetPasswordValue })
    .expect(200);
  const resetRefreshCookie = getCookie(resetLogin, "communitylink_refresh");

  await resetAgent
    .post("/api/auth/change-password")
    .send({ currentPassword: resetPasswordValue, password: changedPasswordValue })
    .expect(200);
  await request(app).post("/api/auth/login").send({ identifier: email, password: resetPasswordValue }).expect(401);
  await request(app).post("/api/auth/login").send({ identifier: email, password: changedPasswordValue }).expect(200);
  await request(app).post("/api/auth/refresh").set("Cookie", resetRefreshCookie).expect(401);

  const logoutAgent = request.agent(app);
  const logoutLogin = await logoutAgent
    .post("/api/auth/login")
    .send({ identifier: email, password: changedPasswordValue })
    .expect(200);
  const logoutRefreshCookie = getCookie(logoutLogin, "communitylink_refresh");
  const logoutRefreshToken = logoutRefreshCookie.slice("communitylink_refresh=".length);
  await logoutAgent.post("/api/auth/logout").expect(204);
  await logoutAgent.get("/api/auth/me").expect(401);
  const loggedOutSession = await prisma.authenticationSession.findUnique({
    where: { tokenHash: hashToken(logoutRefreshToken) },
  });
  assert.ok(loggedOutSession?.revokedAt);

  const phoneRegistration = await request(app)
    .post("/api/auth/register")
    .send({ displayName: "Phone Member", phone, password: initialPassword })
    .expect(201);
  assert.equal(phoneRegistration.body.data.verification.channel, "phone");
  assert.equal(phoneRegistration.body.data.verification.delivery, "sent");
  accountEmails.push(`phone-${suffix}@example.test`);
  await request(app)
    .post("/api/auth/register")
    .send({ displayName: "Duplicate Phone", email: `phone-${suffix}@example.test`, phone, password: initialPassword })
    .expect(409);
  const phoneToken = delivery.verification.get(`phone:${phone}`);
  assert.ok(phoneToken);
  await request(app).post("/api/auth/verify/phone").send({ token: phoneToken }).expect(200);
  await request(app)
    .post("/api/auth/login")
    .send({ identifier: phone.replace("+2567", "+256 7"), password: initialPassword })
    .expect(200);

  const phoneUser = await prisma.user.findUniqueOrThrow({ where: { phone } });
  await prisma.user.update({ where: { id: phoneUser.id }, data: { status: AccountStatus.SUSPENDED } });
  await request(app).post("/api/auth/login").send({ identifier: phone, password: initialPassword }).expect(401);

  const rateLimitedApp = createApp({ deliveryProvider: delivery, loginRateLimit: 2 });
  await request(rateLimitedApp).post("/api/auth/login").send({ identifier: `absent-${suffix}@example.test`, password: initialPassword }).expect(401);
  await request(rateLimitedApp).post("/api/auth/login").send({ identifier: `absent-${suffix}@example.test`, password: initialPassword }).expect(401);
  await request(rateLimitedApp).post("/api/auth/login").send({ identifier: `absent-${suffix}@example.test`, password: initialPassword }).expect(429);
});
