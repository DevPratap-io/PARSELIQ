import express from "express";
import cookieParser from "cookie-parser";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import mongoose from "mongoose";
import { config } from "./config.js";
import { errorHandler, notFoundHandler } from "./middleware/error.js";
import { aiRouter } from "./routes/ai.js";
import { authRouter } from "./routes/auth.js";
import { commentsRouter } from "./routes/comments.js";
import { documentsRouter } from "./routes/documents.js";
import { foldersRouter } from "./routes/folders.js";
import { aiEnabled } from "./services/gemini.js";
import { activeDriver } from "./services/storage.js";

export function createApp() {
  const app = express();
  if (config.trustProxy) app.set("trust proxy", 1);

  app.use(
    helmet({
      // The API serves JSON and file streams only; a strict CSP here would
      // have no effect on the separately hosted frontend.
      contentSecurityPolicy: false,
      crossOriginResourcePolicy: { policy: "cross-origin" },
    }),
  );
  app.use(
    cors({
      origin(origin, cb) {
        if (!origin || config.clientOrigins.includes(origin)) return cb(null, true);
        cb(new Error("Origin not allowed"));
      },
      credentials: true,
    }),
  );
  app.use(express.json({ limit: "4mb" }));
  app.use(express.urlencoded({ extended: true, limit: "1mb" }));
  app.use(cookieParser());

  // Broad safety net; per-route limits are stricter where it matters.
  app.use(
    "/api",
    rateLimit({
      windowMs: 60 * 1000,
      limit: config.isTest ? 100000 : 300,
      standardHeaders: true,
      legacyHeaders: false,
      message: { error: "Too many requests. Slow down a moment." },
    }),
  );

  app.get("/api/health", (_req, res) => {
    res.json({
      ok: mongoose.connection.readyState === 1,
      env: config.env,
      db: ["disconnected", "connected", "connecting", "disconnecting"][mongoose.connection.readyState] ?? "unknown",
      features: {
        ai: aiEnabled(),
        google: config.google.enabled,
        email: config.resend.enabled,
        storage: activeDriver(),
        vectorSearch: config.vector.atlasIndex ? "atlas" : "in-process",
      },
    });
  });

  app.use("/api/auth", authRouter);
  app.use("/api/folders", foldersRouter);
  app.use("/api/documents", documentsRouter);
  app.use("/api/ai", aiRouter);
  app.use("/api/comments", commentsRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
