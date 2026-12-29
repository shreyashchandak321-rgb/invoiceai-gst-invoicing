import type { AiResult } from "../shared/types.js";
import { addDays } from "../shared/dates.js";

export interface Case {
  id: string;
  note: string;
  expect: { client: string; currency: string; lines: [qty: number, price: number][]; dueInDays?: number; gstRate?: number };
}

/** Scores the fields that would cost the user money or embarrassment if wrong. */
export function score(c: Case, { draft }: AiResult): Record<string, boolean> {
  const key = (qtyMilli: number, unitPriceMinor: number) => `${qtyMilli}x${unitPriceMinor}`;
  const got = draft.lines.map((l) => key(l.qtyMilli, l.unitPriceMinor)).sort();
  const want = c.expect.lines.map(([q, p]) => key(Math.round(q * 1000), Math.round(p * 100))).sort();
  return {
    client: draft.client.name.trim().toLowerCase() === c.expect.client.toLowerCase(),
    currency: draft.currency === c.expect.currency,
    amounts: JSON.stringify(got) === JSON.stringify(want),
    ...(c.expect.dueInDays === undefined ? {} : { dueDate: draft.dueDate === addDays(draft.issueDate, c.expect.dueInDays) }),
    ...(c.expect.gstRate === undefined ? {} : { gstRate: draft.lines.every((l) => l.gstRate === c.expect.gstRate) }),
  };
}
