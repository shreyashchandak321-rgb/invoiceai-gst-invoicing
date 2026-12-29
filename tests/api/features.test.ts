import request from "supertest";
import { describe, expect, it } from "vitest";
import { runDue } from "../../backend/services/recurring.js";
import { addDays, todayIST } from "../../shared/dates.js";
import { app, as, BUYER_GSTIN, invoice, issued, line, makeApp, profile, withDatabase } from "./helpers.js";

withDatabase();
const alice = as("alice");

describe("business profile", () => {
  it("saves every field (tax, notes and signatory used to be dropped)", async () => {
    const { body } = await alice.put("/api/profile", profile({ defaultGstRate: 5, defaultNotes: "Pay by UPI" })).expect(200);
    expect(body).toMatchObject({ defaultGstRate: 5, defaultNotes: "Pay by UPI", signatoryName: "Asha" });
    expect((await alice.get("/api/profile")).body).toEqual(body);
  });
  it("rejects a state that contradicts the GSTIN, and a bad UPI ID", async () => {
    await alice.put("/api/profile", profile({ stateCode: "29" })).expect(422);
    await alice.put("/api/profile", profile({ upiId: "nope" })).expect(422);
  });
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(50)]);
  const upload = (body: Buffer, type = "image/png") => request(app).put("/api/profile/assets/logo").set("authorization", "Bearer user:alice").set("content-type", type).send(body);
  it("accepts a PNG and freezes it on issued invoices", async () => {
    expect((await upload(png).expect(200)).body.assets.logo).toMatch(/^data:image\/png;base64,/);
    const inv = await issued("alice");
    await alice.del("/api/profile/assets/logo").expect(200);
    expect((await alice.get("/api/profile")).body.assets).toEqual({});
    expect((await alice.get(`/api/invoices/${inv.id}`)).body.assets.logo).toBeTruthy();
  });
  it("refuses SVG, disguised files and large files", async () => {
    await upload(Buffer.from('<svg onload="alert(1)"/>'), "image/svg+xml").expect(415);
    await upload(Buffer.from('<svg onload="alert(1)"/>')).expect(415);
    await upload(Buffer.concat([png, Buffer.alloc(400 * 1024)])).expect(413);
  });
});

describe("recurring invoices", () => {
  const today = todayIST();
  const schedule = (over: object = {}) => {
    const { issueDate: _i, dueDate: _d, ...rest } = invoice();
    return { ...rest, title: "Retainer", frequency: "weekly", startOn: today, endOn: "", dueInDays: 7, ...over };
  };
  it("makes the first draft at once and never repeats a date", async () => {
    const { body } = await alice.post("/api/recurring", schedule()).expect(201);
    expect(body.nextRunOn).toBe(addDays(today, 7));
    await Promise.all([runDue(addDays(today, 7)), runDue(addDays(today, 7))]);
    await runDue(addDays(today, 7));
    const { body: list } = await alice.get("/api/invoices").expect(200);
    expect(list.items.map((i: { issueDate: string }) => i.issueDate).sort()).toEqual([today, addDays(today, 7)]);
    expect(list.items.every((i: { status: string }) => i.status === "draft")).toBe(true);
  });
  it("catches up on missed days, stops at the end date, and can be paused", async () => {
    const { body } = await alice.post("/api/recurring", schedule({ startOn: addDays(today, -14), endOn: addDays(today, 3) })).expect(201);
    expect(body.active).toBe(false);
    expect((await alice.get("/api/invoices")).body.total).toBe(3);
    const { body: other } = await alice.post("/api/recurring", schedule({ startOn: addDays(today, 1) })).expect(201);
    await alice.patch(`/api/recurring/${other.id}`, { active: false }).expect(200);
    expect(await runDue(addDays(today, 30))).toMatchObject({ created: 0 });
    await as("bob").del(`/api/recurring/${other.id}`).expect(404);
    await alice.del(`/api/recurring/${other.id}`).expect(204);
  });
  it("one broken schedule doesn't stop the others", async () => {
    await alice.post("/api/recurring", schedule({ startOn: addDays(today, 1) })).expect(201);
    await as("bob").put("/api/profile", profile()).expect(200);
    await as("bob").post("/api/recurring", schedule({ startOn: addDays(today, 1) })).expect(201);
    await alice.put("/api/profile", profile({ gstin: "" })).expect(200);
    expect(await runDue(addDays(today, 1))).toEqual({ schedules: 2, created: 1, failed: 1 });
  });
});

describe("dashboard and reports", () => {
  it("shows real totals and leaves out drafts, cancelled invoices and other currencies", async () => {
    const today = todayIST();
    const inv = await issued("alice", { issueDate: today });
    await issued("alice", { issueDate: "2026-04-01", dueDate: "2026-04-15" });
    await issued("alice", { issueDate: today, currency: "USD", taxMode: "export_lut", placeOfSupply: "96" });
    await alice.post("/api/invoices", invoice()).expect(201);
    await alice.post(`/api/invoices/${(await issued("alice")).id}/cancel`).expect(200);
    const pay = (amountMinor: number, method: string) => alice.post(`/api/invoices/${inv.id}/payments`, { requestId: crypto.randomUUID(), amountMinor, paidOn: today, method, reference: "" }).expect(200);
    await pay(50_000, "upi");
    await pay(10_000, "tds");
    const { body } = await alice.get("/api/dashboard").expect(200);
    expect(body).toMatchObject({ outstandingMinor: 58_000 + 118_000, overdueMinor: 118_000, overdueCount: 1, draftCount: 1 });
    expect(body.months.at(-1)).toEqual({ month: today.slice(0, 7), billedMinor: 118_000, collectedMinor: 50_000 });
    expect(body.toChase).toHaveLength(1);
    expect((await alice.get("/api/dashboard?currency=USD")).body.outstandingMinor).toBe(100_000);
  });
  it("groups GST by rate and client type", async () => {
    const buyer = { ...invoice().client, gstin: BUYER_GSTIN };
    await issued("alice", { lines: [line(), line({ gstRate: 5 })] });
    await issued("alice", { client: buyer, placeOfSupply: "29" });
    await issued("alice", { currency: "USD", taxMode: "export_lut", placeOfSupply: "96" });
    await alice.post(`/api/invoices/${(await issued("alice")).id}/cancel`).expect(200);
    const { body } = await alice.get("/api/reports/gst?month=2026-12").expect(200);
    expect(body.rows.map((r: { kind: string; gstRate: number; taxMinor: number }) => [r.kind, r.gstRate, r.taxMinor])).toEqual([["b2b", 18, 18_000], ["b2c", 5, 5000], ["b2c", 18, 18_000]]);
    expect(body).toMatchObject({ exportCount: 1, invoiceCount: 3, totals: { cgstMinor: 11_500, sgstMinor: 11_500, igstMinor: 18_000 } });
    await alice.get("/api/reports/gst?month=2026-13").expect(422);
  });
  it("exports a CSV that can't run formulas, and balanced Tally vouchers", async () => {
    await issued("alice", { client: { ...invoice().client, name: '=HYPERLINK("http://evil","x") & <b>' } });
    const csv = (await alice.get("/api/reports/register.csv?month=2026-12").expect(200)).text;
    expect(csv).toContain(`"'=HYPERLINK(`);
    const xml = (await alice.get("/api/reports/tally.xml?month=2026-12").buffer(true).parse((res, cb) => {
      let s = ""; res.on("data", (c) => (s += c)); res.on("end", () => cb(null, s));
    }).expect(200)).body as string;
    expect(xml).toContain("&amp; &lt;b&gt;");
    const sum = [...xml.matchAll(/<AMOUNT>(-?)(\d+)\.(\d\d)<\/AMOUNT>/g)].reduce((s, m) => s + (m[1] ? -1 : 1) * Number(m[2]! + m[3]!), 0);
    expect(sum).toBe(0);
  });
});

describe("AI drafting", () => {
  const good = JSON.stringify({
    clientName: "Acme", clientEmail: "", clientPhone: "", clientAddress: "", clientGstin: "", currency: "INR", issueDate: "", dueDate: "", dueInDays: 15,
    gstRate: -1, priceIncludesTax: false, notes: "", items: [{ description: "Logo", quantity: "1", unitPrice: "5000" }],
  });
  it("returns a draft, saves nothing, and enforces the daily limit", async () => {
    const user = as("alice", makeApp({ generate: async () => good }));
    const { body } = await user.post("/api/ai/draft", { prompt: "Bill Acme 5000 for a logo" }).expect(200);
    expect(body.draft.lines[0]).toMatchObject({ unitPriceMinor: 500_000, gstRate: 18 });
    expect((await alice.get("/api/invoices")).body.total).toBe(0);
    for (const code of [200, 200, 429]) await user.post("/api/ai/draft", { prompt: "Bill Acme 5000 for a logo" }).expect(code);
  });
  it("rejects anything but text, and says when it's switched off", async () => {
    await alice.post("/api/ai/draft", { prompt: { success: true } }).expect(422);
    await alice.post("/api/ai/draft", { prompt: "x".repeat(2001) }).expect(422);
    await alice.post("/api/ai/draft", { prompt: "Bill Acme 5000" }).expect(503);
  });
});

describe("error handling", () => {
  it("uses the right status codes and one error shape", async () => {
    await request(app).get("/api/health").expect(200, { status: "ok" });
    await request(app).get("/api/ready").expect(200);
    expect((await alice.get("/api/invoices/not-an-id").expect(404)).body.error).toMatchObject({ code: "not_found", requestId: expect.any(String) });
    await request(app).post("/api/invoices").set("content-type", "application/json").send("{bad").expect(400);
    await alice.post("/api/invoices", { notes: "x".repeat(300_000) }).expect(413);
    await alice.get("/api/nope").expect(404);
  });
  it("sends security headers and no framework banner", async () => {
    const { headers } = await request(app).get("/api/health");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["cache-control"]).toBe("no-store");
    expect(headers["x-powered-by"]).toBeUndefined();
    expect(headers["access-control-allow-origin"]).toBeUndefined();
  });
  it("reports not ready when the database is down", async () => {
    await request(makeApp({ connect: async () => { throw new Error("down"); } })).get("/api/ready").expect(503);
  });
});
