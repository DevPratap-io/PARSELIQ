import crypto from "node:crypto";
import { config } from "../config.js";
import { badRequest, unavailable } from "../lib/errors.js";

const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const USERINFO_URL = "https://www.googleapis.com/oauth2/v3/userinfo";

export interface GoogleProfile {
  sub: string;
  email: string;
  emailVerified: boolean;
  name: string;
  picture?: string;
}

/**
 * Signed state, so the callback can verify the request started here and
 * recover where the user wanted to land, without server-side storage.
 */
export function makeState(returnTo: string): string {
  const payload = Buffer.from(
    JSON.stringify({ r: returnTo, n: crypto.randomBytes(8).toString("hex"), t: Date.now() }),
  ).toString("base64url");
  const sig = crypto.createHmac("sha256", config.accessSecret).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function readState(state: string): { returnTo: string } {
  const [payload, sig] = state.split(".");
  if (!payload || !sig) throw badRequest("Invalid sign-in state");
  const expected = crypto
    .createHmac("sha256", config.accessSecret)
    .update(payload)
    .digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    throw badRequest("Invalid sign-in state");
  }
  const parsed = JSON.parse(Buffer.from(payload, "base64url").toString()) as {
    r?: string;
    t?: number;
  };
  if (!parsed.t || Date.now() - parsed.t > 10 * 60 * 1000) {
    throw badRequest("This sign-in link expired. Try again.");
  }
  return { returnTo: parsed.r ?? "/dashboard" };
}

export function authorizeUrl(state: string): string {
  if (!config.google.enabled) {
    throw unavailable("Google sign-in is not configured on this server.");
  }
  const params = new URLSearchParams({
    client_id: config.google.clientId,
    redirect_uri: config.google.redirectUri,
    response_type: "code",
    scope: "openid email profile",
    state,
    access_type: "online",
    prompt: "select_account",
  });
  return `${AUTH_URL}?${params}`;
}

export async function exchangeCode(code: string): Promise<GoogleProfile> {
  if (!config.google.enabled) {
    throw unavailable("Google sign-in is not configured on this server.");
  }
  const tokenRes = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: config.google.clientId,
      client_secret: config.google.clientSecret,
      redirect_uri: config.google.redirectUri,
      grant_type: "authorization_code",
    }),
  });
  if (!tokenRes.ok) throw badRequest("Google sign-in failed. Try again.");
  const { access_token } = (await tokenRes.json()) as { access_token?: string };
  if (!access_token) throw badRequest("Google sign-in failed. Try again.");

  const infoRes = await fetch(USERINFO_URL, {
    headers: { Authorization: `Bearer ${access_token}` },
  });
  if (!infoRes.ok) throw badRequest("Could not read your Google profile.");
  const info = (await infoRes.json()) as {
    sub: string;
    email?: string;
    email_verified?: boolean;
    name?: string;
    picture?: string;
  };
  if (!info.email) throw badRequest("Your Google account has no email address.");
  return {
    sub: info.sub,
    email: info.email.toLowerCase(),
    emailVerified: Boolean(info.email_verified),
    name: info.name?.trim() || info.email.split("@")[0],
    picture: info.picture,
  };
}
