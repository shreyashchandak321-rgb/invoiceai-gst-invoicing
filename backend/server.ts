import { createApp } from "./app.js";
import { loadEnv } from "./env.js";
import { connectDB } from "./lib/db.js";
import { clerkVerifier } from "./middleware/auth.js";
import { geminiGenerate } from "./services/ai.js";

/** Real dependencies. Tests call createApp with their own. */
const env = loadEnv();
export const app = createApp({
  env,
  verifyToken: clerkVerifier(env),
  generate: geminiGenerate(env),
  connect: () => connectDB(env.MONGODB_URI),
});
