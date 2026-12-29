import { Plus, Trash2 } from "lucide-react";
import { GST_RATES, isValidGstin, OUTSIDE_INDIA, STATES, type TaxMode } from "../../../shared/gst";
import { formatMoney } from "../../../shared/money";
import { CURRENCIES } from "../../../shared/schemas";
import type { Party, ProfileDto } from "../../../shared/types";
import { emptyLine, previewTotals, type BillForm, type Errors, type FormLine } from "../lib/form";
import { Button, Card, Input, Select, Textarea } from "./ui";

export const stateOptions = (withAbroad: boolean) =>
  Object.entries(STATES).filter(([c]) => withAbroad || c !== OUTSIDE_INDIA).sort((a, b) => a[1].localeCompare(b[1])).map(([code, name]) => <option key={code} value={code}>{name}</option>);

interface Props { form: BillForm; onChange: (f: BillForm) => void; profile: ProfileDto; errors: Errors }

/** Client, items and totals: shared by one-off invoices and recurring schedules. */
export default function BillFields({ form, onChange, profile, errors }: Props) {
  const set = (patch: Partial<BillForm>) => onChange({ ...form, ...patch });
  const setLine = (key: string, patch: Partial<FormLine>) => set({ lines: form.lines.map((l) => (l.key === key ? { ...l, ...patch } : l)) });
  const setClient = (patch: Partial<Party>) => {
    const client = { ...form.client, ...patch };
    // A GSTIN tells us the client's state, which decides CGST + SGST or IGST.
    const fromGstin = patch.gstin && isValidGstin(patch.gstin) && form.taxMode === "gst" ? patch.gstin.slice(0, 2) : null;
    set({ client, ...(fromGstin ? { placeOfSupply: fromGstin } : {}) });
  };
  const setTaxMode = (taxMode: TaxMode) =>
    set(taxMode === "export_lut" ? { taxMode, placeOfSupply: OUTSIDE_INDIA } : { taxMode, currency: "INR", placeOfSupply: profile.stateCode });
  const { totals, lines } = previewTotals(form, profile.stateCode);
  const taxed = form.taxMode === "gst";
  const money = (n: number) => formatMoney(n, form.currency);

  return (
    <>
      <Card title="Client">
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Name" value={form.client.name} onChange={(e) => setClient({ name: e.target.value })} error={errors["client.name"]} autoComplete="off" />
          <Input label="GSTIN (if registered)" value={form.client.gstin} onChange={(e) => setClient({ gstin: e.target.value.toUpperCase().trim() })} error={errors["client.gstin"]} maxLength={15} autoComplete="off" />
          <Input label="WhatsApp number" type="tel" value={form.client.phone} onChange={(e) => setClient({ phone: e.target.value })} error={errors["client.phone"]} autoComplete="off" />
          <Input label="Email" type="email" value={form.client.email} onChange={(e) => setClient({ email: e.target.value })} error={errors["client.email"]} autoComplete="off" />
          <Textarea label="Address" rows={2} className="sm:col-span-2" value={form.client.address} onChange={(e) => setClient({ address: e.target.value })} error={errors["client.address"]} />
        </div>
      </Card>

      <Card title="Tax">
        <div className="grid gap-4 sm:grid-cols-3">
          {profile.gstin ? (
            <Select label="Type of sale" value={form.taxMode} onChange={(e) => setTaxMode(e.target.value as TaxMode)}>
              <option value="gst">Within India (GST)</option>
              <option value="export_lut">Export under LUT (no tax)</option>
            </Select>
          ) : (
            <div className="text-sm text-muted sm:col-span-1"><p className="font-medium text-ink">No GST charged</p>Add your GSTIN in Business to charge it.</div>
          )}
          <Select label="Place of supply" value={form.placeOfSupply} disabled={form.taxMode === "export_lut"} onChange={(e) => set({ placeOfSupply: e.target.value })} error={errors.placeOfSupply}
            hint={taxed ? (form.placeOfSupply === profile.stateCode ? "Same state: CGST + SGST" : "Another state: IGST") : undefined}>
            {stateOptions(form.taxMode !== "gst")}
          </Select>
          <Select label="Currency" value={form.currency} disabled={taxed} onChange={(e) => set({ currency: e.target.value as BillForm["currency"] })} hint={taxed ? "GST invoices are in INR" : undefined}>
            {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
          </Select>
        </div>
      </Card>

      <Card title="Items">
        <ul className="space-y-5">
          {form.lines.map((l, i) => (
            <li key={l.key} className="grid grid-cols-2 gap-3 border-b border-rule pb-5 sm:grid-cols-12">
              <Input label="Description" className="col-span-2 sm:col-span-7" value={l.description} onChange={(e) => setLine(l.key, { description: e.target.value })} error={errors[`lines.${i}.description`]} />
              <Input label="HSN/SAC" className="sm:col-span-2" inputMode="numeric" value={l.hsn} onChange={(e) => setLine(l.key, { hsn: e.target.value.trim() })} error={errors[`lines.${i}.hsn`]} />
              <Input label="Qty" className="sm:col-span-3" inputMode="decimal" value={l.qty} onChange={(e) => setLine(l.key, { qty: e.target.value })} error={errors[`lines.${i}.qtyMilli`]} />
              <Input label="Price each" className="sm:col-span-4" inputMode="decimal" placeholder="0.00" value={l.price} onChange={(e) => setLine(l.key, { price: e.target.value })} error={errors[`lines.${i}.unitPriceMinor`]} />
              {taxed && (
                <Select label="GST" className="sm:col-span-3" value={l.gstRate} onChange={(e) => setLine(l.key, { gstRate: Number(e.target.value) })}>
                  {GST_RATES.map((r) => <option key={r} value={r}>{r}%</option>)}
                </Select>
              )}
              <div className={`flex items-end justify-between gap-2 ${taxed ? "sm:col-span-5" : "col-span-2 sm:col-span-8"}`}>
                <p className="pb-2"><span className="block text-sm text-muted">Amount</span><span className="font-medium tabular-nums">{money(lines[i]!.taxableMinor)}</span></p>
                <button type="button" aria-label={`Remove item ${i + 1}`} disabled={form.lines.length === 1} onClick={() => set({ lines: form.lines.filter((x) => x.key !== l.key) })} className="rounded p-3 text-muted hover:text-red-800 disabled:opacity-30"><Trash2 size={18} /></button>
              </div>
            </li>
          ))}
        </ul>
        {errors.lines && <p className="mt-2 text-sm text-red-800">{errors.lines}</p>}
        <div className="mt-4 flex flex-wrap items-start justify-between gap-6">
          <Button variant="secondary" onClick={() => set({ lines: [...form.lines, emptyLine(taxed ? profile.defaultGstRate : 0)] })}><Plus size={18} aria-hidden /> Add item</Button>
          <dl className="w-full space-y-1 tabular-nums sm:w-72" aria-live="polite">
            <Row label="Taxable value" value={money(totals.taxableMinor)} />
            {taxed && (totals.igstMinor || form.placeOfSupply !== profile.stateCode
              ? <Row label="IGST" value={money(totals.igstMinor)} />
              : <><Row label="CGST" value={money(totals.cgstMinor)} /><Row label="SGST" value={money(totals.sgstMinor)} /></>)}
            <Row label="Total" value={money(totals.totalMinor)} strong />
          </dl>
        </div>
      </Card>

      <Card title="Notes">
        <Textarea label="Shown at the bottom of the invoice" value={form.notes} onChange={(e) => set({ notes: e.target.value })} error={errors.notes} />
      </Card>
    </>
  );
}

export function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`flex justify-between gap-4 ${strong ? "border-t border-ink pt-2 text-lg font-bold" : ""}`}>
      <dt>{label}</dt><dd>{value}</dd>
    </div>
  );
}
