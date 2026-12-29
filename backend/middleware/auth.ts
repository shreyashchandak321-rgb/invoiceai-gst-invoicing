import { verifyToken } from "@clerk/backend";
import type { RequestHandler } from "express";
import { allowedOrigins, type Env } from "../env.js";
import { HttpError } from "../lib/errors.js";

declare module "express-serve-static-core" {
  interface Request {
    /** Clerk user id. Only ever set from a verified token. */
    userId: string;
    requestId: string;
  }
}

/** Returns the user id, or throws if the token is not genuine. */
export type TokenVerifier = (token: string) => Promise<string>;

export function clerkVerifier(env: Env): TokenVerifier {
  const authorizedParties = allowedOrigins(env);
  // An empty list would make Clerk skip the origin check entirely.
  if (authorizedParties.length === 0) throw new Error("Invalid environment variables:\n  APP_ORIGIN: required");
  return async (token) => {
    const claims = await verifyToken(token, {
      ...(env.CLERK_JWT_KEY ? { jwtKey: env.CLERK_JWT_KEY.replace(/\\n/g, "\n") } : { secretKey: env.CLERK_SECRET_KEY }),
      authorizedParties,
    });
    return claims.sub;
  };
}

/** The one auth middleware. It fails closed: no valid token, no request. */
export function requireAuth(verify: TokenVerifier): RequestHandler {
  return async (req, _res, next) => {
    const token = /^Bearer (\S+)$/.exec(req.get("authorization") ?? "")?.[1];
    if (!token) throw new HttpError(401, "unauthenticated", "Sign in to continue");
    let userId: string;
    try {
      userId = await verify(token);
    } catch {
      throw new HttpError(401, "unauthenticated", "Your session has expired. Sign in again.");
    }
    if (!userId) throw new HttpError(401, "unauthenticated", "Sign in to continue");
    req.userId = userId;
    next();
  };
}
