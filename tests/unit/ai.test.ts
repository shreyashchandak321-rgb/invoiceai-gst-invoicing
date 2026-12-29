import { describe, expect, it, vi } from "vitest";
import { amountsIn, draftFromNote, toDraft, type ModelOutput } from "../../backend/services/ai.js";

const reply = (over: Partial<ModelOutput> = {}) =>
  JSON.stringify({
    clientName: "Acme", clientEmail: "", clientPhone: "", clientAddress: "", clientGstin: "", currency: "INR", issueDate: "", dueDate: "",
    dueInDays: -1, gstRate: -1, priceIncludesTax: false, notes: "", items: [{ description: "Web design", quantity: "1", unitPrice: "45000" }], ...over,
  });
const defaults = { gstRate: 18, notes: "Thanks" };
const run = (raw: string, note = "Bill Acme 45k for web design") => toDraft(raw, note, defaults, "2026-12-29");

describe("AI guardrails", () => {
  it("understands Indian amounts", () => {
    const a = amountsIn("45k, 1.2 lakh, ₹1,50,000 and 3 items");
    for (const v of ["45000000", "120000000", "150000000", "3000"]) expect(a.has(v)).toBe(true);
  });
  it("turns a good reply into a draft with no warnings", () => {
    const { draft, warnings } = run(reply({ dueInDays: 30 }));
    expect(warnings).toEqual([]);
    expect(draft).toMatchObject({ dueDate: "2027-01-28", lines: [{ unitPriceMinor: 4_500_000, qtyMilli: 1000, gstRate: 18 }] });
  });
  it("keeps the currency the note asked for", () => {
    const { draft } = run(reply({ currency: "USD", items: [{ description: "Design", quantity: "1", unitPrice: "500" }] }), "Create a $500 invoice for Acme");
    expect(draft).toMatchObject({ currency: "USD", lines: [{ unitPriceMinor: 50_000 }] });
  });
  it("flags a price, quantity or client that isn't in the note", () => {
    const { warnings } = run(reply({ clientName: "Globex", items: [{ description: "Web design", quantity: "7", unitPrice: "46000" }] }));
    expect(warnings).toHaveLength(3);
  });
  it("drops contact details the model made up", () => {
    const { draft } = run(reply({ clientEmail: "made@up.example", clientPhone: "9999999999", clientGstin: "27AAPFU0939F1ZV" }));
    expect(draft.client).toMatchObject({ email: "", phone: "", gstin: "" });
  });
  it.each([["not json"], ["{}"], ['{"candidates":[{"finishReason":"SAFETY"}]}'], [""]])("rejects a bad reply: %s", (raw) => {
    expect(() => run(raw)).toThrow(/AI reply/);
  });
  it("retries a bad reply once, then succeeds", async () => {
    const generate = vi.fn().mockResolvedValueOnce("oops").mockResolvedValueOnce(reply());
    await expect(draftFromNote(generate, "Bill Acme 45k", defaults)).resolves.toBeTruthy();
    expect(generate).toHaveBeenCalledTimes(2);
  });
  it("doesn't leak provider errors", async () => {
    const generate = vi.fn().mockRejectedValue(new Error("key AIza-secret rejected for project 123"));
    await expect(draftFromNote(generate, "Bill Acme 45k", defaults)).rejects.toThrow("The AI service isn't responding");
    expect(generate).toHaveBeenCalledTimes(1);
  });
});
