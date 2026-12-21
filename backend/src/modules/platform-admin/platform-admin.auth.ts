import type { RequestHandler } from "express";
import { prisma } from "../../infrastructure/database.js";

export const requirePlatformAdmin: RequestHandler = async (_request, response, next) => {
  const userId = response.locals.auth?.userId as string | undefined;
  if (!userId) {
    response.status(401).json({ error: { code: "AUTHENTICATION_REQUIRED", message: "Sign in to continue." } });
    return;
  }
  const assignment = await prisma.platformRoleAssignment.findFirst({ where: { userId, user: { status: "ACTIVE", deletedAt: null } }, select: { role: true } });
  if (!assignment) {
    response.status(403).json({ error: { code: "PLATFORM_ADMIN_REQUIRED", message: "Platform administration access is required." } });
    return;
  }
  response.locals.platformRole = assignment.role;
  next();
};

export const requireSuperAdmin: RequestHandler = (_request, response, next) => {
  if (response.locals.platformRole !== "SUPER_ADMIN") {
    response.status(403).json({ error: { code: "SUPER_ADMIN_REQUIRED", message: "Super Admin access is required." } });
    return;
  }
  next();
};
