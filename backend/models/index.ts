import mongoose, { Schema, type InferSchemaType, type Model, type HydratedDocument } from "mongoose";

const str = { type: String, default: "" } as const;
const minor = { type: Number, required: true, default: 0 } as const;

const partyFields = { name: str, email: str, phone: str, address: str, gstin: str };
const lineSchema = new Schema(
  {
    description: str, hsn: str,
    qtyMilli: minor, unitPriceMinor: minor, gstRate: minor,
    taxableMinor: minor, cgstMinor: minor, sgstMinor: minor, igstMinor: minor, totalMinor: minor,
  },
  { _id: false },
);

const invoiceSchema = new Schema(
  {
    owner: { type: String, required: true },
    /** Real number once issued. Drafts hold a unique placeholder so one plain unique index covers both. */
    number: { type: String, required: true },
    fy: str,
    seq: { type: Number, default: 0 },
    /** Only facts are stored. "overdue" and "paid" are worked out from the date and the balance. */
    state: { type: String, enum: ["draft", "issued", "cancelled"], default: "draft" },
    issueDate: { type: String, required: true },
    dueDate: { type: String, required: true },
    supplier: { type: new Schema({ ...partyFields, stateCode: str, upiId: str, signatoryName: str, signatoryTitle: str }, { _id: false }), required: true },
    assetIds: { type: new Schema({ logo: str, signature: str, stamp: str }, { _id: false }), default: {} },
    client: { type: new Schema(partyFields, { _id: false }), required: true },
    placeOfSupply: { type: String, required: true },
    currency: { type: String, required: true },
    taxMode: { type: String, enum: ["gst", "export_lut", "none"], required: true },
    lines: { type: [lineSchema], required: true },
    taxableMinor: minor, cgstMinor: minor, sgstMinor: minor, igstMinor: minor, taxMinor: minor, totalMinor: minor,
    paidMinor: minor,
    /** Always totalMinor - paidMinor. Stored so queries can filter on it and payments can update it atomically. */
    balanceMinor: minor,
    payments: {
      type: [new Schema({ requestId: String, amountMinor: Number, paidOn: String, method: String, reference: str })],
      default: [],
    },
    notes: str,
    /** Unguessable id for the client page. Grants read access to this one invoice until revoked. */
    shareToken: { type: String },
    /** "<schedule id>:<date>" for invoices made by a schedule, so a rerun can't create a second one. */
    sourceKey: { type: String },
    history: { type: [new Schema({ at: Date, action: String, detail: str }, { _id: false })], default: [] },
  },
  { timestamps: true },
);
invoiceSchema.index({ owner: 1, number: 1 }, { unique: true });
invoiceSchema.index({ owner: 1, issueDate: -1, _id: -1 });
invoiceSchema.index({ owner: 1, fy: 1, seq: -1 });
invoiceSchema.index({ shareToken: 1 }, { unique: true, sparse: true });
invoiceSchema.index({ sourceKey: 1 }, { unique: true, sparse: true });

const profileSchema = new Schema(
  {
    owner: { type: String, required: true, unique: true },
    businessName: str, email: str, phone: str, address: str, stateCode: str, gstin: str, upiId: str,
    defaultGstRate: { type: Number, default: 18 },
    defaultNotes: str, signatoryName: str, signatoryTitle: str,
    assetIds: { type: new Schema({ logo: str, signature: str, stamp: str }, { _id: false }), default: {} },
  },
  { timestamps: true },
);

/** Images are kept apart from invoices so lists stay small, and are never edited, so issued invoices don't change. */
const assetSchema = new Schema({
  owner: { type: String, required: true },
  sha256: { type: String, required: true },
  mime: { type: String, required: true },
  base64: { type: String, required: true },
});
assetSchema.index({ owner: 1, sha256: 1 }, { unique: true });

const recurringSchema = new Schema(
  {
    owner: { type: String, required: true },
    title: { type: String, required: true },
    client: { type: new Schema(partyFields, { _id: false }), required: true },
    placeOfSupply: String, currency: String, taxMode: String,
    lines: { type: [new Schema({ description: str, hsn: str, qtyMilli: minor, unitPriceMinor: minor, gstRate: minor }, { _id: false })], required: true },
    notes: str,
    frequency: { type: String, required: true },
    startOn: { type: String, required: true },
    endOn: str,
    dueInDays: { type: Number, default: 0 },
    nextRunOn: { type: String, required: true },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);
recurringSchema.index({ active: 1, nextRunOn: 1 });
recurringSchema.index({ owner: 1 });

/** Fixed-window counters. In MongoDB because serverless instances don't share memory. */
const rateSchema = new Schema({ _id: String, count: { type: Number, default: 0 }, expiresAt: Date });
rateSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export type InvoiceFields = InferSchemaType<typeof invoiceSchema>;
export type InvoiceDoc = HydratedDocument<InvoiceFields>;
export type ProfileFields = InferSchemaType<typeof profileSchema>;
export type ProfileDoc = HydratedDocument<ProfileFields>;
export type RecurringFields = InferSchemaType<typeof recurringSchema>;
export type RecurringDoc = HydratedDocument<RecurringFields>;

function define<T>(name: string, schema: Schema): Model<T> {
  return (mongoose.models[name] as Model<T> | undefined) ?? (mongoose.model(name, schema) as unknown as Model<T>);
}
export const Invoice = define<InvoiceFields>("Invoice", invoiceSchema);
export const Profile = define<ProfileFields>("Profile", profileSchema);
export const Asset = define<InferSchemaType<typeof assetSchema>>("Asset", assetSchema);
export const Recurring = define<RecurringFields>("Recurring", recurringSchema);
export const RateLimit = define<{ _id: string; count: number; expiresAt: Date }>("RateLimit", rateSchema);
