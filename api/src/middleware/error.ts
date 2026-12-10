import type { NextFunction, Request, Response } from "express";
import { MulterError } from "multer";
import { HttpError } from "../lib/errors.js";
import { logger } from "../lib/logger.js";

export function notFoundHandler(_req: Request, res: Response) {
  res.status(404).json({ error: "Not found" });
}

/** Maps known errors onto clean responses and never leaks internals. */
export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
) {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message, fields: err.fields });
  }
  if (err instanceof MulterError) {
    const message =
      err.code === "LIMIT_FILE_SIZE"
        ? "That file is larger than the upload limit."
        : "That upload could not be accepted.";
    return res.status(413).json({ error: message });
  }
  // Duplicate key from a unique index.
  if (typeof err === "object" && err && (err as { code?: number }).code === 11000) {
    return res.status(409).json({ error: "That already exists." });
  }
  if (err instanceof Error && err.name === "ValidationError") {
    return res.status(400).json({ error: "Invalid input" });
  }
  if (err instanceof Error && err.name === "CastError") {
    return res.status(400).json({ error: "Invalid identifier" });
  }
  logger.error({ err }, "unhandled error");
  res.status(500).json({ error: "Something went wrong" });
}
