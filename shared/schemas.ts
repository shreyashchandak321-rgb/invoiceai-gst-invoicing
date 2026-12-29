import { z } from "zod";
import { isIsoDate } from "./dates.js";
import { GST_RATES, isValidGstin, OUTSIDE_INDIA, STATES } from "./gst.js";

export const CURRENCIES = ["INR", "USD", "EUR", "GBP", "AED"] as const;
export const PAYMENT_METHODS = ["upi", "bank_transfer", "card", "cash", "cheque", "tds", "other"] as const;
export const FREQUENCIES = ["weekly", "monthly", "quarterly", "yearly"] as const;
export const INVOICE_STATUSES = ["draft", "unpaid", "partially_paid", "overdue", "paid", "cancelled"] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

const text = (max: number) => z.string().trim().max(max);
export const isoDate = z.string().refine(isIsoDate, "Use a real date in YYYY-MM-DD format");
const stateCode = z.string().refine((s) => s in STATES, "Choose a state");
const gstin = z
  .string()
  .trim()
  .toUpperCase()
  .refine((s) => s === "" || isValidGstin(s), "This GSTIN is not valid (check the last character)");
const email = z.union([z.literal(""), z.email("Enter a valid email")]);

export const profileSchema = z
  .strictObject({
    businessName: text(120).min(1, "Business name is required"),
    email,
    phone: text(30),
    address: text(500),
    stateCode: stateCode.refine((s) => s !== OUTSIDE_INDIA, "Choose a state in India"),
    gstin,
    upiId: z
      .string()
      .trim()
      .refine((s) => s === "" || /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z][a-zA-Z0-9.-]{1,63}$/.test(s), "Enter a UPI ID like name@bank"),
    defaultGstRate: z.literal(GST_RATES),
    defaultNotes: text(1000),
    signatoryName: text(100),
    signatoryTitle: text(100),
  })
  .refine((p) => !p.gstin || p.gstin.slice(0, 2) === p.stateCode, {
    path: ["stateCode"],
    message: "State must match the first two digits of your GSTIN",
  });
export type ProfileInput = z.infer<typeof profileSchema>;

export const lineSchema = z.strictObject({
  description: text(300).min(1, "Describe this item"),
  hsn: z.string().trim().regex(/^(\d{4}|\d{6}|\d{8})?$/, "HSN/SAC is 4, 6 or 8 digits"),
  qtyMilli: z.int().positive("Quantity must be more than 0").max(1_000_000_000),
  unitPriceMinor: z.int().min(0).max(100_000_000_000),
  gstRate: z.literal(GST_RATES),
});

export const clientSchema = z.strictObject({
  name: text(120).min(1, "Client name is required"),
  email,
  phone: text(30),
  address: text(500),
  gstin,
});

const invoiceFields = {
  client: clientSchema,
  placeOfSupply: stateCode,
  currency: z.enum(CURRENCIES),
  taxMode: z.enum(["gst", "export_lut", "none"]),
  lines: z.array(lineSchema).min(1, "Add at least one item").max(100),
  notes: text(1000),
};

export const invoiceSchema = z
  .strictObject({ ...invoiceFields, issueDate: isoDate, dueDate: isoDate })
  .refine((i) => i.dueDate >= i.issueDate, {
    path: ["dueDate"],
    message: "Due date can't be before the invoice date",
  });
export type InvoiceInput = z.infer<typeof invoiceSchema>;

export const paymentSchema = z.strictObject({
  /** Generated once per form open, so a double click or a retry can't record the payment twice. */
  requestId: z.uuid(),
  amountMinor: z.int().positive("Enter an amount"),
  paidOn: isoDate,
  method: z.enum(PAYMENT_METHODS),
  reference: text(100),
});
export type PaymentInput = z.infer<typeof paymentSchema>;

export const recurringSchema = z
  .strictObject({
    ...invoiceFields,
    title: text(100).min(1, "Give this schedule a name"),
    frequency: z.enum(FREQUENCIES),
    startOn: isoDate,
    endOn: z.union([z.literal(""), isoDate]),
    dueInDays: z.int().min(0).max(365),
  })
  .refine((r) => r.endOn === "" || r.endOn >= r.startOn, { path: ["endOn"], message: "End date is before the start date" });
export type RecurringInput = z.infer<typeof recurringSchema>;

export const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
  search: z.string().trim().max(100).default(""),
  status: z.enum(INVOICE_STATUSES).optional(),
  from: isoDate.optional(),
  to: isoDate.optional(),
});

export const aiRequestSchema = z.strictObject({
  prompt: z.string().trim().min(5, "Describe the invoice in a few words").max(2000, "Keep it under 2,000 characters"),
});
