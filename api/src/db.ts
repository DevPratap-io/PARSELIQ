import mongoose from "mongoose";
import { config } from "./config.js";
import { logger } from "./lib/logger.js";

let memoryServer: { stop: () => Promise<boolean | void> } | null = null;

export async function connectDb(uriOverride?: string) {
  let uri = uriOverride ?? config.mongoUri;
  if (!uri) {
    if (config.isProd) throw new Error("MONGODB_URI is required in production");
    const { MongoMemoryServer } = await import("mongodb-memory-server");
    const mem = await MongoMemoryServer.create();
    memoryServer = mem;
    uri = mem.getUri();
    logger.warn(
      "MONGODB_URI not set — using a temporary in-memory database. Data is lost on restart.",
    );
  }
  mongoose.set("strictQuery", true);
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 15000 });
  // Text and TTL indexes are declared on the schemas; build them once on boot.
  await Promise.all(mongoose.modelNames().map((n) => mongoose.model(n).syncIndexes().catch(() => undefined)));
  logger.info({ db: mongoose.connection.name }, "[db] connected");
}

export async function disconnectDb() {
  await mongoose.disconnect();
  await memoryServer?.stop();
  memoryServer = null;
}
