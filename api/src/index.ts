import { createServer } from "node:http";
import { config } from "./config.js";
import { connectDb, disconnectDb } from "./db.js";
import { logger } from "./lib/logger.js";
import { createApp } from "./app.js";
import { attachRealtime } from "./services/realtime.js";
import { aiEnabled } from "./services/gemini.js";
import { activeDriver } from "./services/storage.js";

await connectDb();

const server = createServer(createApp());
attachRealtime(server);

server.listen(config.port, () => {
  logger.info(`[api] listening on http://localhost:${config.port}`);
  logger.info(
    {
      ai: aiEnabled() ? config.gemini.chatModel : "disabled (set GEMINI_API_KEY)",
      storage: activeDriver(),
      google: config.google.enabled ? "enabled" : "disabled",
      email: config.resend.enabled ? "resend" : "logged to console",
      vectorSearch: config.vector.atlasIndex ? "atlas" : "in-process",
    },
    "[api] features",
  );
});

async function shutdown(signal: string) {
  logger.info({ signal }, "[api] shutting down");
  server.close();
  await disconnectDb().catch(() => undefined);
  process.exit(0);
}
process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("unhandledRejection", (err) => logger.error({ err }, "unhandled rejection"));
