import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import type { Request, Response } from "express";
import { config } from "../config.js";
import { Session } from "../models/Session.js";

export const REFRESH_COOKIE = "piq_refresh";

export const randomToken = () => crypto.randomBytes(48).toString("base64url");

export const hashToken = (t: string) => crypto.createHash("sha256").update(t).digest("hex");

export function signAccessToken(userId: string, role: string) {
  return jwt.sign({ sub: userId, role }, config.accessSecret, {
    expiresIn: config.accessTtl as jwt.SignOptions["expiresIn"],
  });
}

const cookieOpts = {
  httpOnly: true,
  secure: config.isProd,
  sameSite: (config.isProd ? "none" : "lax") as "none" | "lax",
  // The cookie is only ever sent to the auth routes that need it.
  path: "/api/auth",
  domain: config.cookieDomain,
};

export const clientIp = (req: Request) =>
  (req.headers["x-forwarded-for"] as string | undefined)?.split(",")[0]?.trim() ?? req.ip;

export async function startSession(res: Response, req: Request, userId: string) {
  const token = randomToken();
  await Session.create({
    user: userId,
    tokenHash: hashToken(token),
    userAgent: String(req.headers["user-agent"] ?? "").slice(0, 300),
    ip: clientIp(req),
    expiresAt: new Date(Date.now() + config.refreshTtlMs),
  });
  res.cookie(REFRESH_COOKIE, token, { ...cookieOpts, maxAge: config.refreshTtlMs });
  return token;
}

export function clearRefreshCookie(res: Response) {
  res.clearCookie(REFRESH_COOKIE, cookieOpts);
}
