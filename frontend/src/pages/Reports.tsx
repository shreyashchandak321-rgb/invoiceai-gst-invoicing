import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { useState } from "react";
import toast from "react-hot-toast";
import { todayIST } from "../../../shared/dates";
import { formatMoney } from "../../../shared/money";
import type { GstReportDto } from "../../../shared/types";
import { Button, Card, Input, Loading, PageHeader, Problem } from "../components/ui";
import { useApi } from "../lib/api";

export default function Reports() {
  const { json, download } = useApi();
  const [month, setMonth] = useState(todayIST().slice(0, 7));
  const valid = /^20\d{2}-(0[1-9]|1[0-2])$/.test(month);
  const q = useQuery({ queryKey: ["gst", month], queryFn: () => json<GstReportDto>("GET", `/reports/gst?month=${month}`), enabled: valid });
  const get = (path: string, name: string) => void download(`${path}?month=${month}`, name).catch((e: Error) => toast.error(e.message));
  return (
    <>
      <PageHeader title="GST reports"><Input label="Month" type="month" hideLabel value={month} onChange={(e) => setMonth(e.target.value)} /></PageHeader>
      {!valid ? <p>Choose a month.</p> : q.isPending ? <Loading /> : q.error ? <Problem error={q.error} retry={() => void q.refetch()} /> : (
        <div className="space-y-6">
          <Card title="Tax on sales, by rate">
            {q.data.rows.length === 0 ? <p className="text-muted">No GST invoices issued this month.</p> : (
              <div className="overflow-x-auto">
                <table className="w-full text-right whitespace-nowrap tabular-nums">
                  <thead className="border-b border-ink"><tr><th className="py-2 pr-4 text-left">Clients</th><th className="px-4">Rate</th><th className="px-4">Taxable value</th><th className="px-4">CGST</th><th className="px-4">SGST/UTGST</th><th className="py-2 pl-4">IGST</th></tr></thead>
                  <tbody>{q.data.rows.map((r) => <tr key={r.kind + r.gstRate} className="border-b border-rule"><td className="py-2 pr-4 text-left">{r.kind === "b2b" ? "With GSTIN (B2B)" : "Without GSTIN (B2C)"}</td><td className="px-4">{r.gstRate}%</td><td className="px-4">{formatMoney(r.taxableMinor)}</td><td className="px-4">{formatMoney(r.cgstMinor)}</td><td className="px-4">{formatMoney(r.sgstMinor)}</td><td className="py-2 pl-4">{formatMoney(r.igstMinor)}</td></tr>)}</tbody>
                  <tfoot className="font-bold"><tr><td className="py-2 pr-4 text-left">Total</td><td /><td className="px-4">{formatMoney(q.data.totals.taxableMinor)}</td><td className="px-4">{formatMoney(q.data.totals.cgstMinor)}</td><td className="px-4">{formatMoney(q.data.totals.sgstMinor)}</td><td className="py-2 pl-4">{formatMoney(q.data.totals.igstMinor)}</td></tr></tfoot>
                </table>
              </div>
            )}
            {q.data.exportCount > 0 && <p className="mt-4">Exports without tax: {q.data.exportCount} ({q.data.exportsByCurrency.map((e) => formatMoney(e.valueMinor, e.currency)).join(", ")}). Your return needs these in rupees at the applicable exchange rate, which this app doesn't work out.</p>}
            <p className="mt-4 text-sm text-muted">Use this to prepare GSTR-1 or to check your accountant's figures. It doesn't file anything, and it leaves out purchases, credit notes and reverse charge.</p>
          </Card>
          <Card title="For your accountant">
            <div className="flex flex-wrap gap-3">
              <Button variant="secondary" onClick={() => get("/reports/register.csv", `invoices-${month}.csv`)}><Download size={18} aria-hidden /> Sales register (CSV)</Button>
              <Button variant="secondary" onClick={() => get("/reports/tally.xml", `tally-${month}.xml`)}><Download size={18} aria-hidden /> Tally vouchers (XML)</Button>
            </div>
            <p className="mt-3 text-sm text-muted">Before importing into Tally, create ledgers named Sales, CGST, SGST and IGST, and one per client. Try it on a copy of your company first. INR invoices only.</p>
          </Card>
        </div>
      )}
    </>
  );
}
