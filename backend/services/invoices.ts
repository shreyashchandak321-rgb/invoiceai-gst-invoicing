import { randomBytes } from "node:crypto";
import { Types, type QueryFilter } from "mongoose";
import type { z } from "zod";
import { financialYear, todayIST } from "../../shared/dates.js";
import { calculate, OUTSIDE_INDIA } from "../../shared/gst.js";
import { formatMoney } from "../../shared/money.js";
import type { InvoiceInput, InvoiceStatus, listQuerySchema, PaymentInput } from "../../shared/schemas.js";
import type { InvoiceDto, InvoiceSummary, PublicInvoiceDto } from "../../shared/types.js";
import { isDuplicateKey } from "../lib/db.js";
import { conflict, HttpError, notFound } from "../lib/errors.js";
import { Invoice, type InvoiceFields } from "../models/index.js";
import { assetUrls } from "./assets.js";
import { requireProfile } from "./profile.js";

type Stored = InvoiceFields & { _id: Types.ObjectId };

export function objectId(id: string, what = "Invoice"): Types.ObjectId {
  if (!/^[a-f\d]{24}$/i.test(id)) throw notFound(what);
  return new Types.ObjectId(id);
}

const event = (action: string, detail = "") => ({ at: new Date(), action, detail });

// ── Status ────────────────────────────────────────────────────────────────
// Status is worked out from stored facts, so an invoice turns overdue by itself at midnight IST.

export function statusOf(i: Pick<Stored, "state" | "balanceMinor" | "paidMinor" | "dueDate">, today = todayIST()): InvoiceStatus {
  if (i.state !== "issued") return i.state;
  if (i.balanceMinor <= 0) return "paid";
  if (i.dueDate < today) return "overdue";
  return i.paidMinor > 0 ? "partially_paid" : "unpaid";
}

export function statusFilter(status: InvoiceStatus, today = todayIST()): QueryFilter<InvoiceFields> {
  switch (status) {
    case "draft":
    case "cancelled":
      return { state: status };
    case "paid":
      return { state: "issued", balanceMinor: { $lte: 0 } };
    case "overdue":
      return { state: "issued", balanceMinor: { $gt: 0 }, dueDate: { $lt: today } };
    case "partially_paid":
      return { state: "issued", balanceMinor: { $gt: 0 }, paidMinor: { $gt: 0 }, dueDate: { $gte: today } };
    case "unpaid":
      return { state: "issued", balanceMinor: { $gt: 0 }, paidMinor: 0, dueDate: { $gte: today } };
  }
}

// ── Mapping ───────────────────────────────────────────────────────────────

export function toSummary(i: Stored): InvoiceSummary {
  return {
    id: String(i._id),
    number: i.state === "draft" ? null : i.number,
    status: statusOf(i),
    clientName: i.client.name,
    currency: i.currency,
    totalMinor: i.totalMinor,
    balanceMinor: i.balanceMinor,
    issueDate: i.issueDate,
    dueDate: i.dueDate,
  };
}

async function toDto(i: Stored): Promise<InvoiceDto> {
  return {
    ...toSummary(i),
    supplier: i.supplier,
    client: i.client,
    placeOfSupply: i.placeOfSupply,
    taxMode: i.taxMode,
    lines: i.lines,
    notes: i.notes,
    taxableMinor: i.taxableMinor,
    cgstMinor: i.cgstMinor,
    sgstMinor: i.sgstMinor,
    igstMinor: i.igstMinor,
    taxMinor: i.taxMinor,
    paidMinor: i.paidMinor,
    payments: i.payments.map((p) => ({
      id: String(p._id),
      amountMinor: p.amountMinor ?? 0,
      paidOn: p.paidOn ?? "",
      method: p.method as PaymentInput["method"],
      reference: p.reference,
    })),
    shareToken: i.shareToken ?? null,
    history: i.history.map((h) => ({ at: h.at?.toISOString() ?? "", action: h.action ?? "", detail: h.detail })),
    assets: await assetUrls(i.owner, i.assetIds),
  };
}

// ── Building ──────────────────────────────────────────────────────────────

/** Turns user input into the stored amounts, using the supplier's own profile and never client-sent totals. */
async function build(owner: string, input: InvoiceInput) {
  const profile = await requireProfile(owner);
  if (!profile.gstin && input.taxMode !== "none") {
    throw new HttpError(422, "invalid", "Add your GSTIN to the business profile before charging GST");
  }
  if (profile.gstin && input.taxMode === "none") {
    throw new HttpError(422, "invalid", "You have a GSTIN, so choose GST (use 0% for exempt items) or export");
  }
  if (input.taxMode === "gst" && input.currency !== "INR") {
    throw new HttpError(422, "invalid", "GST invoices must be in INR. For overseas clients choose export under LUT");
  }
  if ((input.taxMode === "export_lut") !== (input.placeOfSupply === OUTSIDE_INDIA) && input.taxMode !== "none") {
    throw new HttpError(422, "invalid", "Exports need a place of supply outside India, and GST invoices need an Indian state");
  }
  const { lines, totals } = calculate(input.lines, input.taxMode, profile.stateCode, input.placeOfSupply);
  return {
    ...input,
    lines,
    ...totals,
    paidMinor: 0,
    balanceMinor: totals.totalMinor,
    supplier: {
      name: profile.businessName,
      email: profile.email,
      phone: profile.phone,
      address: profile.address,
      gstin: profile.gstin,
      stateCode: profile.stateCode,
      upiId: profile.upiId,
      signatoryName: profile.signatoryName,
      signatoryTitle: profile.signatoryTitle,
    },
    assetIds: profile.assetIds,
  };
}

/** `sourceKey` makes creation idempotent for schedules: a repeat returns null instead of a second draft. */
export async function createDraft(owner: string, input: InvoiceInput, sourceKey?: string): Promise<InvoiceDto | null> {
  const _id = new Types.ObjectId();
  try {
    const doc = await Invoice.create({
      ...(await build(owner, input)),
      _id,
      owner,
      number: `DRAFT-${_id}`,
      ...(sourceKey ? { sourceKey } : {}),
      history: [event("created", sourceKey ? "From a recurring schedule" : "")],
    });
    return await toDto(doc.toObject() as Stored);
  } catch (err) {
    if (sourceKey && isDuplicateKey(err)) return null;
    throw err;
  }
}

async function load(owner: string, id: string): Promise<Stored> {
  const doc = await Invoice.findOne({ _id: objectId(id), owner }).lean<Stored>();
  if (!doc) throw notFound("Invoice");
  return doc;
}

export async function getInvoice(owner: string, id: string) {
  return toDto(await load(owner, id));
}

export async function updateDraft(owner: string, id: string, input: InvoiceInput) {
  const doc = await Invoice.findOneAndUpdate(
    { _id: objectId(id), owner, state: "draft" },
    { $set: await build(owner, input), $push: { history: event("edited") } },
    { returnDocument: "after", runValidators: true },
  ).lean<Stored>();
  if (doc) return toDto(doc);
  await load(owner, id);
  throw conflict("Issued invoices can't be edited. Cancel this one and create a corrected copy");
}

export async function deleteDraft(owner: string, id: string) {
  const { deletedCount } = await Invoice.deleteOne({ _id: objectId(id), owner, state: "draft" });
  if (deletedCount) return;
  await load(owner, id);
  throw conflict("Issued invoices can't be deleted, because that would leave a gap in your numbering. Cancel it instead");
}

/**
 * Gives a draft its permanent number. GST needs numbers to be consecutive, so there is no
 * separate counter that could advance without an invoice being saved. Instead we take
 * "highest so far + 1" and let the unique index on (owner, number) reject the loser of a race,
 * who tries again with the next number.
 */
export async function issueInvoice(owner: string, id: string) {
  const draft = await load(owner, id);
  if (draft.state !== "draft") throw conflict("This invoice has already been issued");
  const { client, placeOfSupply, currency, taxMode, notes, issueDate, dueDate } = draft;
  const fresh = await build(owner, {
    client, placeOfSupply, notes, issueDate, dueDate, taxMode,
    currency: currency as InvoiceInput["currency"],
    lines: draft.lines.map(({ description, hsn, qtyMilli, unitPriceMinor, gstRate }) => ({
      description, hsn, qtyMilli, unitPriceMinor, gstRate: gstRate as InvoiceInput["lines"][number]["gstRate"],
    })),
  });
  if (fresh.totalMinor <= 0) throw new HttpError(422, "invalid", "An invoice needs a total above zero before you issue it");
  if (taxMode === "gst" && client.gstin && draft.lines.some((l) => !l.hsn)) {
    throw new HttpError(422, "invalid", "Add an HSN/SAC code to every item: it is required when your client has a GSTIN");
  }

  const fy = financialYear(issueDate);
  for (let attempt = 0; attempt < 30; attempt++) {
    const last = await Invoice.findOne({ owner, fy }).sort({ seq: -1 }).select("seq").lean();
    const seq = (last?.seq ?? 0) + 1;
    const number = `INV/${fy}/${String(seq).padStart(4, "0")}`;
    try {
      const doc = await Invoice.findOneAndUpdate(
        // Matching updatedAt means an edit made in another tab can't slip in unnoticed.
        { _id: draft._id, owner, state: "draft", updatedAt: (draft as Stored & { updatedAt: Date }).updatedAt },
        { $set: { ...fresh, state: "issued", number, fy, seq }, $push: { history: event("issued", number) } },
        { returnDocument: "after" },
      ).lean<Stored>();
      if (!doc) throw conflict("This draft changed while you were issuing it. Reload and try again");
      return await toDto(doc);
    } catch (err) {
      if (!isDuplicateKey(err)) throw err;
      await new Promise((r) => setTimeout(r, Math.random() * 20 * (attempt + 1)));
    }
  }
  throw new HttpError(503, "busy", "Couldn't get an invoice number just now. Please try again");
}

export async function cancelInvoice(owner: string, id: string) {
  const doc = await Invoice.findOneAndUpdate(
    { _id: objectId(id), owner, state: "issued", paidMinor: 0 },
    { $set: { state: "cancelled" }, $push: { history: event("cancelled") } },
    { returnDocument: "after" },
  ).lean<Stored>();
  if (doc) return toDto(doc);
  const current = await load(owner, id);
  throw conflict(current.state === "issued" ? "Remove the recorded payments before cancelling" : `This invoice is ${current.state}`);
}

// ── Payments ──────────────────────────────────────────────────────────────

export async function addPayment(owner: string, id: string, p: PaymentInput) {
  if (p.paidOn > todayIST()) throw new HttpError(422, "invalid", "Payment date can't be in the future");
  const _id = objectId(id);
  // Every rule sits in the filter, so two requests at once can't overpay or double-record.
  const doc = await Invoice.findOneAndUpdate(
    { _id, owner, state: "issued", balanceMinor: { $gte: p.amountMinor }, "payments.requestId": { $ne: p.requestId } },
    {
      $inc: { paidMinor: p.amountMinor, balanceMinor: -p.amountMinor },
      $push: {
        payments: { ...p, _id: new Types.ObjectId() },
        history: event("payment recorded", p.method === "tds" ? "TDS deducted by client" : p.method.replace("_", " ")),
      },
    },
    { returnDocument: "after" },
  ).lean<Stored>();
  if (doc) return toDto(doc);

  const current = await load(owner, id);
  if (current.payments.some((x) => x.requestId === p.requestId)) return toDto(current);
  if (current.state !== "issued") throw conflict("Issue the invoice before recording a payment");
  throw conflict(`Only ${formatMoney(current.balanceMinor, current.currency)} is left to pay on this invoice`);
}

export async function removePayment(owner: string, id: string, paymentId: string) {
  const current = await load(owner, id);
  const payment = current.payments.find((p) => String(p._id) === paymentId);
  if (!payment) throw notFound("Payment");
  const amount = payment.amountMinor ?? 0;
  const doc = await Invoice.findOneAndUpdate(
    { _id: current._id, owner, "payments._id": payment._id },
    {
      $inc: { paidMinor: -amount, balanceMinor: amount },
      $pull: { payments: { _id: payment._id } },
      $push: { history: event("payment removed") },
    },
    { returnDocument: "after" },
  ).lean<Stored>();
  if (!doc) throw notFound("Payment");
  return toDto(doc);
}

// ── Sharing ───────────────────────────────────────────────────────────────

export async function shareInvoice(owner: string, id: string) {
  const current = await load(owner, id);
  if (current.state === "draft") throw conflict("Issue the invoice before sharing it");
  if (current.shareToken) return toDto(current);
  const doc = await Invoice.findOneAndUpdate(
    { _id: current._id, owner, shareToken: { $exists: false } },
    { $set: { shareToken: randomBytes(24).toString("base64url") }, $push: { history: event("link created") } },
    { returnDocument: "after" },
  ).lean<Stored>();
  return toDto(doc ?? (await load(owner, id)));
}

export async function unshareInvoice(owner: string, id: string) {
  const doc = await Invoice.findOneAndUpdate(
    { _id: objectId(id), owner, shareToken: { $exists: true } },
    { $unset: { shareToken: 1 }, $push: { history: event("link turned off") } },
    { returnDocument: "after" },
  ).lean<Stored>();
  return toDto(doc ?? (await load(owner, id)));
}

export async function getShared(token: string): Promise<PublicInvoiceDto> {
  const doc = /^[\w-]{32}$/.test(token) ? await Invoice.findOne({ shareToken: token }).lean<Stored>() : null;
  if (!doc) throw notFound("Invoice");
  // Listed the long way round on purpose: anything added to InvoiceDto stays private unless it is added here.
  const d = await toDto(doc);
  return {
    number: d.number, status: d.status, clientName: d.clientName, currency: d.currency, totalMinor: d.totalMinor,
    balanceMinor: d.balanceMinor, issueDate: d.issueDate, dueDate: d.dueDate, supplier: d.supplier, client: d.client,
    placeOfSupply: d.placeOfSupply, taxMode: d.taxMode, lines: d.lines, notes: d.notes, taxableMinor: d.taxableMinor,
    cgstMinor: d.cgstMinor, sgstMinor: d.sgstMinor, igstMinor: d.igstMinor, taxMinor: d.taxMinor,
    paidMinor: d.paidMinor, assets: d.assets,
  };
}

// ── Lists ─────────────────────────────────────────────────────────────────

export const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export const SUMMARY_FIELDS = "number state client.name currency totalMinor paidMinor balanceMinor issueDate dueDate";

export async function listInvoices(owner: string, q: z.infer<typeof listQuerySchema>) {
  const filter: QueryFilter<InvoiceFields> = { owner, ...(q.status ? statusFilter(q.status) : {}) };
  if (q.search) {
    const pattern = new RegExp(escapeRegex(q.search), "i");
    filter.$or = [{ "client.name": pattern }, { "client.email": pattern }, { number: pattern }];
  }
  if (q.from || q.to) filter.issueDate = { ...(q.from ? { $gte: q.from } : {}), ...(q.to ? { $lte: q.to } : {}) };
  const [rows, total] = await Promise.all([
    Invoice.find(filter).select(SUMMARY_FIELDS).sort({ issueDate: -1, _id: -1 }).skip((q.page - 1) * q.limit).limit(q.limit).lean<Stored[]>(),
    Invoice.countDocuments(filter),
  ]);
  return { items: rows.map(toSummary), page: q.page, pages: Math.max(1, Math.ceil(total / q.limit)), total };
}

