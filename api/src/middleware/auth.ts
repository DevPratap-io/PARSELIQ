import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { config } from "../config.js";
import { forbidden, unauthorized } from "../lib/errors.js";

export interface AuthedRequest extends Request {
  userId?: string;
  role?: string;
}

/** Reads the bearer access token and attaches the user id to the request. */
export function requireAuth(req: AuthedRequest, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) return next(unauthorized());
  try {
    const payload = jwt.verify(header.slice(7), config.accessSecret) as jwt.JwtPayload;
    req.userId = String(payload.sub);
    req.role = String(payload.role ?? "user");
    next();
  } catch {
    next(unauthorized("Your session expired. Sign in again."));
  }
}

export function requireAdmin(req: AuthedRequest, _res: Response, next: NextFunction) {
  if (req.role !== "admin") return next(forbidden("Admins only"));
  next();
}

/** The authenticated user id, for handlers that run behind `requireAuth`. */
export function uid(req: AuthedRequest): string {
  if (!req.userId) throw unauthorized();
  return req.userId;
}
