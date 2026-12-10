import "dotenv/config";

const str = (name: string, fallback = "") => (process.env[name] ?? fallback).trim();
const num = (name: string, fallback: number) => {
  const v = Number(process.env[name]);
  return Number.isFinite(v) ? v : fallback;
};
const bool = (name: string, fallback = false) => {
  const v = str(name).toLowerCase();
  if (!v) return fallback;
  return v === "1" || v === "true" || v === "yes";
};

const isProd = str("NODE_ENV") === "production";

function secret(name: string, devFallback: string) {
  const v = str(name);
  if (v) return v;
  if (isProd) throw new Error(`Missing required env var ${name}`);
  return devFallback;
}

/**
 * Every integration is optional. When a key is missing the matching feature
 * degrades instead of crashing (see README "Environment variables"), so the
 * whole app can be run and explored before any third-party account exists.
 */
export const config = {
  env: str("NODE_ENV", "development"),
  isProd,
  isTest: str("NODE_ENV") === "test",
  port: num("PORT", 4000),

  // Comma-separated list; the first entry is used for OAuth redirects back to the app.
  clientOrigins: str("CLIENT_ORIGIN", "http://localhost:3000")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
  publicUrl: str("PUBLIC_API_URL", `http://localhost:${num("PORT", 4000)}`),

  mongoUri: str("MONGODB_URI"),

  accessSecret: secret("JWT_ACCESS_SECRET", "dev-only-access-secret-change-me"),
  // Cost of the password hash. 12 is the production default; the test suite
  // lowers it so a busy machine cannot starve the run into timeouts.
  bcryptRounds: Math.min(Math.max(num("BCRYPT_ROUNDS", 12), 4), 15),
  accessTtl: str("ACCESS_TOKEN_TTL", "15m"),
  refreshTtlMs: num("REFRESH_TOKEN_TTL_DAYS", 30) * 24 * 60 * 60 * 1000,
  cookieDomain: str("COOKIE_DOMAIN") || undefined,

  google: {
    clientId: str("GOOGLE_CLIENT_ID"),
    clientSecret: str("GOOGLE_CLIENT_SECRET"),
    get enabled() {
      return Boolean(this.clientId && this.clientSecret);
    },
    get redirectUri() {
      return str("GOOGLE_REDIRECT_URI", `${str("PUBLIC_API_URL", `http://localhost:${num("PORT", 4000)}`)}/api/auth/google/callback`);
    },
  },

  storage: {
    bucket: str("S3_BUCKET"),
    endpoint: str("S3_ENDPOINT"),
    region: str("S3_REGION", "auto"),
    accessKeyId: str("S3_ACCESS_KEY_ID"),
    secretAccessKey: str("S3_SECRET_ACCESS_KEY"),
    forcePathStyle: bool("S3_FORCE_PATH_STYLE", true),
    maxUploadBytes: num("MAX_UPLOAD_MB", 25) * 1024 * 1024,
    get enabled() {
      return Boolean(this.bucket && this.accessKeyId && this.secretAccessKey);
    },
  },

  gemini: {
    apiKey: str("GEMINI_API_KEY"),
    chatModel: str("GEMINI_CHAT_MODEL", "gemini-2.5-flash"),
    embedModel: str("GEMINI_EMBED_MODEL", "gemini-embedding-001"),
    embedDimensions: num("GEMINI_EMBED_DIMENSIONS", 768),
    dailyRequestLimit: num("AI_DAILY_REQUEST_LIMIT", 100),
    cacheTtlMs: num("AI_CACHE_TTL_HOURS", 24 * 7) * 60 * 60 * 1000,
    get enabled() {
      return Boolean(this.apiKey);
    },
  },

  vector: {
    // Name of an Atlas Vector Search index on `chunks.embedding`. When empty,
    // similarity is computed in-process (fine for a single document's chunks).
    atlasIndex: str("ATLAS_VECTOR_INDEX"),
  },

  resend: {
    apiKey: str("RESEND_API_KEY"),
    from: str("EMAIL_FROM", "ParseIQ <onboarding@resend.dev>"),
    get enabled() {
      return Boolean(this.apiKey);
    },
  },

  sentryDsn: str("SENTRY_DSN"),
  logLevel: str("LOG_LEVEL", isProd ? "info" : "debug"),
  trustProxy: bool("TRUST_PROXY", isProd),
} as const;

export const webUrl = config.clientOrigins[0] ?? "http://localhost:3000";
