import { describe, expect, it } from "vitest";
import { addMonths, financialYear, isIsoDate, todayIST } from "../../shared/dates.js";
import { calculate, isValidGstin } from "../../shared/gst.js";
import { formatDecimal, formatMoney, mulDiv, parseDecimal, rupeesInWords } from "../../shared/money.js";
import { invoiceMessage, upiLink, whatsappLink } from "../../shared/upi.js";

const line = (unitPriceMinor: number, qtyMilli = 1000, gstRate = 18) => ({ description: "x", hsn: "", unitPriceMinor, qtyMilli, gstRate });

describe("money", () => {
  it("parses decimals exactly, without floats", () => {
    expect(parseDecimal("99.50", 2)).toBe(9950);
    expect(parseDecimal("1,00,000", 2)).toBe(10_000_000);
    expect(parseDecimal("1.005", 2)).toBeNull();
    expect(parseDecimal(".5", 3)).toBe(500);
    for (const bad of ["", ".", "abc", "-1", "1e5", "1.2.3"]) expect(parseDecimal(bad, 2)).toBeNull();
  });
  it("round-trips through formatDecimal", () => {
    for (const s of ["0.00", "0.05", "99.50", "123456789.01"]) expect(formatDecimal(parseDecimal(s, 2)!, 2)).toBe(s);
    expect(formatDecimal(1500, 3, true)).toBe("1.5");
    expect(formatDecimal(1000, 3, true)).toBe("1");
  });
  it("rounds half up and stays exact past 2^53", () => {
    expect(mulDiv(5, 1, 2)).toBe(3);
    expect(mulDiv(100_000_000_000, 90_000, 10_000)).toBe(900_000_000_000);
    expect(mulDiv(9_007_199_254_740_991, 3, 3)).toBe(9_007_199_254_740_991);
  });
  it("formats and spells out rupees the Indian way", () => {
    expect(formatMoney(12_345_678_90)).toBe("₹1,23,45,678.90");
    expect(rupeesInWords(12_345_678_90)).toBe("Rupees One Crore Twenty Three Lakh Forty Five Thousand Six Hundred Seventy Eight and Ninety Paise Only");
    expect(rupeesInWords(0)).toBe("Rupees Zero Only");
  });
});

describe("GST", () => {
  it("splits into equal CGST and SGST within a state", () => {
    expect(calculate([line(100_000)], "gst", "27", "27").totals).toEqual({
      taxableMinor: 100_000, cgstMinor: 9000, sgstMinor: 9000, igstMinor: 0, taxMinor: 18_000, totalMinor: 118_000,
    });
  });
  it("charges IGST between states", () => {
    expect(calculate([line(100_000)], "gst", "27", "29").totals).toMatchObject({ cgstMinor: 0, sgstMinor: 0, igstMinor: 18_000 });
  });
  it("supports a different rate on each line", () => {
    const { totals, lines } = calculate([line(100_000, 1000, 5), line(100_000, 2000, 18)], "gst", "27", "29");
    expect(lines.map((l) => l.igstMinor)).toEqual([5000, 36_000]);
    expect(totals.totalMinor).toBe(341_000);
  });
  it("charges nothing on LUT exports or when unregistered", () => {
    for (const mode of ["export_lut", "none"] as const) expect(calculate([line(100_000)], mode, "27", "29").totals.taxMinor).toBe(0);
  });
  it("always adds up, for awkward amounts", () => {
    for (let paise = 1; paise < 3000; paise += 7) {
      for (const rate of [0.25, 3, 5, 18, 40]) {
        for (const pos of ["27", "29"]) {
          const { totals: t, lines } = calculate([line(paise, 1333, rate), line(paise * 3, 777, rate)], "gst", "27", pos);
          expect(t.cgstMinor).toBe(t.sgstMinor);
          expect(t.taxableMinor + t.taxMinor).toBe(t.totalMinor);
          expect(lines.reduce((s, l) => s + l.totalMinor, 0)).toBe(t.totalMinor);
        }
      }
    }
  });
  it("checks the GSTIN check character, not just its shape", () => {
    expect(isValidGstin("27AAPFU0939F1ZV")).toBe(true);
    expect(isValidGstin("27AAPFU0939F1ZW")).toBe(false);
    expect(isValidGstin("99AAPFU0939F1ZV")).toBe(false);
    expect(isValidGstin("22AAAAA0000A1Z5")).toBe(false); // a placeholder often copied from tutorials
  });
});

describe("dates", () => {
  it("uses the Indian calendar day, not UTC", () => {
    expect(todayIST(new Date("2026-12-28T20:00:00Z"))).toBe("2026-12-29");
  });
  it("starts the financial year in April", () => {
    expect(financialYear("2027-03-31")).toBe("26-27");
    expect(financialYear("2027-04-01")).toBe("27-28");
    expect(financialYear("2099-06-01")).toBe("99-00");
  });
  it("keeps month-end schedules on month end", () => {
    const feb = addMonths("2027-01-31", 1, 31);
    expect([feb, addMonths(feb, 1, 31), addMonths("2026-12-15", 1)]).toEqual(["2027-02-28", "2027-03-31", "2027-01-15"]);
  });
  it("rejects dates that don't exist", () => {
    expect(["2027-02-29", "banana", "2027-13-01", "2028-02-29"].map(isIsoDate)).toEqual([false, false, false, true]);
  });
});

describe("UPI and WhatsApp", () => {
  it("builds a UPI link apps can read", () => {
    const url = upiLink({ upiId: "asha@examplebank", name: "Asha & Co", amountMinor: 118_050, note: "INV/26-27/0001" });
    expect(url).toBe("upi://pay?pa=asha@examplebank&pn=Asha%20%26%20Co&am=1180.50&cu=INR&tn=INV%2F26-27%2F0001");
  });
  it("adds the country code to Indian mobiles only when it's missing", () => {
    expect(whatsappLink("98765 43210", "Hi")).toBe("https://wa.me/919876543210?text=Hi");
    expect(whatsappLink("+91-98765-43210", "Hi")).toContain("/919876543210?");
    expect(whatsappLink("098765 43210", "Hi")).toContain("/919876543210?");
    expect(whatsappLink("", "Hi")).toBe("https://wa.me/?text=Hi");
  });
  it("writes every message with the number, amount and link", () => {
    for (const kind of ["share", "reminder"] as const)
      for (const language of ["en", "hi"] as const) {
        const m = invoiceMessage({ kind, language, client: "Acme", supplier: "Asha", number: "INV/1", amount: "₹10", due: "1 Jan", url: "https://x.test/i/t" });
        for (const part of ["Acme", "Asha", "INV/1", "₹10", "1 Jan", "https://x.test/i/t"]) expect(m).toContain(part);
      }
  });
});
