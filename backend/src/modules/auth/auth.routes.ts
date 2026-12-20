import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { VerificationKind } from "../../../generated/prisma/client.js";
import type { AppOptions } from "../../app.js";
import { AppError } from "../../middleware/errors.js";
import { validateRequest } from "../../middleware/validate-request.js";
import { clearAuthCookies, setAuthCookies } from "./auth.cookies.js";
import { UnconfiguredAuthDeliveryProvider } from "./auth.delivery.js";
import {
  changePassword,
  completeContactVerification,
  getMemberProfile,
  loginMember,
  registerMember,
  requestContactVerification,
  requestPasswordReset,
  revokeSessionById,
  resetPassword,
  revokeSessionByRefreshToken,
  rotateRefreshToken,
} from "./auth.service.js";
import { ACCESS_COOKIE, REFRESH_COOKIE, verifyAccessToken } from "./auth.tokens.js";
import { requireAuth, type AuthContext } from "./require-auth.js";

const emailSchema = z.email().trim().toLowerCase();
const phoneSchema = z
  .string()
  .trim()
  .transform((value) => value.replace(/[\s()-]/g, ""))
  .pipe(z.string().regex(/^\+[1-9]\d{7,14}$/, "Use an international phone number such as +256…"));
const passwordSchema = z.string().min(12, "Use at least 12 characters.").max(128, "Password must be 128 characters or fewer.");

const registerSchema = z
  .object({
    displayName: z.string().trim().min(2).max(120),
    email: emailSchema.optional(),
    phone: phoneSchema.optional(),
    password: passwordSchema,
  })
  .refine((value) => Boolean(value.email || value.phone), {
    path: ["email"],
    message: "Provide an email address or phone number.",
  });

const loginSchema = z.object({
  identifier: z.union([emailSchema, phoneSchema]).transform((value) => value.trim()),
  password: z.string().min(1).max(128),
});
const forgotPasswordSchema = z.object({ identifier: z.union([emailSchema, phoneSchema]).transform((value) => value.trim()) });
const resetPasswordSchema = z.object({ token: z.string().min(32).max(128), password: passwordSchema });
const verifyTokenSchema = z.object({ token: z.string().min(32).max(128) });
const changePasswordSchema = z.object({ currentPassword: z.string().min(1).max(128), password: passwordSchema });

function routeLimiter(windowMs: number, limit: number) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (_request, response) => {
      response.status(429).json({
        error: { code: "RATE_LIMITED", message: "Too many attempts. Try again later." },
      });
    },
  });
}

export function createAuthRouter(options: AppOptions = {}): Router {
  const router = Router();
  const delivery = options.deliveryProvider ?? new UnconfiguredAuthDeliveryProvider();
  const loginLimit = options.loginRateLimit ?? 10;
  const registrationLimiter = routeLimiter(60 * 60 * 1000, 10);
  const loginLimiter = routeLimiter(15 * 60 * 1000, loginLimit);
  const recoveryLimiter = routeLimiter(60 * 60 * 1000, 5);
  const verificationLimiter = routeLimiter(60 * 60 * 1000, 5);

  router.post("/register", registrationLimiter, validateRequest({ body: registerSchema }), async (_request, response) => {
    const body = response.locals.validatedRequest?.body as z.infer<typeof registerSchema>;
    const result = await registerMember(body, delivery);
    response.status(201).json({ data: { member: result.profile, verification: result.verification } });
  });

  router.post("/login", loginLimiter, validateRequest({ body: loginSchema }), async (_request, response) => {
    const body = response.locals.validatedRequest?.body as z.infer<typeof loginSchema>;
    const result = await loginMember(body.identifier, body.password);
    setAuthCookies(response, result.accessToken, result.refreshToken);
    response.status(200).json({ data: { member: result.profile } });
  });

  router.post("/refresh", routeLimiter(15 * 60 * 1000, 20), async (request, response) => {
    const refreshToken: unknown = request.cookies?.[REFRESH_COOKIE];
    if (typeof refreshToken !== "string") {
      clearAuthCookies(response);
      throw new AppError(401, "INVALID_REFRESH_TOKEN", "Your session has expired. Sign in again.");
    }
    const tokens = await rotateRefreshToken(refreshToken);
    setAuthCookies(response, tokens.accessToken, tokens.refreshToken);
    response.status(200).json({ data: { status: "authenticated" } });
  });

  router.post("/logout", async (request, response) => {
    const refreshToken: unknown = request.cookies?.[REFRESH_COOKIE];
    await revokeSessionByRefreshToken(typeof refreshToken === "string" ? refreshToken : undefined);
    const accessToken: unknown = request.cookies?.[ACCESS_COOKIE];
    if (typeof accessToken === "string") {
      try {
        const context = await verifyAccessToken(accessToken);
        await revokeSessionById(context.sessionId);
      } catch {
        // Logout remains successful when an access token is already invalid or expired.
      }
    }
    clearAuthCookies(response);
    response.status(204).end();
  });

  router.post("/forgot-password", recoveryLimiter, validateRequest({ body: forgotPasswordSchema }), async (_request, response) => {
    const body = response.locals.validatedRequest?.body as z.infer<typeof forgotPasswordSchema>;
    await requestPasswordReset(body.identifier, delivery);
    response.status(202).json({
      data: { message: "If an account matches and a delivery provider is configured, password reset instructions will be sent." },
    });
  });

  router.post("/reset-password", recoveryLimiter, validateRequest({ body: resetPasswordSchema }), async (_request, response) => {
    const body = response.locals.validatedRequest?.body as z.infer<typeof resetPasswordSchema>;
    await resetPassword(body.token, body.password);
    response.status(200).json({ data: { message: "Password updated. Sign in again." } });
  });

  router.post("/verify/email", verificationLimiter, validateRequest({ body: verifyTokenSchema }), async (_request, response) => {
    const body = response.locals.validatedRequest?.body as z.infer<typeof verifyTokenSchema>;
    await completeContactVerification(body.token, VerificationKind.EMAIL);
    response.status(200).json({ data: { message: "Email address verified." } });
  });

  router.post("/verify/phone", verificationLimiter, validateRequest({ body: verifyTokenSchema }), async (_request, response) => {
    const body = response.locals.validatedRequest?.body as z.infer<typeof verifyTokenSchema>;
    await completeContactVerification(body.token, VerificationKind.PHONE);
    response.status(200).json({ data: { message: "Phone number verified." } });
  });

  router.post("/verification/email/request", requireAuth, verificationLimiter, async (_request, response) => {
    const context = response.locals.auth as AuthContext;
    const deliveryStatus = await requestContactVerification(context.userId, VerificationKind.EMAIL, delivery);
    response.status(202).json({ data: { status: deliveryStatus } });
  });

  router.post("/verification/phone/request", requireAuth, verificationLimiter, async (_request, response) => {
    const context = response.locals.auth as AuthContext;
    const deliveryStatus = await requestContactVerification(context.userId, VerificationKind.PHONE, delivery);
    response.status(202).json({ data: { status: deliveryStatus } });
  });

  router.get("/me", requireAuth, async (_request, response) => {
    const context = response.locals.auth as AuthContext;
    response.status(200).json({ data: { member: await getMemberProfile(context.userId) } });
  });

  router.post("/change-password", requireAuth, validateRequest({ body: changePasswordSchema }), async (_request, response) => {
    const context = response.locals.auth as AuthContext;
    const body = response.locals.validatedRequest?.body as z.infer<typeof changePasswordSchema>;
    const tokens = await changePassword(context.userId, body.currentPassword, body.password);
    setAuthCookies(response, tokens.accessToken, tokens.refreshToken);
    response.status(200).json({ data: { message: "Password updated." } });
  });

  return router;
}
