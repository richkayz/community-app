import type { RequestHandler } from "express";
import { clearAuthCookies } from "./auth.cookies.js";
import { authenticateSession } from "./auth.service.js";
import { ACCESS_COOKIE, verifyAccessToken } from "./auth.tokens.js";

export interface AuthContext {
  userId: string;
  sessionId: string;
}

export const requireAuth: RequestHandler = async (request, response, next) => {
  const token = request.cookies?.[ACCESS_COOKIE];
  if (typeof token !== "string") {
    response.status(401).json({ error: { code: "AUTHENTICATION_REQUIRED", message: "Sign in to continue." } });
    return;
  }

  let context: AuthContext;
  try {
    context = await verifyAccessToken(token);
  } catch {
    clearAuthCookies(response);
    response.status(401).json({ error: { code: "INVALID_ACCESS_TOKEN", message: "Your session has expired. Sign in again." } });
    return;
  }

  if (!(await authenticateSession(context.userId, context.sessionId))) {
    clearAuthCookies(response);
    response.status(401).json({ error: { code: "SESSION_REVOKED", message: "Your session is no longer active. Sign in again." } });
    return;
  }

  response.locals.auth = context;
  next();
};
