import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import toast from "react-hot-toast";
import { GST_RATES, isValidGstin } from "../../../shared/gst";
import { profileSchema, type ProfileInput } from "../../../shared/schemas";
import type { AssetKind, ProfileDto } from "../../../shared/types";
import { stateOptions } from "../components/BillFields";
import { Button, buttonClass, Card, Input, Loading, PageHeader, Problem, Select, Textarea } from "../components/ui";
import { ApiError, useApi } from "../lib/api";
import { validate, type Errors } from "../lib/form";
import { shrinkImage } from "../lib/image";

const EMPTY: ProfileInput = {
  businessName: "", email: "", phone: "", address: "", stateCode: "27", gstin: "", upiId: "", defaultGstRate: 18,
  defaultNotes: "Thank you for your business.", signatoryName: "", signatoryTitle: "",
};

export default function Profile() {
  const { json } = useApi();
  const q = useQuery({ queryKey: ["profile"], queryFn: () => json<ProfileDto | null>("GET", "/profile") });
  if (q.isPending) return <Loading />;
  if (q.error) return <Problem error={q.error} retry={() => void q.refetch()} />;
  return <ProfileForm saved={q.data} />;
}

function ProfileForm({ saved }: { saved: ProfileDto | null }) {
  const { json } = useApi();
  const client = useQueryClient();
  const [form, setForm] = useState<ProfileInput>(() => {
    if (!saved) return EMPTY;
    const { assets: _assets, ...rest } = saved;
    return rest;
  });
  const [errors, setErrors] = useState<Errors>({});
  const done = (p: ProfileDto) => client.setQueryData(["profile"], p);
  const save = useMutation({
    mutationFn: (p: ProfileInput) => json<ProfileDto>("PUT", "/profile", p),
    onSuccess: (p) => { done(p); toast.success("Business profile saved"); },
    onError: (e) => { if (e instanceof ApiError) setErrors(e.fields); toast.error(e.message); },
  });
  const field = (name: keyof ProfileInput) => ({
    value: String(form[name]), error: errors[name],
    onChange: (e: { target: { value: string } }) => setForm((f) => ({ ...f, [name]: e.target.value })),
  });

  return (
    <form noValidate onSubmit={(e) => {
      e.preventDefault();
      const r = validate(profileSchema, form);
      setErrors(r.errors ?? {});
      if (r.data) save.mutate(r.data); else toast.error("Check the highlighted fields");
    }}>
      <PageHeader title="Business profile"><Button type="submit" busy={save.isPending}>Save profile</Button></PageHeader>
      {!saved && <p className="mb-6 rounded-lg border border-rule bg-white p-4">Fill this in once. It goes on every invoice you make.</p>}
      <div className="space-y-6">
        <Card title="Your business">
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="Business name" {...field("businessName")} />
            <Input label="GSTIN" maxLength={15} hint="Leave empty if you aren't registered. Your invoices then won't charge GST." {...field("gstin")}
              onChange={(e) => { const gstin = e.target.value.toUpperCase().trim(); setForm((f) => ({ ...f, gstin, ...(isValidGstin(gstin) ? { stateCode: gstin.slice(0, 2) } : {}) })); }} />
            <Select label="State" {...field("stateCode")}>{stateOptions(false)}</Select>
            <Input label="UPI ID" placeholder="name@bank" hint="Adds a UPI QR code to your INR invoices." {...field("upiId")} />
            <Input label="Email" type="email" {...field("email")} />
            <Input label="Phone" type="tel" {...field("phone")} />
            <Textarea label="Address" className="sm:col-span-2" {...field("address")} />
          </div>
        </Card>
        <Card title="Invoice defaults">
          <div className="grid gap-4 sm:grid-cols-2">
            <Select label="Usual GST rate" value={form.defaultGstRate} onChange={(e) => setForm((f) => ({ ...f, defaultGstRate: Number(e.target.value) as ProfileInput["defaultGstRate"] }))}>
              {GST_RATES.map((r) => <option key={r} value={r}>{r}%</option>)}
            </Select>
            <Textarea label="Notes" className="sm:col-span-2" {...field("defaultNotes")} />
            <Input label="Signatory name" {...field("signatoryName")} />
            <Input label="Signatory title" placeholder="Proprietor" {...field("signatoryTitle")} />
          </div>
        </Card>
        {saved && (
          <Card title="Logo, signature and stamp">
            <p className="mb-4 text-muted">PNG or JPEG. Large pictures are shrunk before upload. Invoices you've already issued keep the images they had.</p>
            <div className="grid gap-4 sm:grid-cols-3">
              {(["logo", "signature", "stamp"] as const).map((kind) => <ImageSlot key={kind} kind={kind} url={saved.assets[kind]} onDone={done} />)}
            </div>
          </Card>
        )}
      </div>
    </form>
  );
}

function ImageSlot({ kind, url, onDone }: { kind: AssetKind; url?: string; onDone: (p: ProfileDto) => void }) {
  const { json } = useApi();
  const change = useMutation({
    mutationFn: async (file: File | null) =>
      file ? json<ProfileDto>("PUT", `/profile/assets/${kind}`, await shrinkImage(file)) : json<ProfileDto>("DELETE", `/profile/assets/${kind}`),
    onSuccess: onDone,
    onError: (e) => toast.error(e.message),
  });
  const name = kind[0]!.toUpperCase() + kind.slice(1);
  return (
    <div className="rounded-md border border-rule p-3">
      <p className="mb-2 font-medium">{name}</p>
      <div className="mb-3 flex h-24 items-center justify-center bg-page">{url ? <img src={url} alt={`Your ${kind}`} className="max-h-full max-w-full object-contain" /> : <span className="text-sm text-muted">None yet</span>}</div>
      <label className={`${buttonClass("secondary")} focus-within:outline-2`}>
        {change.isPending ? "Uploading…" : url ? "Replace" : "Upload"}
        <input type="file" accept="image/png,image/jpeg" className="sr-only" aria-label={`Upload ${kind}`} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) change.mutate(f); }} />
      </label>
      {url && <Button variant="quiet" onClick={() => change.mutate(null)}>Remove</Button>}
    </div>
  );
}
