import cors from "cors";
import express from "express";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { env } from "./config/env.js";
import { errorHandler, notFoundHandler, AppError } from "./middleware/errors.js";
import { createAuthRouter } from "./modules/auth/auth.routes.js";
import type { AuthDeliveryProvider } from "./modules/auth/auth.delivery.js";
import { healthRouter } from "./modules/health/health.routes.js";
import { createCommunityRouter } from "./modules/communities/community.routes.js";
import { createOpportunityRouter } from "./modules/opportunities/opportunity.routes.js";
import { createSmtpAuthDeliveryProvider } from "./modules/auth/smtp-delivery.js";
import { createPlatformAdminRouter } from "./modules/platform-admin/platform-admin.routes.js";
import { requireFeature } from "./modules/platform-admin/feature-gate.js";

export interface AppOptions {
  deliveryProvider?: AuthDeliveryProvider;
  loginRateLimit?: number;
  opportunityModeratorIds?: string[];
  opportunityRateLimit?: number;
  opportunitySensitiveRateLimit?: number;
}

export function createApp(options: AppOptions = {}) {
  const app = express();

  app.disable("x-powered-by");
  if (env.TRUST_PROXY_HOPS > 0) app.set("trust proxy", env.TRUST_PROXY_HOPS);
  app.use(helmet());
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || env.CORS_ORIGINS.includes(origin)) {
          callback(null, true);
          return;
        }

        callback(new AppError(403, "CORS_ORIGIN_DENIED", "This origin is not allowed."));
      },
      credentials: true,
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization"],
      optionsSuccessStatus: 204,
    }),
  );
  app.use(cookieParser());
  app.use(express.json({ limit: "1mb" }));
  app.use("/api", healthRouter);
  app.use("/api/platform-admin", createPlatformAdminRouter());
  const deliveryProvider = options.deliveryProvider ?? (env.EMAIL_SMTP_HOST && env.EMAIL_SMTP_USER && env.EMAIL_SMTP_PASSWORD && env.EMAIL_FROM_ADDRESS
    ? createSmtpAuthDeliveryProvider({
        host: env.EMAIL_SMTP_HOST,
        port: env.EMAIL_SMTP_PORT,
        secure: env.EMAIL_SMTP_SECURE,
        username: env.EMAIL_SMTP_USER,
        password: env.EMAIL_SMTP_PASSWORD,
        fromAddress: env.EMAIL_FROM_ADDRESS,
        fromName: env.EMAIL_FROM_NAME,
        publicAppUrl: env.PUBLIC_APP_URL,
      })
    : undefined);
  app.use("/api/auth", createAuthRouter({ ...options, ...(deliveryProvider ? { deliveryProvider } : {}) }));
  app.use("/api/communities", requireFeature("features.communities"), createCommunityRouter());
  app.use("/api/opportunities", requireFeature("features.opportunities"), createOpportunityRouter(options.opportunityModeratorIds ?? env.OPPORTUNITY_MODERATOR_IDS, { ...(options.opportunityRateLimit !== undefined ? { regularLimit: options.opportunityRateLimit } : {}), ...(options.opportunitySensitiveRateLimit !== undefined ? { sensitiveLimit: options.opportunitySensitiveRateLimit } : {}) }));
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

export const app = createApp();
