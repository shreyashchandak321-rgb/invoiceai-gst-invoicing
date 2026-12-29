/** Runs every case against the real model and prints a score. Uses your Gemini quota: one call per case. */
import { readFileSync } from "node:fs";
import { todayIST } from "../shared/dates.js";
import { geminiGenerate, toDraft } from "../backend/services/ai.js";
import { score, type Case } from "./score.js";

const model = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
const generate = geminiGenerate({ GEMINI_API_KEY: process.env.GEMINI_API_KEY, GEMINI_MODEL: model } as Parameters<typeof geminiGenerate>[0]);
if (!generate) {
  console.error("Set GEMINI_API_KEY in .env first.");
  process.exit(2);
}
const cases = JSON.parse(readFileSync(new URL("./cases.json", import.meta.url), "utf8")) as Case[];
const tally: Record<string, [number, number]> = {};
let perfect = 0;
for (const c of cases) {
  let result: Record<string, boolean> = { answered: false };
  try {
    const today = todayIST();
    result = score(c, toDraft(await generate(c.note, today), c.note, { gstRate: 18, notes: "" }, today));
  } catch (err) {
    console.log(`  ${(err as Error).message}`);
  }
  const wrong = Object.entries(result).filter(([, ok]) => !ok).map(([k]) => k);
  if (!wrong.length) perfect++;
  for (const [k, ok] of Object.entries(result)) {
    const t = (tally[k] ??= [0, 0]);
    t[0] += ok ? 1 : 0;
    t[1]++;
  }
  console.log(`${wrong.length ? "FAIL" : "ok  "} ${c.id}${wrong.length ? `: ${wrong.join(", ")}` : ""}`);
}
console.log(`\n${model}: ${perfect}/${cases.length} fully correct`);
for (const [k, [ok, n]] of Object.entries(tally)) console.log(`  ${k}: ${ok}/${n}`);
// The bar for shipping a prompt or model change.
process.exit(perfect / cases.length >= 0.9 ? 0 : 1);
