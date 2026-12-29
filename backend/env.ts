import { z } from "zod";

const optional = z.preprocess((v) => (v === "" ? undefined : v), z.string().optional());

const schema = z.object({
  NODE_ENV: z.string().default("development"),
  MONGODB_URI: z.string().regex(/^mongodb(\+srv)?:\/\//, "must start with mongodb:// or mongodb+srv://"),
  CLERK_SECRET_KEY: optional,
  CLERK_JWT_KEY: optional,
  APP_ORIGIN: optional,
  GEMINI_API_KEY: optional,
  GEMINI_MODEL: z.preprocess((v) => v || undefined, z.string().default("gemini-3.5-flash-lite")),
  GEMINI_FALLBACK_MODEL: z.preprocess((v) => v || undefined, z.string().default("gemini-3.8-flash")),
  AI_DAILY_LIMIT: z.preprocess((v) => v || undefined, z.coerce.number().int().min(0).default(20)),
  // Per model attempt. Primary + fallback must fit inside the serverless function limit.
  AI_TIMEOUT_MS: z.preprocess((v) => v || undefined, z.coerce.number().int().min(1_000).max(25_000).default(9_000)),
  CRON_SECRET: optional,
  LOG_LEVEL: z.preprocess((v) => v || undefined, z.string().default("info")),
  // Set by Vercel itself when "Automatically expose System Environment Variables" is on.
  VERCEL_URL: optional,
  VERCEL_BRANCH_URL: optional,
  VERCEL_PROJECT_PRODUCTION_URL: optional,
});
export type Env = z.infer<typeof schema>;

/** Fails with the names of the bad variables, never their values. */
export function loadEnv(source: Record<string, string | undefined> = process.env): Env {
  const result = schema.safeParse(source);
  const problems = result.success ? [] : result.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
  if (result.success && !result.data.CLERK_SECRET_KEY && !result.data.CLERK_JWT_KEY) {
    problems.push("CLERK_SECRET_KEY: required (or set CLERK_JWT_KEY)");
  }
  if (!result.success || problems.length) throw new Error(`Invalid environment variables:\n  ${problems.join("\n  ")}`);
  return result.data;
}

/** Origins whose Clerk session tokens we accept (the token's `azp` claim). */
export function allowedOrigins(env: Env): string[] {
  const vercel = [env.VERCEL_URL, env.VERCEL_BRANCH_URL, env.VERCEL_PROJECT_PRODUCTION_URL].filter(Boolean).map((h) => `https://${h}`);
  const own = (env.APP_ORIGIN ?? "").split(",").map((s) => s.trim().replace(/\/+$/, "")).filter(Boolean);
  const local = env.NODE_ENV === "production" ? [] : ["http://localhost:5173"];
  return [...new Set([...own, ...vercel, ...local])];
}
