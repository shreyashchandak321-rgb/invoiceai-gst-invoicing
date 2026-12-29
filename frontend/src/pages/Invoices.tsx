import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useDeferredValue } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { displayDate, isIsoDate } from "../../../shared/dates";
import { formatMoney } from "../../../shared/money";
import { INVOICE_STATUSES } from "../../../shared/schemas";
import type { InvoiceSummary } from "../../../shared/types";
import { Button, buttonClass, Input, Loading, PageHeader, Problem, Select, Status, statusLabel } from "../components/ui";
import { useApi } from "../lib/api";

export default function Invoices() {
  const { json } = useApi();
  // Filters live in the address, so Back, refresh and bookmarks keep them.
  const [params, setParams] = useSearchParams();
  const value = (k: string) => params.get(k) ?? "";
  const page = Number(value("page")) || 1;
  const set = (k: string, v: string) =>
    setParams((p) => { if (v) p.set(k, v); else p.delete(k); if (k !== "page") p.delete("page"); return p; }, { replace: true });

  const search = new URLSearchParams({ page: String(page), limit: "10" });
  if (value("q")) search.set("search", value("q"));
  if (value("status")) search.set("status", value("status"));
  for (const k of ["from", "to"]) if (isIsoDate(value(k))) search.set(k, value(k));
  const query = useDeferredValue(search.toString());
  const q = useQuery({
    queryKey: ["invoices", query],
    queryFn: () => json<{ items: InvoiceSummary[]; pages: number; total: number }>("GET", `/invoices?${query}`),
    placeholderData: keepPreviousData,
  });
  const filtered = ["q", "status", "from", "to"].some((k) => params.has(k));

  return (
    <>
      <PageHeader title="Invoices"><Link to="/invoices/new" className={buttonClass()}><Plus size={18} aria-hidden /> New invoice</Link></PageHeader>
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Input label="Search" type="search" className="col-span-2" placeholder="Client, email or number" value={value("q")} onChange={(e) => set("q", e.target.value)} />
        <Select label="Status" className="col-span-2 sm:col-span-1" value={value("status")} onChange={(e) => set("status", e.target.value)}>
          <option value="">All</option>
          {INVOICE_STATUSES.map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}
        </Select>
        <Input label="From" type="date" value={value("from")} onChange={(e) => set("from", e.target.value)} />
        <Input label="To" type="date" value={value("to")} onChange={(e) => set("to", e.target.value)} />
      </div>
      {q.error ? <Problem error={q.error} retry={() => void q.refetch()} /> : q.isPending ? <Loading /> : q.data.items.length === 0 ? (
        <div className="rounded-lg border border-dashed border-neutral-400 p-10 text-center">
          <p className="mb-3">{filtered ? "No invoices match these filters." : "No invoices yet."}</p>
          {filtered ? <Button variant="secondary" onClick={() => setParams({}, { replace: true })}>Clear filters</Button> : <Link to="/invoices/new" className={buttonClass()}>Make your first invoice</Link>}
        </div>
      ) : (
        <>
          <ul className="overflow-hidden rounded-lg border border-rule bg-white">
            {q.data.items.map((i) => <InvoiceRow key={i.id} invoice={i} />)}
          </ul>
          <nav aria-label="Pages" className="mt-4 flex items-center justify-between">
            <Button variant="secondary" disabled={page <= 1} onClick={() => set("page", String(page - 1))}>Previous</Button>
            <span className="text-muted">Page {page} of {q.data.pages} ({q.data.total} invoices)</span>
            <Button variant="secondary" disabled={page >= q.data.pages} onClick={() => set("page", String(page + 1))}>Next</Button>
          </nav>
        </>
      )}
    </>
  );
}

export function InvoiceRow({ invoice: i, showBalance }: { invoice: InvoiceSummary; showBalance?: boolean }) {
  return (
    <li className="border-b border-rule last:border-0">
      <Link to={`/invoices/${i.id}`} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-page sm:grid-cols-[1fr_9rem_7rem_9rem]">
        <span className="min-w-0"><span className="block truncate font-medium">{i.clientName}</span><span className="text-sm text-muted">{i.number ?? "Draft"}</span></span>
        <span className="text-right font-medium tabular-nums sm:order-last">{formatMoney(showBalance ? i.balanceMinor : i.totalMinor, i.currency)}</span>
        <span className="text-sm text-muted">Due {displayDate(i.dueDate)}</span>
        <span className="text-right sm:text-left"><Status status={i.status} /></span>
      </Link>
    </li>
  );
}
