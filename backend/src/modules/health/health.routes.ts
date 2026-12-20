import { Router } from "express";
import { prisma } from "../../infrastructure/database.js";

export const healthRouter = Router();

healthRouter.get("/health", async (_request, response) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    response.status(200).json({
      status: "ok",
      services: { api: "ok", database: "ok" },
    });
  } catch {
    console.error("Health check database query failed");
    response.status(503).json({
      status: "error",
      services: { api: "ok", database: "unavailable" },
    });
  }
});
