import pino from "pino";

/** JSON to stdout, which Vercel captures. Log ids and outcomes, never request bodies or tokens. */
export const logger = pino({
  level: process.env.LOG_LEVEL || "info",
  base: undefined,
  redact: ["authorization", "*.authorization", "token", "*.token", "prompt", "*.prompt"],
});
