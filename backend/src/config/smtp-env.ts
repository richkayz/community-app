import { z } from "zod";

export const optionalSmtpString = z.preprocess(
  (value) => typeof value === "string" && value.trim() === "" ? undefined : value,
  z.string().trim().min(1).optional(),
);

export const optionalSmtpEmail = z.preprocess(
  (value) => typeof value === "string" && value.trim() === "" ? undefined : value,
  z.email().optional(),
);

export function isSmtpConfigured(fields: Array<string | undefined>) {
  return fields.some((field) => field !== undefined);
}

export function missingSmtpFields(fields: Record<string, string | undefined>) {
  return Object.entries(fields).filter(([, value]) => !value).map(([key]) => key);
}
