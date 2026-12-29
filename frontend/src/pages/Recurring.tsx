import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useState } from "react";
import toast from "react-hot-toast";
import { Link } from "react-router-dom";
import { displayDate, todayIST } from "../../../shared/dates";
import { FREQUENCIES, recurringSchema, type RecurringInput } from "../../../shared/schemas";
import type { ProfileDto, RecurringDto } from "../../../shared/types";
import BillFields from "../components/BillFields";
import { Button, buttonClass, Card, Dialog, Input, Loading, PageHeader, Problem, Select } from "../components/ui";
import { useApi } from "../lib/api";
import { blankForm, toPayload, validate, type BillForm, type Errors } from "../lib/form";

const title = (s: string) => s[0]!.toUpperCase() + s.slice(1);

export default function Recurring() {
  const { json } = useApi();
  const client = useQueryClient();
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<RecurringDto | null>(null);
  const profile = useQuery({ queryKey: ["profile"], queryFn: () => json<ProfileDto | null>("GET", "/profile") });
  const q = useQuery({ queryKey: ["recurring"], queryFn: () => json<RecurringDto[]>("GET", "/recurring") });
  const change = useMutation({
    mutationFn: ({ method, id, body }: { method: string; id: string; body?: unknown }) => json(method, `/recurring/${id}`, body),
    onSuccess: () => void client.invalidateQueries({ queryKey: ["recurring"] }),
    onError: (e) => toast.error(e.message),
  });
  if (q.isPending || profile.isPending) return <Loading />;
  if (q.error) return <Problem error={q.error} retry={() => void q.refetch()} />;
  if (profile.error) return <Problem error={profile.error} retry={() => void profile.refetch()} />;
  if (!profile.data) return <Card title="First, tell us about your business"><Link to="/profile" className={buttonClass()}>Fill in business profile</Link></Card>;
  if (adding) return <NewSchedule profile={profile.data} onClose={() => setAdding(false)} />;

  return (
    <>
      <PageHeader title="Recurring invoices"><Button onClick={() => setAdding(true)}><Plus size={18} aria-hidden /> New schedule</Button></PageHeader>
      <p className="mb-4 max-w-2xl text-muted">On each date we make a draft for you, early that morning. You check it and issue it, so nothing goes out unseen.</p>
      {q.data.length === 0 ? <p className="rounded-lg border border-dashed border-neutral-400 p-10 text-center">No schedules yet. Good for retainers, rent and subscriptions.</p> : (
        <ul className="divide-y divide-rule rounded-lg border border-rule bg-white">
          {q.data.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div>
                <p className="font-medium">{r.title}</p>
                <p className="text-sm text-muted">{r.client.name}, {r.frequency}. {r.active ? `Next draft ${displayDate(r.nextRunOn)}` : r.endOn && r.nextRunOn > r.endOn ? "Finished" : "Paused"}</p>
              </div>
              <div className="flex gap-2">
                {!(r.endOn && r.nextRunOn > r.endOn) && <Button variant="secondary" onClick={() => change.mutate({ method: "PATCH", id: r.id, body: { active: !r.active } })}>{r.active ? "Pause" : "Resume"}</Button>}
                <Button variant="quiet" onClick={() => setRemoving(r)}>Delete</Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <Dialog open={Boolean(removing)} title={`Delete "${removing?.title ?? ""}"?`} onClose={() => setRemoving(null)}>
        <p className="mb-5">No more drafts will be made. Invoices it already made stay.</p>
        <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setRemoving(null)}>Go back</Button><Button onClick={() => { change.mutate({ method: "DELETE", id: removing!.id }); setRemoving(null); }}>Delete schedule</Button></div>
      </Dialog>
    </>
  );
}

function NewSchedule({ profile, onClose }: { profile: ProfileDto; onClose: () => void }) {
  const { json } = useApi();
  const client = useQueryClient();
  const [form, setForm] = useState<BillForm>(() => blankForm(profile));
  const [plan, setPlan] = useState({ title: "", frequency: "monthly" as RecurringInput["frequency"], startOn: todayIST(), endOn: "", dueInDays: "15" });
  const [errors, setErrors] = useState<Errors>({});
  const save = useMutation({
    mutationFn: (input: RecurringInput) => json<RecurringDto>("POST", "/recurring", input),
    onSuccess: () => { for (const k of ["recurring", "invoices", "dashboard"]) void client.invalidateQueries({ queryKey: [k] }); toast.success("Schedule saved"); onClose(); },
    onError: (e) => toast.error(e.message),
  });
  return (
    <form noValidate onSubmit={(e) => {
      e.preventDefault();
      const r = validate(recurringSchema, { ...toPayload(form), ...plan, dueInDays: plan.dueInDays === "" ? NaN : Number(plan.dueInDays) });
      setErrors(r.errors ?? {});
      if (r.data) save.mutate(r.data); else toast.error("Check the highlighted fields");
    }}>
      <PageHeader title="New schedule"><Button variant="secondary" onClick={onClose}>Go back</Button><Button type="submit" busy={save.isPending}>Save schedule</Button></PageHeader>
      <div className="space-y-6">
        <Card title="Schedule">
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="Name" placeholder="Website maintenance" value={plan.title} error={errors.title} onChange={(e) => setPlan({ ...plan, title: e.target.value })} />
            <Select label="Repeats" value={plan.frequency} onChange={(e) => setPlan({ ...plan, frequency: e.target.value as RecurringInput["frequency"] })}>{FREQUENCIES.map((f) => <option key={f} value={f}>{title(f)}</option>)}</Select>
            <Input label="First invoice" type="date" value={plan.startOn} error={errors.startOn} onChange={(e) => setPlan({ ...plan, startOn: e.target.value })} />
            <Input label="Last date (optional)" type="date" value={plan.endOn} error={errors.endOn} onChange={(e) => setPlan({ ...plan, endOn: e.target.value })} />
            <Input label="Days to pay" type="number" min={0} max={365} value={plan.dueInDays} error={errors.dueInDays} onChange={(e) => setPlan({ ...plan, dueInDays: e.target.value })} />
          </div>
        </Card>
        <BillFields form={form} onChange={setForm} profile={profile} errors={errors} />
      </div>
    </form>
  );
}
