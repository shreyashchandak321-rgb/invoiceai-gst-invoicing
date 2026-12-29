import QR from "qrcode";
import { useEffect, useState } from "react";
import { formatMoney } from "../../../shared/money";
import type { PublicInvoiceDto } from "../../../shared/types";
import type { Labels } from "../lib/labels";
import { upiFor } from "../lib/pdf";
import { buttonClass } from "./ui";

export default function UpiPay({ invoice, t }: { invoice: PublicInvoiceDto; t: Labels }) {
  const link = upiFor(invoice);
  const [src, setSrc] = useState("");
  useEffect(() => {
    if (link) void QR.toDataURL(link, { margin: 1, width: 440 }).then(setSrc);
  }, [link]);
  if (!link) return null;
  return (
    <section className="no-print rounded-lg border border-rule bg-white p-5 text-center">
      <h2 className="text-lg font-bold">{t.pay}</h2>
      <p className="text-2xl font-bold tabular-nums">{formatMoney(invoice.balanceMinor)}</p>
      {src && <img src={src} alt={`UPI QR code for ${invoice.supplier.upiId}`} width={220} height={220} className="mx-auto my-3" />}
      <p className="text-muted">{t.scan}</p>
      <p className="font-medium break-all">{invoice.supplier.upiId}</p>
      <a href={link} className={`${buttonClass()} mt-3 w-full sm:hidden`}>{t.pay}</a>
      <p className="mt-3 text-sm text-muted">{t.payHint}</p>
    </section>
  );
}
