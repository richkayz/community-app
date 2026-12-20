import { createHash, randomBytes } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { env } from "../../config/env.js";

export const ACCESS_COOKIE = "communitylink_access";
export const REFRESH_COOKIE = "communitylink_refresh";
export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
export const REFRESH_TOKEN_TTL_MILLISECONDS = 30 * 24 * 60 * 60 * 1000;
export const PASSWORD_RESET_TTL_MILLISECONDS = 60 * 60 * 1000;
export const VERIFICATION_TTL_MILLISECONDS = 24 * 60 * 60 * 1000;

const jwtSecret = new TextEncoder().encode(env.AUTH_ACCESS_TOKEN_SECRET);

export function createOpaqueToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function signAccessToken(userId: string, sessionId: string): Promise<string> {
  return new SignJWT({ sid: sessionId })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setSubject(userId)
    .setIssuer("communitylink-api")
    .setAudience("communitylink-web")
    .setIssuedAt()
    .setExpirationTime(`${ACCESS_TOKEN_TTL_SECONDS}s`)
    .sign(jwtSecret);
}

export async function verifyAccessToken(token: string): Promise<{ userId: string; sessionId: string }> {
  const { payload } = await jwtVerify(token, jwtSecret, {
    algorithms: ["HS256"],
    issuer: "communitylink-api",
    audience: "communitylink-web",
  });
  if (typeof payload.sub !== "string" || typeof payload.sid !== "string") {
    throw new Error("Invalid access token claims.");
  }
  return { userId: payload.sub, sessionId: payload.sid };
}
