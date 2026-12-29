import type { Request, RequestHandler } from "express";
import { HttpError } from "../lib/errors.js";
import { isDuplicateKey } from "../lib/db.js";
import { RateLimit } from "../models/index.js";

export async function consume(name: string, subject: string, limit: number, windowMs: number): Promise<number> {
  const windowStart = Math.floor(Date.now() / windowMs) * windowMs;
  const hit = () =>
    RateLimit.findOneAndUpdate(
      { _id: `${name}:${subject}:${windowStart}` },
      { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date(windowStart + windowMs) } },
      { upsert: true, returnDocument: "after" },
    ).lean();
  // Two first requests can race to insert the counter; the loser just increments it.
  const row = await hit().catch((err: unknown) => {
    if (isDuplicateKey(err)) return hit();
    throw err;
  });
  const count = row?.count ?? 1;
  if (count > limit) throw new HttpError(429, "rate_limited", "Too many requests. Please try again later.");
  return limit - count;
}

export function rateLimit(name: string, limit: number, windowMs: number, subject: (req: Request) => string): RequestHandler {
  return async (req, _res, next) => {
    await consume(name, subject(req), limit, windowMs);
    next();
  };
}
