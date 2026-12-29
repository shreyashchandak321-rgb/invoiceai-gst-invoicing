import type { Line, TaxMode, Totals } from "./gst.js";
import type { InvoiceStatus, PaymentInput, ProfileInput, RecurringInput } from "./schemas.js";

/** API response shapes, shared by the Express routes and the React app. */
export type AssetKind = "logo" | "signature" | "stamp";
export type AssetUrls = Partial<Record<AssetKind, string>>;

export interface ProfileDto extends ProfileInput {
  assets: AssetUrls;
}
export interface Party {
  name: string;
  email: string;
  phone: string;
  address: string;
  gstin: string;
}
export interface SupplierSnapshot extends Party {
  stateCode: string;
  upiId: string;
  signatoryName: string;
  signatoryTitle: string;
}
export interface InvoiceSummary {
  id: string;
  number: string | null;
  status: InvoiceStatus;
  clientName: string;
  currency: string;
  totalMinor: number;
  balanceMinor: number;
  issueDate: string;
  dueDate: string;
}
export interface InvoiceDto extends InvoiceSummary, Omit<Totals, "totalMinor"> {
  supplier: SupplierSnapshot;
  client: Party;
  placeOfSupply: string;
  taxMode: TaxMode;
  lines: Line[];
  notes: string;
  paidMinor: number;
  payments: (Omit<PaymentInput, "requestId"> & { id: string })[];
  shareToken: string | null;
  assets: AssetUrls;
  history: { at: string; action: string; detail: string }[];
}
/** What someone holding a share link can see: no payment history, no internal ids. */
export type PublicInvoiceDto = Omit<InvoiceDto, "id" | "payments" | "shareToken" | "history">;

export interface RecurringDto extends RecurringInput {
  id: string;
  active: boolean;
  nextRunOn: string;
}
export interface DashboardDto {
  currency: string;
  outstandingMinor: number;
  overdueMinor: number;
  overdueCount: number;
  draftCount: number;
  months: { month: string; billedMinor: number; collectedMinor: number }[];
  toChase: InvoiceSummary[];
  topClients: { name: string; billedMinor: number }[];
}
export interface GstReportDto {
  month: string;
  rows: (Omit<Totals, "totalMinor"> & { gstRate: number; kind: "b2b" | "b2c" })[];
  totals: Omit<Totals, "totalMinor">;
  invoiceCount: number;
  exportCount: number;
  exportsByCurrency: { currency: string; valueMinor: number }[];
}
export interface AiDraft {
  client: Party;
  currency: string;
  issueDate: string;
  dueDate: string;
  notes: string;
  lines: { description: string; hsn: string; qtyMilli: number; unitPriceMinor: number; gstRate: number }[];
}
export interface AiResult {
  draft: AiDraft;
  /** Things the guardrails could not tie back to the user's text. Shown before anything is saved. */
  warnings: string[];
}
