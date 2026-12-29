import type { Types } from "mongoose";
import { addDays, addMonths, todayIST } from "../../shared/dates.js";
import type { InvoiceInput, RecurringInput } from "../../shared/schemas.js";
import type { RecurringDto } from "../../shared/types.js";
import { notFound } from "../lib/errors.js";
import { logger } from "../lib/logger.js";
import { Recurring, type RecurringFields } from "../models/index.js";
import { createDraft, objectId } from "./invoices.js";
import { requireProfile } from "./profile.js";

type Stored = RecurringFields & { _id: Types.ObjectId };
const MONTHS = { monthly: 1, quarterly: 3, yearly: 12 } as const;

export function nextDate(current: string, frequency: RecurringInput["frequency"], startOn: string): string {
  return frequency === "weekly" ? addDays(current, 7) : addMonths(current, MONTHS[frequency], Number(startOn.slice(8)));
}

function toDto(r: Stored): RecurringDto {
  const { title, client, placeOfSupply, currency, taxMode, lines, notes, frequency, startOn, endOn, dueInDays, active, nextRunOn } = r;
  return { id: String(r._id), title, client, placeOfSupply, currency, taxMode, lines, notes, frequency, startOn, endOn, dueInDays, active, nextRunOn } as RecurringDto;
}

export async function listRecurring(owner: string) {
  return (await Recurring.find({ owner }).sort({ _id: -1 }).limit(100).lean<Stored[]>()).map(toDto);
}

export async function createRecurring(owner: string, input: RecurringInput) {
  await requireProfile(owner);
  const doc = await Recurring.create({ ...input, owner, nextRunOn: input.startOn });
  // Don't make people wait for tonight's run to see their first draft.
  await runDue(todayIST(), { _id: doc._id });
  return toDto((await Recurring.findById(doc._id).lean<Stored>())!);
}

export async function setActive(owner: string, id: string, active: boolean) {
  const doc = await Recurring.findOneAndUpdate({ _id: objectId(id, "Schedule"), owner }, { $set: { active } }, { returnDocument: "after" }).lean<Stored>();
  if (!doc) throw notFound("Schedule");
  return toDto(doc);
}

export async function deleteRecurring(owner: string, id: string) {
  const { deletedCount } = await Recurring.deleteOne({ _id: objectId(id, "Schedule"), owner });
  if (!deletedCount) throw notFound("Schedule");
}

/**
 * Makes a draft for every date that has come due. Safe to run twice or to resume after a crash:
 * the draft's sourceKey is unique, and nextRunOn only moves forward from the value we read.
 * Drafts, not issued invoices, so a person always checks before a number is used.
 */
export async function runDue(today: string, only: { _id?: Types.ObjectId } = {}) {
  const due = await Recurring.find({ active: true, nextRunOn: { $lte: today }, ...only }).sort({ nextRunOn: 1 }).limit(200).lean<Stored[]>();
  const result = { schedules: due.length, created: 0, failed: 0 };
  for (const r of due) {
    try {
      const frequency = r.frequency as RecurringInput["frequency"];
      let date = r.nextRunOn;
      // The cap stops a schedule back-dated by years from creating hundreds of drafts in one go.
      for (let n = 0; n < 12 && date <= today && (!r.endOn || date <= r.endOn); n++) {
        const { client, placeOfSupply, currency, taxMode, lines, notes } = toDto(r);
        const input: InvoiceInput = { client, placeOfSupply, currency, taxMode, lines, notes, issueDate: date, dueDate: addDays(date, r.dueInDays) };
        if (await createDraft(r.owner, input, `${r._id}:${date}`)) result.created++;
        const next = nextDate(date, frequency, r.startOn);
        const ended = Boolean(r.endOn) && next > r.endOn;
        const moved = await Recurring.updateOne({ _id: r._id, nextRunOn: date }, { $set: { nextRunOn: next, ...(ended ? { active: false } : {}) } });
        if (!moved.modifiedCount || ended) break;
        date = next;
      }
    } catch (err) {
      result.failed++;
      logger.error({ err, recurringId: String(r._id) }, "recurring schedule failed");
    }
  }
  return result;
}
