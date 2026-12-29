import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { toDraft } from "../../backend/services/ai.js";
import { score, type Case } from "../../evals/score.js";

const cases = JSON.parse(readFileSync("evals/cases.json", "utf8")) as Case[];
const reply = (c: Case, price?: string) =>
  JSON.stringify({
    clientName: c.expect.client, clientEmail: "", clientPhone: "", clientAddress: "", clientGstin: "", currency: c.expect.currency, issueDate: "", dueDate: "",
    dueInDays: c.expect.dueInDays ?? -1, gstRate: c.expect.gstRate ?? -1, priceIncludesTax: false, notes: "",
    items: c.expect.lines.map(([q, p]) => ({ description: "Work", quantity: String(q), unitPrice: price ?? String(p) })),
  });

describe("eval cases", () => {
  it.each(cases.map((c) => [c.id, c] as const))("%s: a correct reply passes with no warnings, a wrong price fails", (_id, c) => {
    const good = toDraft(reply(c), c.note, { gstRate: 18, notes: "" });
    expect(good.warnings).toEqual([]);
    expect(Object.values(score(c, good)).every(Boolean)).toBe(true);
    const bad = toDraft(reply(c, "1.01"), c.note, { gstRate: 18, notes: "" });
    expect(score(c, bad).amounts).toBe(false);
    expect(bad.warnings.join()).toContain("price");
  });
});
