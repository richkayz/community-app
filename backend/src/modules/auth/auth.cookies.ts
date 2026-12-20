import type { Response } from "express";
import { env } from "../../config/env.js";
import {
  ACCESS_COOKIE,
  ACCESS_TOKEN_TTL_SECONDS,
  REFRESH_COOKIE,
  REFRESH_TOKEN_TTL_MILLISECONDS,
} from "./auth.tokens.js";

const sharedCookieOptions = {
  httpOnly: true,
  secure: env.NODE_ENV === "production",
  sameSite: "lax" as const,
};

export function setAuthCookies(response: Response, accessToken: string, refreshToken: string): void {
  response.cookie(ACCESS_COOKIE, accessToken, {
    ...sharedCookieOptions,
    path: "/api",
    maxAge: ACCESS_TOKEN_TTL_SECONDS * 1000,
  });
  response.cookie(REFRESH_COOKIE, refreshToken, {
    ...sharedCookieOptions,
    path: "/api/auth",
    maxAge: REFRESH_TOKEN_TTL_MILLISECONDS,
  });
}

export function clearAuthCookies(response: Response): void {
  response.clearCookie(ACCESS_COOKIE, { ...sharedCookieOptions, path: "/api" });
  response.clearCookie(REFRESH_COOKIE, { ...sharedCookieOptions, path: "/api/auth" });
}
