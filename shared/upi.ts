import { formatDecimal } from "./money.js";

/** UPI deep link. Opens the payer's own app; it does not tell us whether they paid. */
export function upiLink(p: { upiId: string; name: string; amountMinor: number; note: string }): string {
  const q: [string, string][] = [
    ["pa", p.upiId],
    ["pn", p.name],
    ["am", formatDecimal(p.amountMinor, 2)],
    ["cu", "INR"],
    ["tn", p.note.slice(0, 50)],
  ];
  // Some UPI apps don't decode "+" as a space, so URLSearchParams is not safe here.
  return `upi://pay?${q.map(([k, v]) => `${k}=${encodeURIComponent(v).replace("%40", "@")}`).join("&")}`;
}

export type MessageLanguage = "en" | "hi";
export type MessageKind = "share" | "reminder";

export function invoiceMessage(
  p: { kind: MessageKind; language: MessageLanguage; client: string; supplier: string; number: string; amount: string; due: string; url: string },
): string {
  if (p.language === "hi") {
    return p.kind === "share"
      ? `नमस्ते ${p.client},\n${p.supplier} की ओर से इनवॉइस ${p.number}: ${p.amount}, अंतिम तिथि ${p.due}।\nदेखें और भुगतान करें: ${p.url}\nधन्यवाद!`
      : `नमस्ते ${p.client},\nयाद दिलाना था कि इनवॉइस ${p.number} के ${p.amount} बाकी हैं। अंतिम तिथि: ${p.due}।\nदेखें और भुगतान करें: ${p.url}\nअगर भुगतान हो चुका है तो इस संदेश को अनदेखा करें। धन्यवाद, ${p.supplier}`;
  }
  return p.kind === "share"
    ? `Hi ${p.client},\nHere's invoice ${p.number} from ${p.supplier} for ${p.amount}, due ${p.due}.\nView and pay: ${p.url}\nThank you!`
    : `Hi ${p.client},\nA quick reminder that ${p.amount} is open on invoice ${p.number}, due ${p.due}.\nView and pay: ${p.url}\nIf you've already paid, please ignore this. Thanks, ${p.supplier}`;
}

/** WhatsApp click-to-chat. Ten-digit numbers are assumed to be Indian mobiles. */
export function whatsappLink(phone: string, message: string): string {
  const digits = phone.replace(/\D/g, "").replace(/^0+/, "");
  const number = digits.length === 10 ? `91${digits}` : digits;
  return `https://wa.me/${number.length >= 11 ? number : ""}?text=${encodeURIComponent(message)}`;
}
