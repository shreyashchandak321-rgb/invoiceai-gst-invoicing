import mongoose from "mongoose";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, inject } from "vitest";
import { createApp, type Deps } from "../../backend/app.js";
import { connectDB } from "../../backend/lib/db.js";

export const SELLER_GSTIN = "27AAPFU0939F1ZV";
export const BUYER_GSTIN = "29AAGCB7383J1Z4";
export const CRON = "test-cron-secret";

/** Tokens look like "user:alice". The real Clerk verifier has its own tests in auth.test.ts. */
export function makeApp(overrides: Partial<Deps> = {}) {
  return createApp({
    env: { CRON_SECRET: CRON, AI_DAILY_LIMIT: 3 },
    verifyToken: async (t) => {
      if (!t.startsWith("user:")) throw new Error("bad token");
      return t.slice(5);
    },
    generate: null,
    connect: () => connectDB(inject("mongoUri")),
    ...overrides,
  });
}
export const app = makeApp();

export function as(user: string, on = app) {
  const auth = { authorization: `Bearer user:${user}` };
  return {
    get: (url: string) => request(on).get(url).set(auth),
    post: (url: string, body: object = {}) => request(on).post(url).set(auth).send(body),
    put: (url: string, body: object) => request(on).put(url).set(auth).send(body),
    patch: (url: string, body: object) => request(on).patch(url).set(auth).send(body),
    del: (url: string) => request(on).delete(url).set(auth),
  };
}

export const profile = (over: object = {}) => ({
  businessName: "Asha Design Studio", email: "asha@example.com", phone: "9876543210", address: "12 MG Road, Pune",
  stateCode: "27", gstin: SELLER_GSTIN, upiId: "asha@examplebank", defaultGstRate: 18, defaultNotes: "Thank you",
  signatoryName: "Asha", signatoryTitle: "Owner", ...over,
});
export const line = (over: object = {}) => ({ description: "Website design", hsn: "998314", qtyMilli: 1000, unitPriceMinor: 100_000, gstRate: 18, ...over });
export const invoice = (over: object = {}) => ({
  client: { name: "Acme Pvt Ltd", email: "pay@acme.example", phone: "9123456780", address: "Bengaluru", gstin: "" },
  placeOfSupply: "27", currency: "INR", taxMode: "gst", issueDate: "2026-12-01", dueDate: "2099-12-31", notes: "", lines: [line()], ...over,
});

export async function issued(user: string, over: object = {}) {
  const created = await as(user).post("/api/invoices", invoice(over)).expect(201);
  return (await as(user).post(`/api/invoices/${created.body.id}/issue`).expect(200)).body;
}

export function withDatabase() {
  beforeAll(() => connectDB(inject("mongoUri")));
  beforeEach(async () => {
    await Promise.all(Object.values(mongoose.models).map((m) => m.deleteMany({})));
    await as("alice").put("/api/profile", profile()).expect(200);
  });
  afterAll(() => mongoose.disconnect());
}
