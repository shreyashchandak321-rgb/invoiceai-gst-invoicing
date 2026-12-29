import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Sparkles } from "lucide-react";
import { useState } from "react";
import toast from "react-hot-toast";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { addDays, isIsoDate, todayIST } from "../../../shared/dates";
import { invoiceSchema, type InvoiceInput } from "../../../shared/schemas";
import type { AiResult, InvoiceDto, ProfileDto } from "../../../shared/types";
import BillFields from "../components/BillFields";
import { Button, buttonClass, Card, Input, Loading, PageHeader, Problem, Textarea } from "../components/ui";
import { ApiError, useApi } from "../lib/api";
import { blankForm, formFromAi, formFromInvoice, toPayload, validate, type BillForm, type Errors } from "../lib/form";

export default function InvoiceEditor() {
  const { id } = useParams();
  const copyOf = (useLocation().state as { copyOf?: InvoiceDto } | null)?.copyOf;
  const { json } = useApi();
  const profile = useQuery({ queryKey: ["profile"], queryFn: () => json<ProfileDto | null>("GET", "/profile") });
  const invoice = useQuery({ queryKey: ["invoice", id], queryFn: () => json<InvoiceDto>("GET", `/invoices/${id}`), enabled: Boolean(id) });
  if (profile.isPending || (id && invoice.isPending)) return <Loading />;
  const error = profile.error ?? invoice.error;
  if (error) return <Problem error={error} />;
  if (!profile.data) {
    return (
      <Card title="First, tell us about your business">
        <p className="mb-4">Your name, state and GSTIN go on every invoice and decide the tax. It takes a minute.</p>
        <Link to="/profile" className={buttonClass()}>Fill in business profile</Link>
      </Card>
    );
  }
  if (invoice.data && invoice.data.status !== "draft") {
    return <Card title="This invoice is issued"><p>Issued invoices can't be edited. <Link className="underline" to={`/invoices/${id}`}>Open it</Link> to make a corrected copy.</p></Card>;
  }
  return <Editor key={id ?? copyOf?.id ?? "new"} profile={profile.data} existing={invoice.data} copyOf={copyOf} />;
}

function Editor({ profile, existing, copyOf }: { profile: ProfileDto; existing?: InvoiceDto; copyOf?: InvoiceDto }) {
  const { json } = useApi();
  const client = useQueryClient();
  const navigate = useNavigate();
  const source = existing ?? copyOf;
  const [form, setForm] = useState<BillForm>(() => (source ? formFromInvoice(source) : blankForm(profile)));
  const [issueDate, setIssueDate] = useState(existing?.issueDate ?? todayIST());
  const [dueDate, setDueDate] = useState(existing?.dueDate ?? addDays(todayIST(), 15));
  const [errors, setErrors] = useState<Errors>({});
  const [note, setNote] = useState("");
  const [warnings, setWarnings] = useState<string[] | null>(null);

  const save = useMutation({
    mutationFn: (input: InvoiceInput) => json<InvoiceDto>(existing ? "PUT" : "POST", existing ? `/invoices/${existing.id}` : "/invoices", input),
    onSuccess: (saved) => {
      client.setQueryData(["invoice", saved.id], saved);
      void client.invalidateQueries({ queryKey: ["invoices"] });
      void client.invalidateQueries({ queryKey: ["dashboard"] });
      toast.success("Draft saved");
      navigate(`/invoices/${saved.id}`, { replace: true });
    },
    onError: (e) => { if (e instanceof ApiError) setErrors(e.fields); toast.error(e.message); },
  });
  const ai = useMutation({
    mutationFn: () => json<AiResult>("POST", "/ai/draft", { prompt: note }),
    onSuccess: ({ draft, warnings: w }) => {
      setForm(formFromAi(draft, profile));
      setIssueDate(draft.issueDate);
      setDueDate(draft.dueDate);
      setErrors({});
      setWarnings(w);
    },
    onError: (e) => toast.error(e.message),
  });

  return (
    <form noValidate onSubmit={(e) => {
      e.preventDefault();
      const r = validate(invoiceSchema, { ...toPayload(form), issueDate, dueDate });
      setErrors(r.errors ?? {});
      if (r.data) save.mutate(r.data); else toast.error("Check the highlighted fields");
    }}>
      <PageHeader title={existing ? "Edit draft" : "New invoice"}><Button type="submit" busy={save.isPending}>Save draft</Button></PageHeader>
      <div className="space-y-6">
        {!existing && (
          <Card title="Write it in a line" action={<Sparkles size={20} className="text-ledger" aria-hidden />}>
            <Textarea label="Describe the job in English, Hindi or Hinglish, and AI fills in the form" value={note} maxLength={2000} rows={2} onChange={(e) => setNote(e.target.value)}
              placeholder="Acme Pvt Ltd ko website design ka 45k, hosting 6000, 15 din mein payment" hint="Your note is sent to Google Gemini. Nothing is saved until you check it and press Save draft." />
            <Button variant="secondary" className="mt-3" busy={ai.isPending} disabled={note.trim().length < 5} onClick={() => ai.mutate()}>{ai.isPending ? "Reading your note…" : "Fill in the form"}</Button>
            {warnings && (
              <div role="status" className={`mt-4 rounded-md border p-3 ${warnings.length ? "border-amber-600 bg-amber-50" : "border-green-700 bg-green-50"}`}>
                {warnings.length ? <><p className="font-medium">Filled in. Please check:</p><ul className="list-disc pl-5">{warnings.map((w) => <li key={w}>{w}</li>)}</ul></> : "Filled in, and every amount matches your note. Read it through before saving."}
              </div>
            )}
          </Card>
        )}
        <Card title="Dates">
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="Invoice date" type="date" value={issueDate} error={errors.issueDate} onChange={(e) => { setIssueDate(e.target.value); if (isIsoDate(e.target.value) && dueDate < e.target.value) setDueDate(addDays(e.target.value, 15)); }} />
            <Input label="Due date" type="date" value={dueDate} error={errors.dueDate} onChange={(e) => setDueDate(e.target.value)} />
          </div>
        </Card>
        <BillFields form={form} onChange={setForm} profile={profile} errors={errors} />
      </div>
      <div className="mt-6 flex justify-end"><Button type="submit" busy={save.isPending}>Save draft</Button></div>
    </form>
  );
}
