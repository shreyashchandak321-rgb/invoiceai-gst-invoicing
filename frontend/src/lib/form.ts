import type { z } from "zod";
import { calculate, OUTSIDE_INDIA, type LineInput, type TaxMode } from "../../../shared/gst";
import { formatDecimal, parseDecimal } from "../../../shared/money";
import type { InvoiceInput } from "../../../shared/schemas";
import type { AiDraft, InvoiceDto, Party, ProfileDto } from "../../../shared/types";

/** Quantity and price stay as the text the user typed until save, so "99." can become "99.50". */
export interface FormLine { key: string; description: string; hsn: string; qty: string; price: string; gstRate: number }
export interface BillForm {
  client: Party;
  placeOfSupply: string;
  currency: InvoiceInput["currency"];
  taxMode: TaxMode;
  lines: FormLine[];
  notes: string;
}
export type Errors = Record<string, string>;

export const emptyClient = (): Party => ({ name: "", email: "", phone: "", address: "", gstin: "" });
export const emptyLine = (gstRate: number): FormLine => ({ key: crypto.randomUUID(), description: "", hsn: "", qty: "1", price: "", gstRate });

export function blankForm(p: ProfileDto): BillForm {
  return {
    client: emptyClient(), placeOfSupply: p.stateCode, currency: "INR", taxMode: p.gstin ? "gst" : "none",
    lines: [emptyLine(p.gstin ? p.defaultGstRate : 0)], notes: p.defaultNotes,
  };
}

const toFormLines = (lines: LineInput[]): FormLine[] =>
  lines.map((l) => ({
    key: crypto.randomUUID(), description: l.description, hsn: l.hsn, gstRate: l.gstRate,
    qty: formatDecimal(l.qtyMilli, 3, true), price: l.unitPriceMinor ? formatDecimal(l.unitPriceMinor, 2) : "",
  }));

export function formFromInvoice(i: Pick<InvoiceDto, "client" | "placeOfSupply" | "currency" | "taxMode" | "lines" | "notes">): BillForm {
  return { client: i.client, placeOfSupply: i.placeOfSupply, currency: i.currency as BillForm["currency"], taxMode: i.taxMode, lines: toFormLines(i.lines), notes: i.notes };
}

export function formFromAi(d: AiDraft, p: ProfileDto): BillForm {
  const abroad = d.currency !== "INR";
  return {
    client: d.client, currency: d.currency as BillForm["currency"], notes: d.notes, lines: toFormLines(d.lines),
    placeOfSupply: abroad ? OUTSIDE_INDIA : d.client.gstin.slice(0, 2) || p.stateCode,
    taxMode: !p.gstin ? "none" : abroad ? "export_lut" : "gst",
  };
}

/** NaN marks text that isn't a number, which the schema then rejects with a message. */
export function toLineInputs(lines: FormLine[]): LineInput[] {
  return lines.map(({ description, hsn, qty, price, gstRate }) => ({
    description, hsn, gstRate, qtyMilli: parseDecimal(qty, 3) ?? NaN, unitPriceMinor: parseDecimal(price, 2) ?? NaN,
  }));
}

export function previewTotals(form: BillForm, supplierState: string) {
  const usable = toLineInputs(form.lines).map((l) => ({ ...l, qtyMilli: l.qtyMilli || 0, unitPriceMinor: l.unitPriceMinor || 0 }));
  return calculate(usable, form.taxMode, supplierState, form.placeOfSupply);
}

export function toPayload(form: BillForm) {
  return { ...form, lines: toLineInputs(form.lines) };
}

export function validate<T>(schema: z.ZodType<T>, value: unknown): { data: T; errors: null } | { data: null; errors: Errors } {
  const r = schema.safeParse(value);
  if (r.success) return { data: r.data, errors: null };
  const errors: Errors = {};
  for (const i of r.error.issues) {
    const path = i.path.join(".");
    errors[path] ??= /\.(qtyMilli|unitPriceMinor)$/.test(path) && i.code === "invalid_type"
      ? path.endsWith("qtyMilli") ? "Up to 3 decimals" : "Up to 2 decimals"
      : i.message;
  }
  return { data: null, errors };
}
