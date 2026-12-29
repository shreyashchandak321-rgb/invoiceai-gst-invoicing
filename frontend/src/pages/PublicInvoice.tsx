import { useQuery } from "@tanstack/react-query";
import { Printer } from "lucide-react";
import { useState } from "react";
import { useParams } from "react-router-dom";
import type { PublicInvoiceDto } from "../../../shared/types";
import InvoicePaper from "../components/InvoicePaper";
import PdfButton from "../components/PdfButton";
import { Button, Loading, Problem } from "../components/ui";
import UpiPay from "../components/UpiPay";
import { ApiError, publicGet } from "../lib/api";
import { LABELS, type Language } from "../lib/labels";

/** What a client sees from the WhatsApp link. No account needed. */
export default function PublicInvoice() {
  const { token = "" } = useParams();
  const [language, setLanguage] = useState<Language>(navigator.language.startsWith("hi") ? "hi" : "en");
  const t = LABELS[language];
  const q = useQuery({ queryKey: ["public", token], queryFn: () => publicGet<PublicInvoiceDto>(`/public/invoices/${encodeURIComponent(token)}`) });
  if (q.isPending) return <Loading />;
  if (q.error) {
    const gone = q.error instanceof ApiError && q.error.status === 404;
    return (
      <main lang={language} className="mx-auto max-w-md p-6 pt-16">
        {gone ? <><h1 className="text-2xl font-bold">{t.missing}</h1><p>{t.missingBody}</p></> : <Problem error={q.error} retry={() => void q.refetch()} />}
      </main>
    );
  }
  const i = q.data;
  return (
    <main className="mx-auto max-w-5xl p-4 sm:py-8">
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-2">
        <div role="group" aria-label="Language" className="flex">
          {(["en", "hi"] as const).map((l) => (
            <button key={l} type="button" lang={l} aria-pressed={language === l} onClick={() => setLanguage(l)} className={`min-h-11 border border-ink px-4 first:rounded-l-md last:rounded-r-md ${language === l ? "bg-ink text-white" : "bg-white"}`}>{l === "en" ? "English" : "हिन्दी"}</button>
          ))}
        </div>
        <div className="flex gap-2">
          <PdfButton invoice={i} label={t.download} />
          <Button variant="secondary" onClick={() => window.print()}><Printer size={18} aria-hidden /> {t.print}</Button>
        </div>
      </div>
      {i.status === "paid" && <p className="mb-4 rounded-lg border border-green-700 bg-green-50 p-4 font-medium" lang={language}>{t.paidNote}</p>}
      {i.status === "cancelled" && <p className="mb-4 rounded-lg border border-red-700 bg-red-50 p-4 font-medium" lang={language}>{t.cancelledNote}</p>}
      <div className="grid items-start gap-6 lg:grid-cols-[1fr_17rem] print:block">
        <div className="order-2 min-w-0 lg:order-1"><InvoicePaper invoice={i} language={language} /></div>
        <div className="order-1 lg:order-2" lang={language}><UpiPay invoice={i} t={t} /></div>
      </div>
    </main>
  );
}
