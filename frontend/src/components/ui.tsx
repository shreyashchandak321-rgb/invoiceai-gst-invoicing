import { X } from "lucide-react";
import { useEffect, useId, useRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import type { InvoiceStatus } from "../../../shared/schemas";

const variants = {
  primary: "bg-brand text-white shadow-control hover:bg-brand-hover active:bg-brand-active",
  secondary: "border border-rule bg-white text-ink shadow-control hover:border-field",
  danger: "border border-rule bg-white text-danger shadow-control hover:bg-late-soft",
  quiet: "text-brand-ink hover:bg-brand-soft",
};
export const buttonClass = (v: keyof typeof variants = "primary") =>
  `inline-flex min-h-11 items-center justify-center gap-2 rounded-md px-4 py-2 text-sm font-semibold transition-colors disabled:opacity-50 ${variants[v]}`;

export function Button({ variant = "primary", busy, className = "", children, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof variants; busy?: boolean }) {
  return (
    <button type="button" {...p} disabled={p.disabled || busy} aria-busy={busy || undefined} className={`${buttonClass(variant)} ${className}`}>
      {children}
    </button>
  );
}

const control = "min-h-11 w-full rounded-md border bg-white px-3 py-2 text-ink shadow-control placeholder:text-muted disabled:bg-page focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand-line";

function Field({ label, error, hint, hideLabel, className = "", children }: { label: string; error?: string; hint?: string; hideLabel?: boolean; className?: string; children: (p: { id: string; "aria-invalid"?: true; "aria-describedby"?: string; className: string }) => ReactNode }) {
  const id = useId();
  const note = error ?? hint;
  return (
    <div className={className}>
      <label htmlFor={id} className={hideLabel ? "sr-only" : "mb-1 block text-sm font-semibold text-ink"}>{label}</label>
      {children({ id, "aria-invalid": error ? true : undefined, "aria-describedby": note ? `${id}-note` : undefined, className: `${control} ${error ? "border-danger" : "border-field"}` })}
      {note && <p id={`${id}-note`} className={`mt-1 text-sm ${error ? "text-danger" : "text-muted"}`}>{note}</p>}
    </div>
  );
}

interface Common { label: string; error?: string; hint?: string; hideLabel?: boolean; className?: string }
type Without<T> = Omit<T, "className">;

export function Input({ label, error, hint, hideLabel, className, ...p }: Common & Without<InputHTMLAttributes<HTMLInputElement>>) {
  return <Field {...{ label, error, hint, hideLabel, className }}>{(f) => <input {...p} {...f} />}</Field>;
}
export function Textarea({ label, error, hint, hideLabel, className, ...p }: Common & Without<TextareaHTMLAttributes<HTMLTextAreaElement>>) {
  return <Field {...{ label, error, hint, hideLabel, className }}>{(f) => <textarea rows={3} {...p} {...f} />}</Field>;
}
export function Select({ label, error, hint, hideLabel, className, children, ...p }: Common & Without<SelectHTMLAttributes<HTMLSelectElement>>) {
  return <Field {...{ label, error, hint, hideLabel, className }}>{(f) => <select {...p} {...f}>{children}</select>}</Field>;
}

export function Card({ title, action, children, className = "" }: { title?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-lg border border-rule bg-white p-6 shadow-card ${className}`}>
      {(title || action) && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          {title && <h2 className="text-[15px] font-semibold">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function PageHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-[28px] leading-tight font-semibold tracking-tight">{title}</h1>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </div>
  );
}

const STATUS: Record<InvoiceStatus, [string, string]> = {
  draft: ["Draft", "bg-rule text-neutral-pill"],
  unpaid: ["Unpaid", "bg-info-soft text-info"],
  partially_paid: ["Part paid", "bg-warn-soft text-warn"],
  overdue: ["Overdue", "bg-late-soft text-late"],
  paid: ["Paid", "bg-paid-soft text-paid"],
  cancelled: ["Cancelled", "bg-rule text-neutral-pill line-through"],
};
export const statusLabel = (s: InvoiceStatus) => STATUS[s][0];
export function Status({ status }: { status: InvoiceStatus }) {
  return <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${STATUS[status][1]}`}>{STATUS[status][0]}</span>;
}

export function Loading() {
  return <p role="status" className="py-12 text-center text-muted">Loading…</p>;
}
export function Problem({ error, retry }: { error: Error; retry?: () => void }) {
  return (
    <div role="alert" className="rounded-lg border border-rule bg-late-soft text-late p-5">
      <p>{error.message}</p>
      {retry && <Button variant="secondary" className="mt-3" onClick={retry}>Try again</Button>}
    </div>
  );
}

export function Dialog({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const d = ref.current;
    if (open && !d?.open) d?.showModal();
    if (!open && d?.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} aria-labelledby={titleId} onClose={onClose} className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-lg p-6 shadow-float backdrop:bg-navy/40">
      <div className="mb-4 flex items-start justify-between gap-4">
        <h2 id={titleId} className="text-lg font-semibold">{title}</h2>
        <button type="button" onClick={onClose} aria-label="Close" className="-m-2 rounded p-2 text-muted hover:text-ink"><X size={20} /></button>
      </div>
      {open && children}
    </dialog>
  );
}
