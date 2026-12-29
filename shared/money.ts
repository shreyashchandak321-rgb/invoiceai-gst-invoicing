/**
 * Money is stored as integer minor units (paise for INR, cents for USD) and quantity as
 * integer thousandths. Floats are only ever used at the edges, to parse input and to print.
 */

/** round-half-up of (a * b) / divisor, exact for any integers. */
export function mulDiv(a: number, b: number, divisor: number): number {
  const product = BigInt(a) * BigInt(b);
  const d = BigInt(divisor);
  return Number((product * 2n + d) / (d * 2n));
}

/** Parse a plain decimal string into an integer scaled by 10^places. Returns null if it isn't one. */
export function parseDecimal(input: string, places: number): number | null {
  const s = input.trim().replace(/,/g, "");
  const m = /^(\d*)(?:\.(\d*))?$/.exec(s);
  if (!m || (!m[1] && !m[2])) return null;
  const fraction = m[2] ?? "";
  if (fraction.length > places) return null;
  const value = Number((m[1] || "0") + fraction.padEnd(places, "0"));
  return Number.isSafeInteger(value) ? value : null;
}

/** 9950 -> "99.50", without going through a float. */
export function formatDecimal(value: number, places: number, trim = false): string {
  const sign = value < 0 ? "-" : "";
  const digits = Math.abs(value).toString().padStart(places + 1, "0");
  const whole = digits.slice(0, -places);
  let fraction = digits.slice(-places);
  if (trim) fraction = fraction.replace(/0+$/, "");
  return sign + whole + (fraction ? `.${fraction}` : "");
}

export function formatMoney(minor: number, currency = "INR"): string {
  return new Intl.NumberFormat(currency === "INR" ? "en-IN" : "en-US", { style: "currency", currency }).format(
    minor / 100,
  );
}

const ONES = [
  "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve",
  "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen",
];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function indianWords(n: number): string {
  if (n === 0) return "";
  if (n < 20) return ONES[n]!;
  if (n < 100) return [TENS[Math.floor(n / 10)], ONES[n % 10]].filter(Boolean).join(" ");
  for (const [size, name] of [[10_000_000, "Crore"], [100_000, "Lakh"], [1000, "Thousand"], [100, "Hundred"]] as const) {
    if (n >= size) return [indianWords(Math.floor(n / size)), name, indianWords(n % size)].filter(Boolean).join(" ");
  }
  return "";
}

/** Indian-system amount in words, for INR invoices. */
export function rupeesInWords(paise: number): string {
  const rupees = Math.floor(paise / 100);
  const rest = paise % 100;
  const main = `Rupees ${indianWords(rupees) || "Zero"}`;
  return `${main}${rest ? ` and ${indianWords(rest)} Paise` : ""} Only`;
}
