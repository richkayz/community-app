import { createServer } from "node:http";
import { app } from "./app.js";
import { env } from "./config/env.js";
import { disconnectDatabase } from "./infrastructure/database.js";

const server = createServer(app);
let shuttingDown = false;

server.listen(env.PORT, () => {
  console.info(`CommunityLink API listening on port ${env.PORT}`);
});

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  console.info(`Received ${signal}; shutting down gracefully.`);

  const forceExitTimer = setTimeout(() => {
    console.error("Graceful shutdown timed out.");
    process.exit(1);
  }, 10_000);
  forceExitTimer.unref();

  server.close(async (serverError) => {
    try {
      await disconnectDatabase();
      clearTimeout(forceExitTimer);
      if (serverError) throw serverError;
      process.exitCode = 0;
    } catch (error) {
      clearTimeout(forceExitTimer);
      console.error("Backend shutdown failed", {
        errorName: error instanceof Error ? error.name : "UnknownError",
      });
      process.exitCode = 1;
    }
  });

  server.closeIdleConnections();
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
