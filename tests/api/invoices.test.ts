import request from "supertest";
import { describe, expect, it } from "vitest";
import { app, as, BUYER_GSTIN, invoice, issued, line, profile, withDatabase } from "./helpers.js";

withDatabase();
const alice = as("alice");
const pay = (amountMinor: number, over: object = {}) => ({ requestId: crypto.randomUUID(), amountMinor, paidOn: "2026-12-02", method: "upi", reference: "", ...over });

describe("drafts", () => {
  it("creates, reads, edits and deletes", async () => {
    const { body: d } = await alice.post("/api/invoices", invoice()).expect(201);
    expect(d).toMatchObject({ number: null, status: "draft", totalMinor: 118_000, balanceMinor: 118_000 });
    const { body: e } = await alice.put(`/api/invoices/${d.id}`, invoice({ lines: [line({ qtyMilli: 2500 })] })).expect(200);
    expect(e.totalMinor).toBe(295_000);
    await alice.del(`/api/invoices/${d.id}`).expect(204);
    await alice.get(`/api/invoices/${d.id}`).expect(404);
  });
  it("ignores nothing silently: client-sent totals are refused", async () => {
    await alice.post("/api/invoices", invoice({ totalMinor: 1 })).expect(422);
  });
  it.each([
    ["negative quantity", { lines: [line({ qtyMilli: -1000 })] }],
    ["fractional paise", { lines: [line({ unitPriceMinor: 10.5 })] }],
    ["a tax rate that doesn't exist", { lines: [line({ gstRate: 500 })] }],
    ["no items", { lines: [] }],
    ["a null item", { lines: [null] }],
    ["a date that isn't one", { issueDate: "banana" }],
    ["due before issue", { dueDate: "1999-01-01" }],
    ["an invalid client GSTIN", { client: { ...invoice().client, gstin: "27AAPFU0939F1ZW" } }],
    ["an unknown status field", { status: "paid" }],
    ["GST in a foreign currency", { currency: "USD" }],
    ["an export placed in an Indian state", { taxMode: "export_lut" }],
    ["no tax despite having a GSTIN", { taxMode: "none" }],
  ])("rejects %s with 422", async (_name, over) => {
    await alice.post("/api/invoices", invoice(over)).expect(422);
  });
  it("won't let an unregistered business charge GST", async () => {
    await alice.put("/api/profile", profile({ gstin: "" })).expect(200);
    await alice.post("/api/invoices", invoice()).expect(422);
    const { body } = await alice.post("/api/invoices", invoice({ taxMode: "none" })).expect(201);
    expect(body.taxMinor).toBe(0);
  });
  it("asks for a business profile first", async () => {
    await as("new-user").post("/api/invoices", invoice()).expect(409);
  });
});

describe("issuing", () => {
  it("gives consecutive numbers of at most 16 characters", async () => {
    const numbers = [(await issued("alice")).number, (await issued("alice")).number];
    expect(numbers).toEqual(["INV/26-27/0001", "INV/26-27/0002"]);
    expect(numbers.every((n) => n.length <= 16)).toBe(true);
  });
  it("restarts numbering in a new financial year", async () => {
    await issued("alice");
    expect((await issued("alice", { issueDate: "2027-04-01" })).number).toBe("INV/27-28/0001");
  });
  it("leaves no gaps or duplicates when many are issued at once", async () => {
    const drafts = await Promise.all(Array.from({ length: 12 }, () => alice.post("/api/invoices", invoice()).expect(201)));
    const done = await Promise.all(drafts.map((d) => alice.post(`/api/invoices/${d.body.id}/issue`).expect(200)));
    expect(done.map((d) => d.body.number).sort()).toEqual(Array.from({ length: 12 }, (_, i) => `INV/26-27/${String(i + 1).padStart(4, "0")}`));
  });
  it("issues a draft only once, even if clicked twice", async () => {
    const { body: d } = await alice.post("/api/invoices", invoice()).expect(201);
    const both = await Promise.all([1, 2].map(() => alice.post(`/api/invoices/${d.id}/issue`)));
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
  });
  it("then locks the invoice", async () => {
    const inv = await issued("alice");
    await alice.put(`/api/invoices/${inv.id}`, invoice()).expect(409);
    await alice.del(`/api/invoices/${inv.id}`).expect(409);
  });
  it("keeps the seller's details as they were that day", async () => {
    const inv = await issued("alice");
    await alice.put("/api/profile", profile({ businessName: "New Name" })).expect(200);
    expect((await alice.get(`/api/invoices/${inv.id}`)).body.supplier.name).toBe("Asha Design Studio");
  });
  it("needs an HSN/SAC code for a client with a GSTIN", async () => {
    const client = { ...invoice().client, gstin: BUYER_GSTIN };
    const { body: d } = await alice.post("/api/invoices", invoice({ client, placeOfSupply: "29", lines: [line({ hsn: "" })] })).expect(201);
    await alice.post(`/api/invoices/${d.id}/issue`).expect(422);
  });
});

describe("payments", () => {
  it("changing the status can't wipe the total (it used to)", async () => {
    const inv = await issued("alice");
    const { body } = await alice.post(`/api/invoices/${inv.id}/payments`, pay(118_000)).expect(200);
    expect(body).toMatchObject({ status: "paid", totalMinor: 118_000, paidMinor: 118_000, balanceMinor: 0 });
  });
  it("supports part payment plus TDS, and removal", async () => {
    const inv = await issued("alice");
    const url = `/api/invoices/${inv.id}/payments`;
    const { body: a } = await alice.post(url, pay(108_000)).expect(200);
    expect(a.status).toBe("partially_paid");
    const { body: b } = await alice.post(url, pay(10_000, { method: "tds" })).expect(200);
    expect(b.status).toBe("paid");
    const { body: c } = await alice.del(`${url}/${b.payments[1].id}`).expect(200);
    expect(c).toMatchObject({ status: "partially_paid", balanceMinor: 10_000 });
  });
  it("records a double-clicked payment once", async () => {
    const inv = await issued("alice");
    const p = pay(1000);
    const results = await Promise.all([1, 2, 3].map(() => alice.post(`/api/invoices/${inv.id}/payments`, p)));
    expect(results.map((r) => r.status)).toEqual([200, 200, 200]);
    expect((await alice.get(`/api/invoices/${inv.id}`)).body).toMatchObject({ paidMinor: 1000, payments: [{ amountMinor: 1000 }] });
  });
  it("can't be overpaid, even by simultaneous requests", async () => {
    const inv = await issued("alice");
    const results = await Promise.all([1, 2, 3].map(() => alice.post(`/api/invoices/${inv.id}/payments`, pay(100_000))));
    expect(results.map((r) => r.status).sort()).toEqual([200, 409, 409]);
  });
  it("rejects future dates and drafts", async () => {
    const inv = await issued("alice");
    await alice.post(`/api/invoices/${inv.id}/payments`, pay(1, { paidOn: "2099-01-01" })).expect(422);
    const { body: d } = await alice.post("/api/invoices", invoice()).expect(201);
    await alice.post(`/api/invoices/${d.id}/payments`, pay(1)).expect(409);
  });
  it("turns overdue by itself, and can be cancelled only when unpaid", async () => {
    const inv = await issued("alice", { issueDate: "2026-04-01", dueDate: "2026-04-15" });
    expect(inv.status).toBe("overdue");
    await alice.post(`/api/invoices/${inv.id}/payments`, pay(1000)).expect(200);
    await alice.post(`/api/invoices/${inv.id}/cancel`).expect(409);
    const { body } = await alice.get(`/api/invoices/${inv.id}`);
    await alice.del(`/api/invoices/${inv.id}/payments/${body.payments[0].id}`).expect(200);
    expect((await alice.post(`/api/invoices/${inv.id}/cancel`).expect(200)).body.status).toBe("cancelled");
  });
});

describe("government portals", () => {
  it("says plainly that IRN and e-way bill are not connected", async () => {
    const inv = await issued("alice");
    for (const kind of ["einvoice", "ewaybill"]) {
      const { body } = await alice.post(`/api/invoices/${inv.id}/compliance/${kind}`).expect(501);
      expect(body.error.code).toBe("not_connected");
      expect(JSON.stringify(body)).not.toMatch(/"irn"|qrcode/i);
    }
  });
});

describe("list", () => {
  it("searches, filters and pages, without heavy fields", async () => {
    await issued("alice", { issueDate: "2026-04-01", dueDate: "2026-04-15" });
    await issued("alice", { client: { ...invoice().client, name: "Beta (India) Ltd" } });
    await alice.post("/api/invoices", invoice()).expect(201);
    const total = async (qs: string) => (await alice.get(`/api/invoices?${qs}`).expect(200)).body.total;
    expect(await total("")).toBe(3);
    expect(await total("status=overdue")).toBe(1);
    expect(await total("status=unpaid")).toBe(1);
    expect(await total("status=draft")).toBe(1);
    expect(await total("search=beta")).toBe(1);
    expect(await total("from=2026-11-01")).toBe(2);
    const { body } = await alice.get("/api/invoices?limit=2&page=2").expect(200);
    expect(body).toMatchObject({ pages: 2, page: 2 });
    expect(body.items[0]).not.toHaveProperty("lines");
  });
  it("treats special characters in a search as plain text", async () => {
    await issued("alice", { client: { ...invoice().client, name: "Beta (India) Ltd" } });
    expect((await alice.get(`/api/invoices?search=${encodeURIComponent("(")}`).expect(200)).body.total).toBe(1);
    expect((await alice.get(`/api/invoices?search=${encodeURIComponent(".*")}`).expect(200)).body.total).toBe(0);
  });
  it("doesn't pass query operators through to the database", async () => {
    await issued("alice");
    expect((await alice.get("/api/invoices?status[$ne]=paid&search[]=a").expect(200)).body.total).toBe(1);
    await alice.get("/api/invoices?status=nonsense").expect(422);
  });
});

describe("client link", () => {
  it("shows the invoice, but no payment history or internal ids", async () => {
    const inv = await issued("alice");
    const { body: shared } = await alice.post(`/api/invoices/${inv.id}/share`).expect(200);
    expect((await alice.post(`/api/invoices/${inv.id}/share`)).body.shareToken).toBe(shared.shareToken);
    const { body } = await request(app).get(`/api/public/invoices/${shared.shareToken}`).expect(200);
    expect(body).toMatchObject({ number: inv.number, balanceMinor: 118_000 });
    for (const hidden of ["id", "payments", "history", "shareToken", "owner"]) expect(body).not.toHaveProperty(hidden);
    await alice.del(`/api/invoices/${inv.id}/share`).expect(200);
    await request(app).get(`/api/public/invoices/${shared.shareToken}`).expect(404);
  });
  it("can't be made for a draft or guessed", async () => {
    const { body: d } = await alice.post("/api/invoices", invoice()).expect(201);
    await alice.post(`/api/invoices/${d.id}/share`).expect(409);
    await request(app).get("/api/public/invoices/anything").expect(404);
  });
  it("is rate limited", async () => {
    // 60 a minute. 122 tries exceed that even if the clock ticks over to a new minute part-way.
    let status = 0;
    for (let i = 0; i < 122 && status !== 429; i++) status = (await request(app).get("/api/public/invoices/x")).status;
    expect(status).toBe(429);
  });
});
