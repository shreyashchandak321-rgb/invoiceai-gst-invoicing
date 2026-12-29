import { ApiError } from "@google/genai";
import { describe, expect, it, vi } from "vitest";
import { amountsIn, draftFromNote, fallbackModel, generateWithFallback, toDraft, type ModelOutput } from "../../backend/services/ai.js";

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

describe("AI model fallback", () => {
  const providerError = (status: number) => new ApiError({ message: `provider ${status}`, status });

  it.each([503, 500, 404])("falls back to the secondary model on provider %s", async (status) => {
    const call = vi.fn(async (model: string) => {
      if (model === "gemini-3.5-flash-lite") throw providerError(status);
      return reply();
    });
    await expect(generateWithFallback(call, "gemini-3.5-flash-lite", undefined)).resolves.toBe(reply());
    expect(call.mock.calls.map(([model]) => model)).toEqual(["gemini-3.5-flash-lite", "gemini-3.8-flash"]);
  });

  it.each(["AbortError", "TimeoutError"])("falls back to the secondary model on %s (attempt timeout)", async (name) => {
    const call = vi.fn(async (model: string) => {
      if (model === "gemini-3.8-flash") throw Object.assign(new Error("The operation was aborted"), { name });
      return reply();
    });
    await expect(generateWithFallback(call, "gemini-3.8-flash", undefined)).resolves.toBe(reply());
    expect(call.mock.calls.map(([model]) => model)).toEqual(["gemini-3.8-flash", "gemini-3.1-flash-lite"]);
  });

  it("uses the configured fallback model", async () => {
    const call = vi.fn(async (model: string) => {
      if (model === "primary") throw providerError(503);
      return "ok";
    });
    await expect(generateWithFallback(call, "primary", "custom-fallback")).resolves.toBe("ok");
    expect(call).toHaveBeenLastCalledWith("custom-fallback");
  });

  it("never falls back to the same model", () => {
    expect(fallbackModel("gemini-3.8-flash", "gemini-3.8-flash")).toBe("gemini-3.1-flash-lite");
    expect(fallbackModel("gemini-3.1-flash-lite", "gemini-3.1-flash-lite")).toBe("gemini-3.8-flash");
    expect(fallbackModel("gemini-3.5-flash-lite", undefined)).toBe("gemini-3.8-flash");
  });

  it.each([400, 401, 403, 429])("doesn't fall back on provider %s", async (status) => {
    const call = vi.fn(async () => {
      throw providerError(status);
    });
    await expect(generateWithFallback(call, "gemini-3.5-flash-lite", undefined)).rejects.toThrow(`provider ${status}`);
    expect(call).toHaveBeenCalledTimes(1);
  });

  it("surfaces a clean error after exactly two attempts when both models time out", async () => {
    const call = vi.fn(async (_model: string) => {
      throw Object.assign(new Error("The operation timed out"), { name: "TimeoutError" });
    });
    const generate = () => generateWithFallback(call, "gemini-3.8-flash", undefined);
    await expect(draftFromNote(generate, "Bill Acme 45k", defaults)).rejects.toThrow("The AI service isn't responding");
    expect(call).toHaveBeenCalledTimes(2);
    expect(call.mock.calls.map(([model]) => model)).toEqual(["gemini-3.8-flash", "gemini-3.1-flash-lite"]);
  });

  it("surfaces the error when the fallback model also fails", async () => {
    const call = vi.fn(async () => {
      throw providerError(503);
    });
    const generate = () => generateWithFallback(call, "gemini-3.5-flash-lite", undefined);
    await expect(draftFromNote(generate, "Bill Acme 45k", defaults)).rejects.toThrow("The AI service isn't responding");
    expect(call).toHaveBeenCalledTimes(2);
  });
});
