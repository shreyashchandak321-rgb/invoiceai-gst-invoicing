import { randomUUID, timingSafeEqual } from "node:crypto";
import express, { type ErrorRequestHandler, type Request } from "express";
import helmet from "helmet";
import mongoose from "mongoose";
import { z, ZodError } from "zod";
import { todayIST } from "../shared/dates.js";
import { aiRequestSchema, CURRENCIES, invoiceSchema, listQuerySchema, paymentSchema, profileSchema, recurringSchema } from "../shared/schemas.js";
import type { Env } from "./env.js";
import { HttpError, notFound } from "./lib/errors.js";
import { logger } from "./lib/logger.js";
import { requireAuth, type TokenVerifier } from "./middleware/auth.js";
import { consume, rateLimit } from "./middleware/rateLimit.js";
import { draftFromNote, type Generate } from "./services/ai.js";
import { MAX_IMAGE_BYTES } from "./services/assets.js";
import { requestRegistration } from "./services/compliance.js";
import * as invoices from "./services/invoices.js";
import { getProfile, saveProfile, setAsset } from "./services/profile.js";
import * as recurring from "./services/recurring.js";
import * as reports from "./services/reports.js";

export interface Deps {
  env: Pick<Env, "CRON_SECRET" | "AI_DAILY_LIMIT">;
  verifyToken: TokenVerifier;
  generate: Generate | null;
  connect: () => Promise<void>;
}

const DAY = 24 * 60 * 60 * 1000;
const assetKind = z.enum(["logo", "signature", "stamp"]);
const month = z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/, "Use YYYY-MM");
const param = (req: Request, name: string) => String(req.params[name] ?? "");

function sameSecret(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function createApp({ env, verifyToken, generate, connect }: Deps) {
  const app = express();
  // Vercel is the one proxy in front of us, and it overwrites X-Forwarded-For.
  app.set("trust proxy", 1);
  app.use(helmet());

  app.use((req, res, next) => {
    const started = performance.now();
    req.requestId = randomUUID();
    res.set({ "x-request-id": req.requestId, "cache-control": "no-store" });
    res.on("finish", () => {
      // The route pattern, not the URL: share tokens must not end up in logs.
      const route = req.route ? `${req.baseUrl}${String(req.route.path)}` : "unmatched";
      logger.info({ requestId: req.requestId, method: req.method, route, status: res.statusCode, ms: Math.round(performance.now() - started), userId: req.userId }, "request");
    });
    next();
  });

  /** Is the function up? Touches nothing else. */
  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok" });
  });
  /** Can it do its job? Checks the database for real. */
  app.get("/api/ready", async (_req, res) => {
    try {
      await connect();
      await mongoose.connection.db!.admin().ping();
      res.json({ status: "ready", database: "ok", ai: generate ? "configured" : "off", cron: env.CRON_SECRET ? "configured" : "off" });
    } catch (err) {
      logger.error({ err: { name: (err as Error).name } }, "readiness check failed");
      res.status(503).json({ status: "not_ready", database: "unreachable" });
    }
  });

  app.get("/api/cron/recurring", async (req, res) => {
    if (!env.CRON_SECRET || !sameSecret(req.get("authorization") ?? "", `Bearer ${env.CRON_SECRET}`)) {
      throw new HttpError(401, "unauthenticated", "Not allowed");
    }
    await connect();
    const result = await recurring.runDue(todayIST());
    logger.info(result, "recurring run");
    res.json(result);
  });

  app.use("/api", express.json({ limit: "200kb" }));

  app.get("/api/public/invoices/:token", async (_req, _res, next) => { await connect(); next(); },
    rateLimit("public", 60, 60_000, (req) => req.ip ?? "unknown"),
    async (req, res) => { res.json(await invoices.getShared(param(req, "token"))); });

  // ── Everything below needs a signed-in user ──
  const api = express.Router();
  api.use(requireAuth(verifyToken), async (_req, _res, next) => { await connect(); next(); });

  api.get("/profile", async (req, res) => { res.json(await getProfile(req.userId)); });
  api.put("/profile", async (req, res) => { res.json(await saveProfile(req.userId, profileSchema.parse(req.body))); });
  api.put("/profile/assets/:kind", express.raw({ type: ["image/png", "image/jpeg"], limit: MAX_IMAGE_BYTES }), async (req, res) => {
    const kind = assetKind.parse(req.params.kind);
    if (!Buffer.isBuffer(req.body)) throw new HttpError(415, "invalid_image", "Upload a PNG or JPEG image");
    res.json(await setAsset(req.userId, kind, req.body));
  });
  api.delete("/profile/assets/:kind", async (req, res) => { res.json(await setAsset(req.userId, assetKind.parse(req.params.kind), null)); });

  api.get("/invoices", async (req, res) => { res.json(await invoices.listInvoices(req.userId, listQuerySchema.parse(req.query))); });
  api.post("/invoices", async (req, res) => { res.status(201).json(await invoices.createDraft(req.userId, invoiceSchema.parse(req.body))); });
  api.get("/invoices/:id", async (req, res) => { res.json(await invoices.getInvoice(req.userId, param(req, "id"))); });
  api.put("/invoices/:id", async (req, res) => { res.json(await invoices.updateDraft(req.userId, param(req, "id"), invoiceSchema.parse(req.body))); });
  api.delete("/invoices/:id", async (req, res) => { await invoices.deleteDraft(req.userId, param(req, "id")); res.status(204).end(); });
  api.post("/invoices/:id/issue", async (req, res) => { res.json(await invoices.issueInvoice(req.userId, param(req, "id"))); });
  api.post("/invoices/:id/cancel", async (req, res) => { res.json(await invoices.cancelInvoice(req.userId, param(req, "id"))); });
  api.post("/invoices/:id/payments", async (req, res) => { res.json(await invoices.addPayment(req.userId, param(req, "id"), paymentSchema.parse(req.body))); });
  api.delete("/invoices/:id/payments/:paymentId", async (req, res) => { res.json(await invoices.removePayment(req.userId, param(req, "id"), param(req, "paymentId"))); });
  api.post("/invoices/:id/share", async (req, res) => { res.json(await invoices.shareInvoice(req.userId, param(req, "id"))); });
  api.delete("/invoices/:id/share", async (req, res) => { res.json(await invoices.unshareInvoice(req.userId, param(req, "id"))); });

  api.post("/invoices/:id/compliance/:kind", async (req) => requestRegistration(await invoices.getInvoice(req.userId, param(req, "id")), z.enum(["einvoice", "ewaybill"]).parse(req.params.kind)));

  api.get("/recurring", async (req, res) => { res.json(await recurring.listRecurring(req.userId)); });
  api.post("/recurring", async (req, res) => { res.status(201).json(await recurring.createRecurring(req.userId, recurringSchema.parse(req.body))); });
  api.patch("/recurring/:id", async (req, res) => { res.json(await recurring.setActive(req.userId, param(req, "id"), z.strictObject({ active: z.boolean() }).parse(req.body).active)); });
  api.delete("/recurring/:id", async (req, res) => { await recurring.deleteRecurring(req.userId, param(req, "id")); res.status(204).end(); });

  api.get("/dashboard", async (req, res) => { res.json(await reports.dashboard(req.userId, z.enum(CURRENCIES).default("INR").parse(req.query.currency))); });
  api.get("/reports/gst", async (req, res) => { res.json(await reports.gstReport(req.userId, month.parse(req.query.month))); });
  api.get("/reports/register.csv", async (req, res) => {
    const m = month.parse(req.query.month);
    res.attachment(`invoices-${m}.csv`).type("text/csv; charset=utf-8").send(await reports.registerCsv(req.userId, m));
  });
  api.get("/reports/tally.xml", async (req, res) => {
    const m = month.parse(req.query.month);
    res.attachment(`tally-${m}.xml`).type("application/xml").send(await reports.tallyXml(req.userId, m));
  });

  api.post("/ai/draft", async (req, res) => {
    const { prompt } = aiRequestSchema.parse(req.body);
    if (!generate) throw new HttpError(503, "ai_off", "AI drafting isn't set up on this server");
    const remaining = await consume("ai", req.userId, env.AI_DAILY_LIMIT, DAY);
    const profile = await getProfile(req.userId);
    const result = await draftFromNote(generate, prompt, { gstRate: profile?.gstin ? profile.defaultGstRate : 0, notes: profile?.defaultNotes ?? "" });
    res.set("x-ai-remaining", String(remaining)).json(result);
  });
  app.use("/api", api);

  app.use((_req, _res, next) => next(notFound("Page")));

  const onError: ErrorRequestHandler = (err: unknown, req, res, _next) => {
    let error: HttpError;
    if (err instanceof HttpError) error = err;
    else if (err instanceof ZodError) {
      const fields = Object.fromEntries(err.issues.map((i) => [i.path.join("."), i.message]));
      error = new HttpError(422, "invalid", err.issues[0]?.message ?? "Check the form", fields);
    } else if (isClientError(err)) {
      error = err.status === 413
        ? new HttpError(413, "too_large", req.path.includes("/assets/") ? "Images must be under 300 KB" : "That request is too large")
        : new HttpError(err.status, "bad_request", "The request couldn't be read");
    } else {
      logger.error({ err, requestId: req.requestId }, "unhandled error");
      error = new HttpError(500, "server_error", "Something went wrong on our side. Please try again");
    }
    res.status(error.status).json({ error: { code: error.code, message: error.message, fields: error.details, requestId: req.requestId } });
  };
  app.use(onError);
  return app;
}

/** Errors raised by Express's own body parsers: bad JSON, body too large, wrong encoding. */
function isClientError(err: unknown): err is { status: number } {
  return typeof err === "object" && err !== null && "status" in err && typeof err.status === "number" && err.status >= 400 && err.status < 500;
}
