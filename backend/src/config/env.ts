import "dotenv/config";
import { z } from "zod";
import { isSmtpConfigured, missingSmtpFields, optionalSmtpString } from "./smtp-env.js";

const environmentSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65_535).default(4000),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
  DATABASE_URL: z
    .url()
    .refine((value) => ["postgres:", "postgresql:"].includes(new URL(value).protocol), {
      message: "must be a PostgreSQL connection URL",
    }),
  AUTH_ACCESS_TOKEN_SECRET: z.string().min(32),
  CORS_ORIGINS: z
    .string()
    .default("http://localhost:5173")
    .transform((value) => value.split(",").map((origin) => origin.trim()).filter(Boolean))
    .pipe(z.array(z.url()).min(1)),
  OPPORTUNITY_MODERATOR_IDS: z
    .string()
    .default("")
    .transform((value) => value.split(",").map((id) => id.trim()).filter(Boolean))
    .pipe(z.array(z.uuid())),
  EMAIL_SMTP_HOST: optionalSmtpString,
  EMAIL_SMTP_PORT: z.coerce.number().int().min(1).max(65_535).default(587),
  EMAIL_SMTP_SECURE: z.enum(["true", "false"]).default("false").transform((value) => value === "true"),
  EMAIL_SMTP_USER: optionalSmtpString,
  EMAIL_SMTP_PASSWORD: optionalSmtpString,
  EMAIL_FROM_ADDRESS: z.preprocess(
    (value) => typeof value === "string" && value.trim() === "" ? undefined : value,
    z.email().optional(),
  ),
  EMAIL_FROM_NAME: z.string().trim().min(1).default("CommunityLink"),
  PUBLIC_APP_URL: z.url().default("http://localhost:5173"),
}).superRefine((value, context) => {
  const smtpFields = [value.EMAIL_SMTP_HOST, value.EMAIL_SMTP_USER, value.EMAIL_SMTP_PASSWORD, value.EMAIL_FROM_ADDRESS];
  const configured = isSmtpConfigured(smtpFields);
  if (configured) {
    const fields = {
      EMAIL_SMTP_HOST: value.EMAIL_SMTP_HOST,
      EMAIL_SMTP_USER: value.EMAIL_SMTP_USER,
      EMAIL_SMTP_PASSWORD: value.EMAIL_SMTP_PASSWORD,
      EMAIL_FROM_ADDRESS: value.EMAIL_FROM_ADDRESS,
    };
    for (const key of missingSmtpFields(fields)) {
      context.addIssue({ code: "custom", path: [key], message: "is required when SMTP email is configured" });
    }
  }
});

const parsedEnvironment = environmentSchema.safeParse(process.env);

if (!parsedEnvironment.success) {
  const details = parsedEnvironment.error.issues
    .map((issue) => `${issue.path.join(".") || "environment"}: ${issue.message}`)
    .join("; ");

  throw new Error(`Invalid backend environment configuration: ${details}`);
}

export const env = parsedEnvironment.data;
