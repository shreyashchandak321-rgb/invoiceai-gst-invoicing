import { displayDate } from "../../../shared/dates";
import { OUTSIDE_INDIA, STATES } from "../../../shared/gst";
import { formatDecimal, formatMoney, rupeesInWords } from "../../../shared/money";
import type { PublicInvoiceDto } from "../../../shared/types";
import { EXPORT_DECLARATION, LABELS, type Language } from "../lib/labels";
import { Row } from "./BillFields";

/** The printed document. The owner's view and the client's page both show exactly this. */
export default function InvoicePaper({ invoice: i, language = "en" }: { invoice: PublicInvoiceDto; language?: Language }) {
  const t = LABELS[language];
  const money = (n: number) => formatMoney(n, i.currency);
  const taxed = i.taxMode === "gst";
  const interState = i.supplier.stateCode !== i.placeOfSupply;
  return (
    <article lang={language} className="paper rounded-lg border border-rule bg-white p-6 sm:p-10">
      <header className="flex flex-wrap items-start justify-between gap-6 border-b-4 border-ledger pb-6">
        <div>
          {i.assets.logo && <img src={i.assets.logo} alt="" className="mb-3 max-h-16 max-w-48 object-contain" />}
          <p className="text-xl font-bold">{i.supplier.name}</p>
          <p className="max-w-xs whitespace-pre-line text-muted">{i.supplier.address}</p>
          <p className="text-muted">{STATES[i.supplier.stateCode]}</p>
          <p className="text-muted">{[i.supplier.phone, i.supplier.email].filter(Boolean).join(" · ")}</p>
          {i.supplier.gstin && <p className="font-medium">GSTIN {i.supplier.gstin}</p>}
        </div>
        <div className="sm:text-right">
          <h1 className="text-2xl font-bold">{taxed || i.taxMode === "export_lut" ? t.taxInvoice : t.invoice}</h1>
          <p className="text-lg font-medium">{i.number ?? t.draft}</p>
          <p className="text-muted">{t.date}: {displayDate(i.issueDate)}</p>
          <p className="text-muted">{t.due}: {displayDate(i.dueDate)}</p>
        </div>
      </header>

      <div className="flex flex-wrap justify-between gap-6 py-6">
        <div>
          <h2 className="text-sm text-muted">{t.billTo}</h2>
          <p className="font-bold">{i.client.name}</p>
          <p className="max-w-xs whitespace-pre-line">{i.client.address}</p>
          {i.client.gstin && <p>GSTIN {i.client.gstin}</p>}
          <p>{[i.client.phone, i.client.email].filter(Boolean).join(" · ")}</p>
        </div>
        <div className="sm:text-right">
          <h2 className="text-sm text-muted">{t.place}</h2>
          <p>{STATES[i.placeOfSupply]}{i.placeOfSupply !== OUTSIDE_INDIA && ` (${i.placeOfSupply})`}</p>
          {taxed && <p className="text-muted">{t.reverse}</p>}
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left tabular-nums">
          <thead className="border-y border-ink">
            <tr>
              <th className="py-2 pr-3">{t.item}</th><th className="px-3">{t.hsn}</th><th className="px-3 text-right">{t.qty}</th>
              <th className="px-3 text-right">{t.price}</th>{taxed && <th className="px-3 text-right">{t.gst}</th>}<th className="py-2 pl-3 text-right">{t.amount}</th>
            </tr>
          </thead>
          <tbody>
            {i.lines.map((l, n) => (
              <tr key={n} className="border-b border-rule align-top">
                <td className="min-w-40 py-2 pr-3">{l.description}</td><td className="px-3 py-2">{l.hsn || "—"}</td>
                <td className="px-3 py-2 text-right">{formatDecimal(l.qtyMilli, 3, true)}</td>
                <td className="px-3 py-2 text-right">{money(l.unitPriceMinor)}</td>
                {taxed && <td className="px-3 py-2 text-right">{l.gstRate}%</td>}
                <td className="py-2 pl-3 text-right">{money(l.taxableMinor)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="keep mt-6 flex flex-wrap justify-between gap-6">
        <div className="max-w-sm space-y-3">
          {i.currency === "INR" && <p><span className="block text-sm text-muted">{t.words}</span>{rupeesInWords(i.totalMinor)}</p>}
          {i.taxMode === "export_lut" && <p>{EXPORT_DECLARATION}</p>}
          {i.notes && <p className="whitespace-pre-line"><span className="block text-sm text-muted">{t.notes}</span>{i.notes}</p>}
        </div>
        <dl className="ml-auto w-full space-y-1 tabular-nums sm:w-72">
          <Row label={taxed ? t.taxable : t.subtotal} value={money(i.taxableMinor)} />
          {taxed && (interState ? <Row label="IGST" value={money(i.igstMinor)} /> : <><Row label="CGST" value={money(i.cgstMinor)} /><Row label="SGST/UTGST" value={money(i.sgstMinor)} /></>)}
          <Row label={t.total} value={money(i.totalMinor)} strong />
          {i.paidMinor > 0 && <><Row label={t.paid} value={money(i.paidMinor)} /><Row label={t.balance} value={money(i.balanceMinor)} strong /></>}
        </dl>
      </div>

      {(i.assets.signature || i.assets.stamp || i.supplier.signatoryName) && (
        <footer className="keep mt-8 flex items-end justify-end gap-6">
          {i.assets.stamp && <img src={i.assets.stamp} alt="Company stamp" className="max-h-24 max-w-32 object-contain" />}
          <div className="text-center">
            {i.assets.signature && <img src={i.assets.signature} alt="Signature" className="mx-auto max-h-16 max-w-40 object-contain" />}
            <p className="border-t border-ink px-4 pt-1">{i.supplier.signatoryName || i.supplier.name}</p>
            <p className="text-sm text-muted">{i.supplier.signatoryTitle || t.signatory}</p>
          </div>
        </footer>
      )}
    </article>
  );
}
