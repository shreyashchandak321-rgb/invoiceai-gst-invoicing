import { addMonths, todayIST } from "../../shared/dates.js";
import { formatDecimal } from "../../shared/money.js";
import type { DashboardDto, GstReportDto } from "../../shared/types.js";
import { Invoice, type InvoiceFields } from "../models/index.js";
import { statusFilter, statusOf, SUMMARY_FIELDS, toSummary } from "./invoices.js";

export async function dashboard(owner: string, currency: string): Promise<DashboardDto> {
  const today = todayIST();
  const firstMonth = addMonths(`${today.slice(0, 7)}-01`, -5);
  const issued = { owner, currency, state: "issued" };
  const overdue = { owner, currency, ...statusFilter("overdue", today) };

  const [open, late, draftCount, billed, collected, topClients, toChase] = await Promise.all([
    Invoice.aggregate([{ $match: { ...issued, balanceMinor: { $gt: 0 } } }, { $group: { _id: null, sum: { $sum: "$balanceMinor" } } }]),
    Invoice.aggregate([{ $match: overdue }, { $group: { _id: null, sum: { $sum: "$balanceMinor" }, n: { $sum: 1 } } }]),
    Invoice.countDocuments({ owner, state: "draft" }),
    Invoice.aggregate([{ $match: { ...issued, issueDate: { $gte: firstMonth } } }, { $group: { _id: "$issueDate", sum: { $sum: "$totalMinor" } } }]),
    Invoice.aggregate([
      { $match: { ...issued, paidMinor: { $gt: 0 } } },
      { $unwind: "$payments" },
      // TDS settles the invoice but never reaches the bank, so it isn't money collected.
      { $match: { "payments.paidOn": { $gte: firstMonth }, "payments.method": { $ne: "tds" } } },
      { $group: { _id: "$payments.paidOn", sum: { $sum: "$payments.amountMinor" } } },
    ]),
    Invoice.aggregate([
      { $match: { ...issued, issueDate: { $gte: firstMonth } } },
      { $group: { _id: "$client.name", billedMinor: { $sum: "$totalMinor" } } },
      { $sort: { billedMinor: -1 } },
      { $limit: 5 },
    ]),
    Invoice.find(overdue).select(SUMMARY_FIELDS).sort({ dueDate: 1 }).limit(5).lean(),
  ]);

  const byMonth = (rows: { _id: string; sum: number }[], month: string) =>
    rows.filter((r) => r._id.startsWith(month)).reduce((s, r) => s + r.sum, 0);
  return {
    currency,
    outstandingMinor: open[0]?.sum ?? 0,
    overdueMinor: late[0]?.sum ?? 0,
    overdueCount: late[0]?.n ?? 0,
    draftCount,
    months: Array.from({ length: 6 }, (_, i) => {
      const month = addMonths(firstMonth, i).slice(0, 7);
      return { month, billedMinor: byMonth(billed, month), collectedMinor: byMonth(collected, month) };
    }),
    toChase: (toChase as Parameters<typeof toSummary>[0][]).map(toSummary),
    topClients: topClients.map((c: { _id: string; billedMinor: number }) => ({ name: c._id, billedMinor: c.billedMinor })),
  };
}

function invoicesInMonth(owner: string, month: string) {
  return Invoice.find({ owner, state: { $ne: "draft" }, issueDate: { $gte: `${month}-01`, $lte: `${month}-31` } })
    .sort({ fy: 1, seq: 1 })
    .lean<InvoiceFields[]>();
}

const emptyTotals = () => ({ taxableMinor: 0, cgstMinor: 0, sgstMinor: 0, igstMinor: 0, taxMinor: 0 });

/** Rate-wise output tax for one month: a working sheet for GSTR-1, not a filing. */
export async function gstReport(owner: string, month: string): Promise<GstReportDto> {
  const live = (await invoicesInMonth(owner, month)).filter((i) => i.state === "issued");
  const rows = new Map<string, GstReportDto["rows"][number]>();
  const totals = emptyTotals();
  const exports = new Map<string, number>();
  let exportCount = 0;
  for (const i of live) {
    if (i.taxMode === "export_lut") {
      exportCount++;
      exports.set(i.currency, (exports.get(i.currency) ?? 0) + i.totalMinor);
    }
    if (i.taxMode !== "gst") continue;
    const kind = i.client.gstin ? "b2b" : "b2c";
    for (const l of i.lines) {
      const key = `${kind}:${l.gstRate}`;
      const row = rows.get(key) ?? { ...emptyTotals(), gstRate: l.gstRate, kind };
      for (const t of [row, totals]) {
        t.taxableMinor += l.taxableMinor;
        t.cgstMinor += l.cgstMinor;
        t.sgstMinor += l.sgstMinor;
        t.igstMinor += l.igstMinor;
        t.taxMinor += l.cgstMinor + l.sgstMinor + l.igstMinor;
      }
      rows.set(key, row);
    }
  }
  return {
    month,
    rows: [...rows.values()].sort((a, b) => a.kind.localeCompare(b.kind) || a.gstRate - b.gstRate),
    totals,
    invoiceCount: live.length,
    exportCount,
    exportsByCurrency: [...exports].map(([currency, valueMinor]) => ({ currency, valueMinor })),
  };
}

/** Quotes a CSV cell, and stops spreadsheets running a client name such as "=HYPERLINK(...)" as a formula. */
export function csvCell(value: string | number): string {
  const s = String(value);
  const safe = typeof value === "string" && /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export async function registerCsv(owner: string, month: string): Promise<string> {
  const rows = await invoicesInMonth(owner, month);
  const money = (n: number) => formatDecimal(n, 2);
  const head = ["Invoice number", "Date", "Due date", "Status", "Client", "Client GSTIN", "Place of supply", "Tax type", "Currency", "Taxable value", "CGST", "SGST/UTGST", "IGST", "Total", "Paid (incl. TDS)", "Balance"];
  const body = rows.map((i) => {
    const off = i.state === "cancelled";
    const m = (n: number) => money(off ? 0 : n);
    return [i.number, i.issueDate, i.dueDate, statusOf(i), i.client.name, i.client.gstin, i.placeOfSupply, i.taxMode, i.currency, m(i.taxableMinor), m(i.cgstMinor), m(i.sgstMinor), m(i.igstMinor), m(i.totalMinor), m(i.paidMinor), m(i.balanceMinor)];
  });
  // The BOM makes Excel read names in Hindi and other scripts correctly.
  return "\uFEFF" + [head, ...body].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

const xml = (s: string) =>
  // eslint-disable-next-line no-control-regex
  s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Sales vouchers in Tally's documented import envelope. INR only. Ledgers must already exist in Tally. */
export async function tallyXml(owner: string, month: string): Promise<string> {
  const rows = (await invoicesInMonth(owner, month)).filter((i) => i.state === "issued" && i.currency === "INR");
  const entry = (ledger: string, minor: number, debit: boolean) =>
    minor === 0 ? "" : `<ALLLEDGERENTRIES.LIST><LEDGERNAME>${xml(ledger)}</LEDGERNAME><ISDEEMEDPOSITIVE>${debit ? "Yes" : "No"}</ISDEEMEDPOSITIVE><AMOUNT>${debit ? "-" : ""}${formatDecimal(minor, 2)}</AMOUNT></ALLLEDGERENTRIES.LIST>`;
  const vouchers = rows.map(
    (i) =>
      `<TALLYMESSAGE xmlns:UDF="TallyUDF"><VOUCHER VCHTYPE="Sales" ACTION="Create"><DATE>${i.issueDate.replace(/-/g, "")}</DATE><VOUCHERTYPENAME>Sales</VOUCHERTYPENAME><VOUCHERNUMBER>${xml(i.number)}</VOUCHERNUMBER><PARTYLEDGERNAME>${xml(i.client.name)}</PARTYLEDGERNAME>` +
      entry(i.client.name, i.totalMinor, true) + entry("Sales", i.taxableMinor, false) + entry("CGST", i.cgstMinor, false) + entry("SGST", i.sgstMinor, false) + entry("IGST", i.igstMinor, false) +
      `</VOUCHER></TALLYMESSAGE>`,
  );
  return `<?xml version="1.0" encoding="UTF-8"?>\n<ENVELOPE><HEADER><TALLYREQUEST>Import Data</TALLYREQUEST></HEADER><BODY><IMPORTDATA><REQUESTDESC><REPORTNAME>Vouchers</REPORTNAME></REQUESTDESC><REQUESTDATA>\n${vouchers.join("\n")}\n</REQUESTDATA></IMPORTDATA></BODY></ENVELOPE>\n`;
}
