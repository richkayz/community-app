import assert from "node:assert/strict";
import { test } from "node:test";
import type { SendMailOptions } from "nodemailer";
import { createSmtpAuthDeliveryProvider } from "./smtp-delivery.js";

test("SMTP delivery builds verification and password reset emails with frontend links", async () => {
  const sent: SendMailOptions[] = [];
  const provider = createSmtpAuthDeliveryProvider({
    host: "smtp.example.test",
    port: 587,
    secure: false,
    username: "mailbox@example.test",
    password: "test-only",
    fromAddress: "community@example.test",
    fromName: "CommunityLink",
    publicAppUrl: "http://localhost:5173/",
  }, { async sendMail(message) { sent.push(message); return {} as never; } });

  const expiresAt = new Date("2030-01-01T00:00:00.000Z");
  assert.equal(await provider.sendEmailVerification({ recipient: "member@example.test", token: "verify-token", expiresAt }), "sent");
  assert.equal(await provider.sendPasswordResetEmail({ recipient: "member@example.test", token: "reset-token", expiresAt }), "sent");

  assert.equal(sent.length, 2);
  assert.equal(sent[0]?.to, "member@example.test");
  assert.match(JSON.stringify(sent[0]?.from), /community@example\.test/);
  assert.match(String(sent[0]?.text), /http:\/\/localhost:5173\/verify\/email\?token=verify-token/);
  assert.match(String(sent[1]?.text), /http:\/\/localhost:5173\/reset-password\?token=reset-token/);
  assert.match(String(sent[1]?.html), /single-use link/);
});
