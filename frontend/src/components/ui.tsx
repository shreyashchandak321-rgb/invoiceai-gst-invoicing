import { X } from "lucide-react";
import { useEffect, useId, useRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import type { InvoiceStatus } from "../../../shared/schemas";

const variants = {
  primary: "bg-ink text-white hover:bg-black",
  secondary: "border border-rule bg-white hover:border-ink",
  danger: "border border-red-300 bg-white text-red-800 hover:bg-red-50",
  quiet: "text-muted hover:bg-black/5 hover:text-ink",
};
export const buttonClass = (v: keyof typeof variants = "primary") =>
  `inline-flex min-h-11 items-center justify-center gap-2 rounded-md px-4 py-2 font-medium disabled:opacity-50 ${variants[v]}`;

export function Button({ variant = "primary", busy, className = "", children, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof variants; busy?: boolean }) {
  return (
    <button type="button" {...p} disabled={p.disabled || busy} aria-busy={busy || undefined} className={`${buttonClass(variant)} ${className}`}>
      {children}
    </button>
  );
}

const control = "min-h-11 w-full rounded-md border bg-white px-3 py-2 placeholder:text-neutral-400 disabled:bg-neutral-100";

function Field({ label, error, hint, hideLabel, className = "", children }: { label: string; error?: string; hint?: string; hideLabel?: boolean; className?: string; children: (p: { id: string; "aria-invalid"?: true; "aria-describedby"?: string; className: string }) => ReactNode }) {
  const id = useId();
  const note = error ?? hint;
  return (
    <div className={className}>
      <label htmlFor={id} className={hideLabel ? "sr-only" : "mb-1 block text-sm font-medium"}>{label}</label>
      {children({ id, "aria-invalid": error ? true : undefined, "aria-describedby": note ? `${id}-note` : undefined, className: `${control} ${error ? "border-red-700" : "border-rule"}` })}
      {note && <p id={`${id}-note`} className={`mt-1 text-sm ${error ? "text-red-800" : "text-muted"}`}>{note}</p>}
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
    <section className={`rounded-lg border border-rule bg-white p-5 ${className}`}>
      {(title || action) && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          {title && <h2 className="text-lg font-bold">{title}</h2>}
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
      <h1 className="text-3xl font-bold">{title}</h1>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </div>
  );
}

const STATUS: Record<InvoiceStatus, [string, string]> = {
  draft: ["Draft", "border-neutral-400 text-neutral-600"],
  unpaid: ["Unpaid", "border-blue-700 text-blue-800"],
  partially_paid: ["Part paid", "border-amber-700 text-amber-800"],
  overdue: ["Overdue", "border-red-700 text-red-800"],
  paid: ["Paid", "border-green-700 text-green-800"],
  cancelled: ["Cancelled", "border-neutral-400 text-neutral-500 line-through"],
};
export const statusLabel = (s: InvoiceStatus) => STATUS[s][0];
export function Status({ status }: { status: InvoiceStatus }) {
  return <span className={`inline-block rounded border-[1.5px] px-2 text-sm font-medium whitespace-nowrap ${STATUS[status][1]}`}>{STATUS[status][0]}</span>;
}

export function Loading() {
  return <p role="status" className="py-12 text-center text-muted">Loading…</p>;
}
export function Problem({ error, retry }: { error: Error; retry?: () => void }) {
  return (
    <div role="alert" className="rounded-lg border border-red-300 bg-red-50 p-5">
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
    <dialog ref={ref} aria-labelledby={titleId} onClose={onClose} className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-lg p-6 backdrop:bg-black/40">
      <div className="mb-4 flex items-start justify-between gap-4">
        <h2 id={titleId} className="text-xl font-bold">{title}</h2>
        <button type="button" onClick={onClose} aria-label="Close" className="-m-2 rounded p-2 text-muted hover:text-ink"><X size={20} /></button>
      </div>
      {open && children}
    </dialog>
  );
}
