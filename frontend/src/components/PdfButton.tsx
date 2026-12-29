import { Download } from "lucide-react";
import { useState } from "react";
import toast from "react-hot-toast";
import type { PublicInvoiceDto } from "../../../shared/types";
import { downloadPdf, pdfCanShow } from "../lib/pdf";
import { Button } from "./ui";

export default function PdfButton({ invoice, label = "Download PDF" }: { invoice: PublicInvoiceDto; label?: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <Button variant="secondary" busy={busy} onClick={async () => {
      if (!pdfCanShow(invoice)) {
        toast("This invoice has Hindi or other Indian-script text. Choose \"Save as PDF\" in the print window.", { duration: 6000 });
        window.print();
        return;
      }
      setBusy(true);
      try { await downloadPdf(invoice); } catch { toast.error("Couldn't make the PDF. Try Print instead"); } finally { setBusy(false); }
    }}><Download size={18} aria-hidden /> {label}</Button>
  );
}
