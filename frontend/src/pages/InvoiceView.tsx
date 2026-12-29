import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, IndianRupee, MessageCircle, Pencil, Printer } from "lucide-react";
import { useState, type ReactNode } from "react";
import toast from "react-hot-toast";
import { Link, useNavigate, useParams } from "react-router-dom";
import { displayDate, todayIST } from "../../../shared/dates";
import { formatDecimal, formatMoney, parseDecimal } from "../../../shared/money";
import { PAYMENT_METHODS, type PaymentInput } from "../../../shared/schemas";
import type { InvoiceDto } from "../../../shared/types";
import { invoiceMessage, whatsappLink, type MessageKind, type MessageLanguage } from "../../../shared/upi";
import InvoicePaper from "../components/InvoicePaper";
import PdfButton from "../components/PdfButton";
import { Button, buttonClass, Card, Dialog, Input, Loading, Problem, Select, Status } from "../components/ui";
import UpiPay from "../components/UpiPay";
import { useApi } from "../lib/api";
import { LABELS } from "../lib/labels";

const METHOD_LABEL: Record<(typeof PAYMENT_METHODS)[number], string> = {
  upi: "UPI", bank_transfer: "Bank transfer", card: "Card", cash: "Cash", cheque: "Cheque", tds: "TDS deducted by client", other: "Other",
};
type Ask = { title: string; body: string; confirm: string; run: () => void };

export default function InvoiceView() {
  const { id = "" } = useParams();
  const { json } = useApi();
  const client = useQueryClient();
  const navigate = useNavigate();
  const [paying, setPaying] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [ask, setAsk] = useState<Ask | null>(null);
  const q = useQuery({ queryKey: ["invoice", id], queryFn: () => json<InvoiceDto>("GET", `/invoices/${id}`) });

  const refreshLists = () => {
    for (const key of ["invoices", "dashboard", "gst"]) void client.invalidateQueries({ queryKey: [key] });
  };
  const act = useMutation({
    mutationFn: ({ method, path, body }: { method: string; path: string; body?: unknown; done?: string }) => json<InvoiceDto>(method, `/invoices/${id}${path}`, body),
    onSuccess: (dto, { done }) => { client.setQueryData(["invoice", id], dto); refreshLists(); if (done) toast.success(done); },
    onError: (e) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: () => json<void>("DELETE", `/invoices/${id}`),
    onSuccess: () => { refreshLists(); navigate("/invoices", { replace: true }); toast.success("Draft deleted"); },
    onError: (e) => toast.error(e.message),
  });

  if (q.isPending) return <Loading />;
  if (q.error) return <Problem error={q.error} retry={() => void q.refetch()} />;
  const i = q.data;
  const draft = i.status === "draft";
  const open = ["unpaid", "partially_paid", "overdue"].includes(i.status);
  const share = async () => {
    if (!i.shareToken) await act.mutateAsync({ method: "POST", path: "/share" }).catch(() => undefined);
    setSharing(true);
  };

  return (
    <>
      <div className="no-print mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3"><h1 className="text-3xl font-bold">{i.number ?? "Draft invoice"}</h1><Status status={i.status} /></div>
        <div className="flex flex-wrap gap-2">
          {draft ? (
            <>
              <Link to="edit" className={buttonClass("secondary")}><Pencil size={18} aria-hidden /> Edit</Link>
              <Button busy={act.isPending} onClick={() => setAsk({ title: "Issue this invoice?", body: "It gets its permanent number and can't be edited after this. Check the details first.", confirm: "Issue invoice", run: () => act.mutate({ method: "POST", path: "/issue", done: "Invoice issued" }) })}>Issue invoice</Button>
            </>
          ) : (
            <>
              {open && <Button onClick={() => setPaying(true)}><IndianRupee size={18} aria-hidden /> Record payment</Button>}
              {i.status !== "cancelled" && <Button variant="secondary" busy={act.isPending} onClick={() => void share()}><MessageCircle size={18} aria-hidden /> Share</Button>}
            </>
          )}
        </div>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[1fr_17rem] print:block">
        <div className="min-w-0"><InvoicePaper invoice={i} /></div>
        <aside className="no-print space-y-4">
          <div className="grid gap-2">
            <PdfButton invoice={i} />
            <Button variant="secondary" onClick={() => window.print()}><Printer size={18} aria-hidden /> Print</Button>
            <Button variant="secondary" onClick={() => navigate("/invoices/new", { state: { copyOf: i } })}><Copy size={18} aria-hidden /> Make a copy</Button>
          </div>
          <UpiPay invoice={i} t={LABELS.en} />
          {i.payments.length > 0 && (
            <Card title="Payments">
              <ul className="space-y-3">
                {i.payments.map((p) => (
                  <li key={p.id}>
                    <p className="font-medium tabular-nums">{formatMoney(p.amountMinor, i.currency)}</p>
                    <p className="text-sm text-muted">{METHOD_LABEL[p.method]}, {displayDate(p.paidOn)}{p.reference && ` (${p.reference})`}</p>
                    <button type="button" className="text-sm underline" onClick={() => setAsk({ title: "Remove this payment?", body: `${formatMoney(p.amountMinor, i.currency)} goes back to the balance due.`, confirm: "Remove payment", run: () => act.mutate({ method: "DELETE", path: `/payments/${p.id}`, done: "Payment removed" }) })}>Remove</button>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          <details className="rounded-lg border border-rule bg-white p-4">
            <summary className="font-medium">History</summary>
            <ol className="mt-2 space-y-2 text-sm">
              {i.history.map((h, n) => <li key={n}><span className="font-medium first-letter:uppercase">{h.action}</span>{h.detail && `: ${h.detail}`}<br /><time className="text-muted" dateTime={h.at}>{new Date(h.at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</time></li>)}
            </ol>
          </details>
          {!draft && i.taxMode !== "none" && (
            <details className="rounded-lg border border-rule bg-white p-4 text-sm">
              <summary className="text-base font-medium">e-Invoice and e-way bill</summary>
              <p className="mt-2">Not connected. This app doesn't send anything to the GST portals and doesn't create an IRN. If your turnover makes e-invoicing compulsory, register this invoice on the government portal.</p>
            </details>
          )}
          {draft && <Button variant="danger" className="w-full" onClick={() => setAsk({ title: "Delete this draft?", body: "This can't be undone.", confirm: "Delete draft", run: () => remove.mutate() })}>Delete draft</Button>}
          {open && i.paidMinor === 0 && <Button variant="danger" className="w-full" onClick={() => setAsk({ title: "Cancel this invoice?", body: "The number stays used, as GST numbering needs, and the client link shows it as cancelled. If you've already reported it in a GST return, talk to your accountant about a credit note.", confirm: "Cancel invoice", run: () => act.mutate({ method: "POST", path: "/cancel", done: "Invoice cancelled" }) })}>Cancel invoice</Button>}
        </aside>
      </div>

      <Dialog open={paying} title="Record a payment" onClose={() => setPaying(false)}>
        <PaymentForm invoice={i} busy={act.isPending} onSubmit={(body) => act.mutate({ method: "POST", path: "/payments", body, done: "Payment recorded" }, { onSuccess: () => setPaying(false) })} />
      </Dialog>
      <Dialog open={sharing && Boolean(i.shareToken)} title="Share with your client" onClose={() => setSharing(false)}>
        <ShareForm invoice={i} onStop={() => { setSharing(false); act.mutate({ method: "DELETE", path: "/share", done: "The client link is off" }); }} />
      </Dialog>
      <Dialog open={Boolean(ask)} title={ask?.title ?? ""} onClose={() => setAsk(null)}>
        <p className="mb-5">{ask?.body}</p>
        <Buttons><Button variant="secondary" onClick={() => setAsk(null)}>Go back</Button><Button onClick={() => { ask?.run(); setAsk(null); }}>{ask?.confirm}</Button></Buttons>
      </Dialog>
    </>
  );
}

const Buttons = ({ children }: { children: ReactNode }) => <div className="flex flex-wrap justify-end gap-2">{children}</div>;

function PaymentForm({ invoice, busy, onSubmit }: { invoice: InvoiceDto; busy: boolean; onSubmit: (p: PaymentInput) => void }) {
  // One id for as long as this form is open: pressing twice, or retrying after a dropped connection, records it once.
  const [requestId] = useState(() => crypto.randomUUID());
  const [amount, setAmount] = useState(formatDecimal(invoice.balanceMinor, 2));
  const [paidOn, setPaidOn] = useState(todayIST());
  const [method, setMethod] = useState<PaymentInput["method"]>("upi");
  const [reference, setReference] = useState("");
  const [error, setError] = useState("");
  return (
    <form noValidate className="space-y-4" onSubmit={(e) => {
      e.preventDefault();
      const amountMinor = parseDecimal(amount, 2);
      if (!amountMinor) return setError("Enter an amount, such as 1500.00");
      if (amountMinor > invoice.balanceMinor) return setError(`Only ${formatMoney(invoice.balanceMinor, invoice.currency)} is due`);
      setError("");
      onSubmit({ requestId, amountMinor, paidOn, method, reference });
    }}>
      <Input label={`Amount (${invoice.currency})`} inputMode="decimal" value={amount} error={error} onChange={(e) => setAmount(e.target.value)} />
      <Select label="How" value={method} onChange={(e) => setMethod(e.target.value as PaymentInput["method"])} hint={method === "tds" ? "Tax your client held back and paid to the government for you. Record the money you received as a separate payment." : undefined}>
        {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{METHOD_LABEL[m]}</option>)}
      </Select>
      <Input label="Date" type="date" max={todayIST()} value={paidOn} onChange={(e) => setPaidOn(e.target.value)} />
      <Input label="Reference (optional)" placeholder="UTR or cheque number" maxLength={100} value={reference} onChange={(e) => setReference(e.target.value)} />
      <Buttons><Button type="submit" busy={busy}>Record payment</Button></Buttons>
    </form>
  );
}

function ShareForm({ invoice: i, onStop }: { invoice: InvoiceDto; onStop: () => void }) {
  const url = `${window.location.origin}/i/${i.shareToken}`;
  const [kind, setKind] = useState<MessageKind>(i.status === "overdue" ? "reminder" : "share");
  const [language, setLanguage] = useState<MessageLanguage>("en");
  const message = invoiceMessage({
    kind, language, client: i.client.name, supplier: i.supplier.name, number: i.number ?? "", url, due: displayDate(i.dueDate),
    amount: formatMoney(kind === "share" ? i.totalMinor : i.balanceMinor, i.currency),
  });
  const copy = async (text: string) => {
    try { await navigator.clipboard.writeText(text); toast.success("Copied"); } catch { toast.error("Couldn't copy. Select the text and copy it"); }
  };
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <Select label="Message" value={kind} onChange={(e) => setKind(e.target.value as MessageKind)}>
          <option value="share">Send invoice</option>
          {i.balanceMinor > 0 && <option value="reminder">Payment reminder</option>}
        </Select>
        <Select label="Language" value={language} onChange={(e) => setLanguage(e.target.value as MessageLanguage)}><option value="en">English</option><option value="hi">हिन्दी</option></Select>
      </div>
      <p lang={language} className="rounded-md bg-page p-3 break-words whitespace-pre-line">{message}</p>
      <a href={whatsappLink(i.client.phone, message)} target="_blank" rel="noreferrer" className={`${buttonClass()} w-full`}><MessageCircle size={18} aria-hidden /> Open in WhatsApp</a>
      <p className="text-sm text-muted">WhatsApp opens with this message ready. You press send.</p>
      <Buttons>
        <Button variant="quiet" onClick={onStop}>Turn off link</Button>
        <Button variant="secondary" onClick={() => void copy(url)}><Copy size={18} aria-hidden /> Copy link</Button>
      </Buttons>
    </div>
  );
}
