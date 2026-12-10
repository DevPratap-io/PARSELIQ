process.env.NODE_ENV = "test";
process.env.JWT_ACCESS_SECRET ??= "test-secret-for-vitest-only";
process.env.MONGODB_URI = "";
process.env.LOG_LEVEL = "silent";
// A real hash, just a cheap one: 12 rounds makes the suite time out whenever
// the machine is busy, and nothing here is testing the cost factor.
process.env.BCRYPT_ROUNDS = "6";
// Tests must never reach a real third-party service.
process.env.GEMINI_API_KEY = "";
process.env.RESEND_API_KEY = "";
process.env.GOOGLE_CLIENT_ID = "";
process.env.GOOGLE_CLIENT_SECRET = "";
process.env.S3_BUCKET = "";
