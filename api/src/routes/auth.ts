import { Router } from "express";
import bcrypt from "bcryptjs";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { config, webUrl } from "../config.js";
import { asyncHandler, badRequest, conflict, notFound, unauthorized } from "../lib/errors.js";
import { logger } from "../lib/logger.js";
import { param } from "../lib/params.js";
import { parse } from "../lib/validate.js";
import {
  REFRESH_COOKIE,
  clearRefreshCookie,
  hashToken,
  randomToken,
  signAccessToken,
  startSession,
} from "../lib/tokens.js";
import { requireAuth, uid, type AuthedRequest } from "../middleware/auth.js";
import { PasswordReset } from "../models/PasswordReset.js";
import { Session } from "../models/Session.js";
import { User, publicUser } from "../models/User.js";
import { sendPasswordReset, sendWelcome } from "../services/email.js";
import { authorizeUrl, exchangeCode, makeState, readState } from "../services/google.js";

export const authRouter = Router();

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: config.isTest ? 1000 : 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many attempts. Try again in a few minutes." },
});

const emailField = z.string().trim().toLowerCase().email("Enter a valid email address");
const passwordField = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(128, "Password is too long");

const registerSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(100),
  email: emailField,
  password: passwordField,
});
const loginSchema = z.object({ email: emailField, password: z.string().min(1, "Enter your password") });

/** Tells the frontend which optional sign-in methods this server supports. */
authRouter.get("/providers", (_req, res) => {
  res.json({ google: config.google.enabled, passwordReset: true, emailDelivery: config.resend.enabled });
});

authRouter.post(
  "/register",
  limiter,
  asyncHandler(async (req, res) => {
    const { name, email, password } = parse(registerSchema, req.body);
    if (await User.exists({ email })) {
      throw conflict("An account with this email already exists");
    }
    const user = await User.create({
      name,
      email,
      passwordHash: await bcrypt.hash(password, config.bcryptRounds),
    });
    await startSession(res, req, String(user._id));
    void sendWelcome(email, name).catch(() => undefined);
    res.status(201).json({
      user: publicUser(user),
      accessToken: signAccessToken(String(user._id), user.role ?? "user"),
    });
  }),
);

// Constant-ish work for unknown emails, so timing does not reveal accounts.
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", config.bcryptRounds);

authRouter.post(
  "/login",
  limiter,
  asyncHandler(async (req, res) => {
    const { email, password } = parse(loginSchema, req.body);
    const user = await User.findOne({ email });
    const ok = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !ok) {
      if (user && !user.passwordHash) {
        throw unauthorized("This account uses Google sign-in. Continue with Google instead.");
      }
      throw unauthorized("Incorrect email or password");
    }
    await startSession(res, req, String(user._id));
    res.json({
      user: publicUser(user),
      accessToken: signAccessToken(String(user._id), user.role ?? "user"),
    });
  }),
);

// Rotates the refresh token and returns a fresh access token.
authRouter.post(
  "/refresh",
  asyncHandler(async (req, res) => {
    const token = req.cookies?.[REFRESH_COOKIE];
    if (!token) throw unauthorized("No session");
    const session = await Session.findOneAndDelete({ tokenHash: hashToken(token) });
    if (!session || session.expiresAt < new Date()) {
      clearRefreshCookie(res);
      throw unauthorized("Your session expired. Sign in again.");
    }
    const user = await User.findById(session.user);
    if (!user) {
      clearRefreshCookie(res);
      throw unauthorized("Your session expired. Sign in again.");
    }
    await startSession(res, req, String(user._id));
    res.json({
      user: publicUser(user),
      accessToken: signAccessToken(String(user._id), user.role ?? "user"),
    });
  }),
);

authRouter.post(
  "/logout",
  asyncHandler(async (req, res) => {
    const token = req.cookies?.[REFRESH_COOKIE];
    if (token) await Session.deleteOne({ tokenHash: hashToken(token) });
    clearRefreshCookie(res);
    res.json({ ok: true });
  }),
);

authRouter.post(
  "/logout-all",
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    await Session.deleteMany({ user: uid(req) });
    clearRefreshCookie(res);
    res.json({ ok: true });
  }),
);

authRouter.get(
  "/me",
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const user = await User.findById(uid(req));
    if (!user) throw unauthorized();
    res.json({ user: publicUser(user) });
  }),
);

authRouter.patch(
  "/me",
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const body = parse(
      z.object({ name: z.string().trim().min(1, "Name is required").max(100).optional() }),
      req.body,
    );
    const user = await User.findByIdAndUpdate(uid(req), body, { returnDocument: "after" });
    if (!user) throw unauthorized();
    res.json({ user: publicUser(user) });
  }),
);

authRouter.post(
  "/change-password",
  requireAuth,
  limiter,
  asyncHandler(async (req: AuthedRequest, res) => {
    const { currentPassword, newPassword } = parse(
      z.object({ currentPassword: z.string().optional(), newPassword: passwordField }),
      req.body,
    );
    const user = await User.findById(uid(req));
    if (!user) throw unauthorized();
    // Google-only accounts set their first password without a current one.
    if (user.passwordHash) {
      const ok = await bcrypt.compare(currentPassword ?? "", user.passwordHash);
      if (!ok) throw badRequest("Your current password is incorrect", { currentPassword: ["Incorrect password"] });
    }
    user.passwordHash = await bcrypt.hash(newPassword, config.bcryptRounds);
    await user.save();
    // Every other device must sign in again.
    const current = req.cookies?.[REFRESH_COOKIE];
    await Session.deleteMany({
      user: user._id,
      ...(current ? { tokenHash: { $ne: hashToken(current) } } : {}),
    });
    res.json({ ok: true, user: publicUser(user) });
  }),
);

authRouter.get(
  "/sessions",
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const current = req.cookies?.[REFRESH_COOKIE];
    const currentHash = current ? hashToken(current) : null;
    const rows = await Session.find({ user: uid(req) }).sort({ createdAt: -1 }).lean();
    res.json({
      sessions: rows.map((s) => ({
        id: String(s._id),
        userAgent: s.userAgent ?? "Unknown device",
        ip: s.ip ?? null,
        createdAt: s.createdAt,
        expiresAt: s.expiresAt,
        current: currentHash === s.tokenHash,
      })),
    });
  }),
);

authRouter.delete(
  "/sessions/:id",
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const result = await Session.deleteOne({ _id: param(req, "id"), user: uid(req) });
    if (!result.deletedCount) throw notFound("That session no longer exists");
    res.json({ ok: true });
  }),
);

/* ---------------------------------------------------------------- password reset */

authRouter.post(
  "/forgot-password",
  limiter,
  asyncHandler(async (req, res) => {
    const { email } = parse(z.object({ email: emailField }), req.body);
    const user = await User.findOne({ email });
    // Always answer the same way, so the endpoint cannot enumerate accounts.
    if (user) {
      const token = randomToken();
      await PasswordReset.create({
        user: user._id,
        tokenHash: hashToken(token),
        expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      });
      const link = `${webUrl}/reset-password?token=${token}`;
      const { sent } = await sendPasswordReset(email, user.name, link);
      if (!sent) logger.info({ link }, "password reset link (email not delivered)");
    }
    res.json({ ok: true });
  }),
);

authRouter.post(
  "/reset-password",
  limiter,
  asyncHandler(async (req, res) => {
    const { token, password } = parse(
      z.object({ token: z.string().min(10, "This reset link is invalid"), password: passwordField }),
      req.body,
    );
    const row = await PasswordReset.findOne({ tokenHash: hashToken(token) });
    if (!row || row.usedAt || row.expiresAt < new Date()) {
      throw badRequest("This reset link is invalid or has expired. Request a new one.");
    }
    const user = await User.findById(row.user);
    if (!user) throw badRequest("This reset link is no longer valid.");
    user.passwordHash = await bcrypt.hash(password, config.bcryptRounds);
    await user.save();
    row.usedAt = new Date();
    await row.save();
    // Resetting a password signs out every device.
    await Session.deleteMany({ user: user._id });
    await startSession(res, req, String(user._id));
    res.json({
      user: publicUser(user),
      accessToken: signAccessToken(String(user._id), user.role ?? "user"),
    });
  }),
);

/* ------------------------------------------------------------------ google oauth */

authRouter.get(
  "/google",
  asyncHandler(async (req, res) => {
    const returnTo = typeof req.query.returnTo === "string" ? req.query.returnTo : "/dashboard";
    // Only same-site paths, never an absolute URL supplied by a caller.
    const safe = returnTo.startsWith("/") && !returnTo.startsWith("//") ? returnTo : "/dashboard";
    res.redirect(authorizeUrl(makeState(safe)));
  }),
);

authRouter.get(
  "/google/callback",
  asyncHandler(async (req, res) => {
    const fail = (message: string) =>
      res.redirect(`${webUrl}/login?error=${encodeURIComponent(message)}`);

    if (typeof req.query.error === "string") return fail("Google sign-in was cancelled.");
    const code = req.query.code;
    const state = req.query.state;
    if (typeof code !== "string" || typeof state !== "string") {
      return fail("Google sign-in failed. Try again.");
    }

    let returnTo = "/dashboard";
    try {
      returnTo = readState(state).returnTo;
      const profile = await exchangeCode(code);

      let user = await User.findOne({ googleId: profile.sub });
      if (!user) {
        user = await User.findOne({ email: profile.email });
        if (user) {
          // Link Google to the existing password account.
          user.googleId = profile.sub;
          user.avatarUrl ??= profile.picture;
          user.emailVerified = user.emailVerified || profile.emailVerified;
          await user.save();
        } else {
          user = await User.create({
            name: profile.name,
            email: profile.email,
            googleId: profile.sub,
            avatarUrl: profile.picture,
            emailVerified: profile.emailVerified,
          });
          void sendWelcome(profile.email, profile.name).catch(() => undefined);
        }
      }
      await startSession(res, req, String(user._id));
      return res.redirect(`${webUrl}${returnTo}`);
    } catch (err) {
      logger.warn({ err }, "google callback failed");
      return fail(err instanceof Error ? err.message : "Google sign-in failed.");
    }
  }),
);
