import { createSign, generateKeyPairSync } from "node:crypto";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { loadEnv } from "../../backend/env.js";
import { clerkVerifier } from "../../backend/middleware/auth.js";
import { app, as, CRON, invoice, issued, makeApp, profile, withDatabase } from "./helpers.js";

withDatabase();

describe("signing in is required", () => {
  const routes: [string, string][] = [
    ["get", "/api/profile"], ["put", "/api/profile"], ["get", "/api/invoices"], ["post", "/api/invoices"], ["get", "/api/dashboard"],
    ["get", "/api/recurring"], ["get", "/api/reports/gst?month=2026-12"], ["get", "/api/reports/register.csv?month=2026-12"], ["post", "/api/ai/draft"],
  ];
  it.each(routes)("%s %s returns 401 without a valid token", async (method, url) => {
    const agent = request(app) as unknown as Record<string, (u: string) => request.Test>;
    await agent[method]!(url).expect(401);
    await agent[method]!(url).set("authorization", "Bearer forged-token").expect(401);
  });
});

describe("real Clerk token verification", () => {
  const pair = () => generateKeyPairSync("rsa", { modulusLength: 2048, publicKeyEncoding: { type: "spki", format: "pem" }, privateKeyEncoding: { type: "pkcs8", format: "pem" } });
  const keys = pair();
  // "cat" is the marker Clerk puts on session tokens, as opposed to machine or OAuth tokens.
  const sign = (claims: object, key = keys.privateKey) => {
    const part = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
    const now = Math.floor(Date.now() / 1000);
    const head = `${part({ alg: "RS256", typ: "JWT", kid: "test", cat: "cl_B7d4PD111AAA" })}.${part({ iss: "https://clerk.test", sub: "user_1", sid: "sess_1", azp: "https://app.test", iat: now - 10, nbf: now - 10, exp: now + 60, ...claims })}`;
    return `${head}.${createSign("RSA-SHA256").update(head).sign(key).toString("base64url")}`;
  };
  const real = makeApp({
    verifyToken: clerkVerifier(loadEnv({ NODE_ENV: "production", MONGODB_URI: "mongodb://unused", CLERK_JWT_KEY: keys.publicKey, APP_ORIGIN: "https://app.test" })),
  });
  const call = (token: string) => request(real).get("/api/invoices").set("authorization", `Bearer ${token}`);

  it("accepts a genuine token", async () => { await call(sign({})).expect(200); });
  it("rejects one signed with another key", async () => { await call(sign({}, pair().privateKey)).expect(401); });
  it("rejects an expired one", async () => { await call(sign({ exp: Math.floor(Date.now() / 1000) - 120 })).expect(401); });
  it("rejects one issued for another site", async () => { await call(sign({ azp: "https://evil.test" })).expect(401); });
  it("won't start in production without an allowed origin", () => {
    expect(() => clerkVerifier(loadEnv({ NODE_ENV: "production", MONGODB_URI: "mongodb://unused", CLERK_JWT_KEY: "x" }))).toThrow(/APP_ORIGIN/);
  });
  it("names missing variables without printing values", () => {
    expect(() => loadEnv({ MONGODB_URI: "hunter2" })).toThrow(/MONGODB_URI/);
    expect(() => loadEnv({ MONGODB_URI: "hunter2" })).not.toThrow(/hunter2/);
  });
});

describe("one customer can't reach another's data", () => {
  it("answers 404 to every action on someone else's invoice", async () => {
    const inv = await issued("alice");
    const bob = as("bob");
    await bob.put("/api/profile", profile({ gstin: "", businessName: "Bob" })).expect(200);
    const url = `/api/invoices/${inv.id}`;
    await bob.get(url).expect(404);
    await bob.put(url, invoice({ taxMode: "none" })).expect(404);
    await bob.del(url).expect(404);
    for (const action of ["issue", "cancel", "share"]) await bob.post(`${url}/${action}`).expect(404);
    await bob.post(`${url}/payments`, { requestId: crypto.randomUUID(), amountMinor: 1, paidOn: "2026-12-02", method: "upi", reference: "" }).expect(404);
    expect((await bob.get("/api/invoices").expect(200)).body.total).toBe(0);
    expect((await bob.get("/api/dashboard").expect(200)).body.outstandingMinor).toBe(0);
  });
  it("lets two businesses use the same invoice number", async () => {
    await as("bob").put("/api/profile", profile()).expect(200);
    expect((await issued("alice")).number).toBe((await issued("bob")).number);
  });
});

describe("cron", () => {
  it("only runs with the secret", async () => {
    await request(app).get("/api/cron/recurring").expect(401);
    await request(app).get("/api/cron/recurring").set("authorization", "Bearer wrong").expect(401);
    await request(app).get("/api/cron/recurring").set("authorization", `Bearer ${CRON}`).expect(200);
  });
  it("stays shut when no secret is configured", async () => {
    await request(makeApp({ env: { AI_DAILY_LIMIT: 1, CRON_SECRET: undefined } })).get("/api/cron/recurring").set("authorization", "Bearer undefined").expect(401);
  });
});
