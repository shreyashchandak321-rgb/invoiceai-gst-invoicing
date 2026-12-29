import { mulDiv } from "./money.js";

/** GST state codes: the first two digits of a GSTIN. */
export const STATES: Record<string, string> = {
  "01": "Jammu and Kashmir", "02": "Himachal Pradesh", "03": "Punjab", "04": "Chandigarh", "05": "Uttarakhand",
  "06": "Haryana", "07": "Delhi", "08": "Rajasthan", "09": "Uttar Pradesh", "10": "Bihar", "11": "Sikkim",
  "12": "Arunachal Pradesh", "13": "Nagaland", "14": "Manipur", "15": "Mizoram", "16": "Tripura",
  "17": "Meghalaya", "18": "Assam", "19": "West Bengal", "20": "Jharkhand", "21": "Odisha",
  "22": "Chhattisgarh", "23": "Madhya Pradesh", "24": "Gujarat",
  "26": "Dadra and Nagar Haveli and Daman and Diu", "27": "Maharashtra", "29": "Karnataka", "30": "Goa",
  "31": "Lakshadweep", "32": "Kerala", "33": "Tamil Nadu", "34": "Puducherry",
  "35": "Andaman and Nicobar Islands", "36": "Telangana", "37": "Andhra Pradesh", "38": "Ladakh",
  "97": "Other Territory",
  "96": "Outside India",
};

/** Place of supply for exports. Never a supplier's own state. */
export const OUTSIDE_INDIA = "96";

/** Rates offered in the UI, in percent. 12 and 28 remain for the few entries still on the older slabs. */
export const GST_RATES = [0, 0.25, 3, 5, 12, 18, 28, 40] as const;

const ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** Format, state code and mod-36 check character. It does not prove the GSTIN is registered. */
export function isValidGstin(gstin: string): boolean {
  if (!/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin)) return false;
  const state = gstin.slice(0, 2);
  if (!STATES[state] || state === OUTSIDE_INDIA) return false;
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const product = ALPHABET.indexOf(gstin[i]!) * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  }
  return ALPHABET[(36 - (sum % 36)) % 36] === gstin[14];
}

export type TaxMode =
  /** Registered supplier, taxable supply: CGST + SGST within a state, IGST between states. */
  | "gst"
  /** Zero-rated export under LUT: no tax charged. */
  | "export_lut"
  /** Supplier has no GSTIN, so no tax may be charged. */
  | "none";

export interface LineInput {
  description: string;
  hsn: string;
  qtyMilli: number;
  unitPriceMinor: number;
  gstRate: number;
}
export interface Line extends LineInput {
  taxableMinor: number;
  cgstMinor: number;
  sgstMinor: number;
  igstMinor: number;
  totalMinor: number;
}
export interface Totals {
  taxableMinor: number;
  cgstMinor: number;
  sgstMinor: number;
  igstMinor: number;
  taxMinor: number;
  totalMinor: number;
}

/**
 * The only place tax is calculated. The browser calls it for the live preview and the server
 * calls it again on save, so client-sent totals are never trusted.
 */
export function calculate(
  lines: LineInput[],
  taxMode: TaxMode,
  supplierState: string,
  placeOfSupply: string,
): { lines: Line[]; totals: Totals } {
  const intraState = supplierState === placeOfSupply;
  const totals: Totals = { taxableMinor: 0, cgstMinor: 0, sgstMinor: 0, igstMinor: 0, taxMinor: 0, totalMinor: 0 };

  const computed = lines.map((line): Line => {
    const taxableMinor = mulDiv(line.unitPriceMinor, line.qtyMilli, 1000);
    const basisPoints = taxMode === "gst" ? Math.round(line.gstRate * 100) : 0;
    // Each half is rounded on its own so CGST and SGST are always equal.
    const half = intraState ? mulDiv(taxableMinor, basisPoints, 20_000) : 0;
    const igstMinor = intraState ? 0 : mulDiv(taxableMinor, basisPoints, 10_000);
    const totalMinor = taxableMinor + half * 2 + igstMinor;
    totals.taxableMinor += taxableMinor;
    totals.cgstMinor += half;
    totals.sgstMinor += half;
    totals.igstMinor += igstMinor;
    totals.totalMinor += totalMinor;
    return { ...line, gstRate: basisPoints / 100, taxableMinor, cgstMinor: half, sgstMinor: half, igstMinor, totalMinor };
  });
  totals.taxMinor = totals.cgstMinor + totals.sgstMinor + totals.igstMinor;
  return { lines: computed, totals };
}
