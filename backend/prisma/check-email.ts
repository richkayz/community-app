import "dotenv/config";
import { env } from "../src/config/env.js";
import { verifySmtpAuthDeliveryConfig } from "../src/modules/auth/smtp-delivery.js";

const missing = [
  ["EMAIL_SMTP_HOST", env.EMAIL_SMTP_HOST],
  ["EMAIL_SMTP_USER", env.EMAIL_SMTP_USER],
  ["EMAIL_SMTP_PASSWORD", env.EMAIL_SMTP_PASSWORD],
  ["EMAIL_FROM_ADDRESS", env.EMAIL_FROM_ADDRESS],
].filter(([, value]) => !value).map(([key]) => key);

if (missing.length) {
  console.error(`SMTP is not configured. Missing: ${missing.join(", ")}. No email was sent.`);
  process.exitCode = 1;
} else {
  try {
    await verifySmtpAuthDeliveryConfig({
      host: env.EMAIL_SMTP_HOST!,
      port: env.EMAIL_SMTP_PORT,
      secure: env.EMAIL_SMTP_SECURE,
      username: env.EMAIL_SMTP_USER!,
      password: env.EMAIL_SMTP_PASSWORD!,
    });
    console.log("SMTP connection and authentication verified. No email was sent.");
  } catch (error) {
    const code = typeof error === "object" && error !== null && "code" in error && typeof error.code === "string" ? error.code : "UNKNOWN";
    console.error(`SMTP verification failed (${code}). Check provider settings and network access. No email was sent.`);
    process.exitCode = 1;
  }
}
