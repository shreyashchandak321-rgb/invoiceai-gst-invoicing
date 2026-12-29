import type { InvoiceDto } from "../../shared/types.js";
import { HttpError } from "../lib/errors.js";

/**
 * STUB. NOT CONNECTED TO ANY GOVERNMENT SYSTEM.
 *
 * An IRN (e-invoice) or e-way bill number is only real if it comes back from the Invoice
 * Registration Portal or the e-way bill system. Reaching those needs credentials tied to a real
 * GSTIN, directly or through a GST Suvidha Provider (GSP). This always answers 501 and never makes up
 * a number, a QR code or a "success" state.
 *
 * To connect one for real, implement this interface against a GSP sandbox. See docs/ROADMAP.md.
 */
export interface GovernmentPortal {
  register(invoice: InvoiceDto): Promise<{ reference: string; signedQr: string; acknowledgedAt: string }>;
}

export async function requestRegistration(_invoice: InvoiceDto, kind: "einvoice" | "ewaybill"): Promise<never> {
  const name = kind === "einvoice" ? "e-Invoice (IRN)" : "E-way bill";
  throw new HttpError(501, "not_connected", `${name} isn't connected. Nothing was sent to any government portal`);
}
