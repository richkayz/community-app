import type { RequestHandler } from "express";
import { prisma } from "../../infrastructure/database.js";
import { AppError } from "../../middleware/errors.js";

export function requireFeature(key: "features.communities" | "features.opportunities"): RequestHandler {
  return async (_request, _response, next) => {
    try {
      const setting = await prisma.platformSetting.findUnique({ where: { key }, select: { value: true } });
      if (setting?.value === false) {
        next(new AppError(503, "FEATURE_UNAVAILABLE", "This CommunityLink feature is temporarily unavailable."));
        return;
      }
      next();
    } catch (error) {
      next(error);
    }
  };
}
