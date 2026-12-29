import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router-dom";
import { formatMoney } from "../../../shared/money";
import { CURRENCIES } from "../../../shared/schemas";
import type { DashboardDto } from "../../../shared/types";
import { buttonClass, Card, Loading, PageHeader, Problem, Select } from "../components/ui";
import { useApi } from "../lib/api";
import { InvoiceRow } from "./Invoices";

export default function Dashboard() {
  const { json } = useApi();
  const [currency, setCurrency] = useState("INR");
  const q = useQuery({ queryKey: ["dashboard", currency], queryFn: () => json<DashboardDto>("GET", `/dashboard?currency=${currency}`) });
  if (q.isPending) return <Loading />;
  if (q.error) return <Problem error={q.error} retry={() => void q.refetch()} />;
  const d = q.data;
  const money = (n: number) => formatMoney(n, currency);
  const month = d.months.at(-1)!;
  return (
    <>
      <PageHeader title="Overview">
        <Select label="Currency" hideLabel value={currency} onChange={(e) => setCurrency(e.target.value)}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</Select>
        <Link to="/invoices/new" className={`${buttonClass()} hidden lg:inline-flex`}>New invoice</Link>
      </PageHeader>
      <dl className="mb-6 grid gap-px overflow-hidden rounded-lg border border-rule bg-rule sm:grid-cols-3">
        <Figure label="To collect" value={money(d.outstandingMinor)} note={d.overdueCount ? `${money(d.overdueMinor)} of it is overdue` : "Nothing overdue"} alert={d.overdueCount > 0} />
        <Figure label="Collected this month" value={money(month.collectedMinor)} note="Not counting TDS" />
        <Figure label="Billed this month" value={money(month.billedMinor)} note={d.draftCount ? `${d.draftCount} draft${d.draftCount === 1 ? "" : "s"} not issued yet` : "No drafts waiting"} />
      </dl>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Last six months"><Bars months={d.months} money={money} /></Card>
        <Card title="Biggest clients">
          {d.topClients.length ? (
            <ol className="divide-y divide-rule">{d.topClients.map((c) => <li key={c.name} className="flex justify-between gap-4 py-2"><span className="truncate">{c.name}</span><span className="font-medium tabular-nums">{money(c.billedMinor)}</span></li>)}</ol>
          ) : <p className="text-muted">Shown once you've issued an invoice.</p>}
        </Card>
        {d.toChase.length > 0 && (
          <Card title="Remind these clients" className="lg:col-span-2">
            <p className="mb-3 text-muted">Longest overdue first. Open one and press Share to send a WhatsApp reminder.</p>
            <ul className="rounded-md border border-rule">{d.toChase.map((i) => <InvoiceRow key={i.id} invoice={i} showBalance />)}</ul>
          </Card>
        )}
      </div>
    </>
  );
}

function Figure({ label, value, note, alert }: { label: string; value: string; note: string; alert?: boolean }) {
  return (
    <div className="bg-white p-5">
      <dt className="text-muted">{label}</dt>
      <dd><span className="block text-3xl font-bold tabular-nums">{value}</span><span className={`text-sm ${alert ? "font-medium text-red-800" : "text-muted"}`}>{note}</span></dd>
    </div>
  );
}

const monthName = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString("en-IN", { month: "short", timeZone: "UTC" });

function Bars({ months, money }: { months: DashboardDto["months"]; money: (n: number) => string }) {
  const max = Math.max(1, ...months.flatMap((m) => [m.billedMinor, m.collectedMinor]));
  return (
    <figure>
      <figcaption className="mb-3 flex gap-4 text-sm"><span><i className="mr-1 inline-block size-3 bg-neutral-400" aria-hidden />Billed</span><span><i className="mr-1 inline-block size-3 bg-ledger" aria-hidden />Collected</span></figcaption>
      <div className="flex h-44 items-end gap-2 border-b border-ink" aria-hidden>
        {months.map((m) => (
          <div key={m.month} title={`${monthName(m.month)}: billed ${money(m.billedMinor)}, collected ${money(m.collectedMinor)}`} className="flex h-full flex-1 items-end justify-center gap-0.5">
            <div className="w-full max-w-6 bg-neutral-400" style={{ height: `${(m.billedMinor / max) * 100}%` }} />
            <div className="w-full max-w-6 bg-ledger" style={{ height: `${(m.collectedMinor / max) * 100}%` }} />
          </div>
        ))}
      </div>
      <div className="flex gap-2 text-center text-sm text-muted" aria-hidden>{months.map((m) => <span key={m.month} className="flex-1">{monthName(m.month)}</span>)}</div>
      <table className="sr-only">
        <caption>Billed and collected by month</caption>
        <thead><tr><th>Month</th><th>Billed</th><th>Collected</th></tr></thead>
        <tbody>{months.map((m) => <tr key={m.month}><td>{monthName(m.month)}</td><td>{money(m.billedMinor)}</td><td>{money(m.collectedMinor)}</td></tr>)}</tbody>
      </table>
    </figure>
  );
}
