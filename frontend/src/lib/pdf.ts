import { displayDate } from "../../../shared/dates";
import { STATES } from "../../../shared/gst";
import { formatDecimal, formatMoney, rupeesInWords } from "../../../shared/money";
import type { PublicInvoiceDto } from "../../../shared/types";
import { upiLink } from "../../../shared/upi";
import { EXPORT_DECLARATION } from "./labels";

/** The bundled font covers Latin scripts and ₹. jsPDF can't shape Hindi and other Indian scripts. */
export function pdfCanShow(i: PublicInvoiceDto): boolean {
  const text = JSON.stringify([i.supplier, i.client, i.lines.map((l) => l.description), i.notes]);
  // eslint-disable-next-line no-control-regex
  return /^[\u0000-\u024F\u2010-\u2026\u2030\u20AC\u20B9\u2122]*$/.test(text);
}

async function fontBase64(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error("Couldn't load the PDF font");
  const bytes = new Uint8Array(await res.arrayBuffer());
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export const upiFor = (i: PublicInvoiceDto): string | null =>
  i.supplier.upiId && i.currency === "INR" && i.number && i.balanceMinor > 0 && i.status !== "cancelled"
    ? upiLink({ upiId: i.supplier.upiId, name: i.supplier.name, amountMinor: i.balanceMinor, note: i.number })
    : null;

export async function downloadPdf(i: PublicInvoiceDto): Promise<void> {
  // Loaded on demand: most visits never make a PDF.
  const [{ jsPDF }, { autoTable }, QR, regular, bold] = await Promise.all([
    import("jspdf"), import("jspdf-autotable"), import("qrcode"), fontBase64("/fonts/NotoSans-Regular.ttf"), fontBase64("/fonts/NotoSans-Bold.ttf"),
  ]);
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  doc.addFileToVFS("r.ttf", regular); doc.addFont("r.ttf", "Noto", "normal");
  doc.addFileToVFS("b.ttf", bold); doc.addFont("b.ttf", "Noto", "bold");
  const width = doc.internal.pageSize.getWidth();
  const height = doc.internal.pageSize.getHeight();
  const M = 15;
  const right = width - M;
  const money = (n: number) => formatMoney(n, i.currency);
  const taxed = i.taxMode === "gst";

  /** Writes wrapped lines and returns the y below them. */
  const write = (lines: (string | false)[], x: number, y: number, max: number, align: "left" | "right" = "left", size = 9) => {
    doc.setFontSize(size);
    for (const row of lines.filter((l): l is string => Boolean(l)).flatMap((l) => doc.splitTextToSize(l, max) as string[])) {
      doc.text(row, x, y, { align });
      y += size * 0.5;
    }
    return y;
  };
  const room = (y: number, need: number) => {
    if (y + need <= height - M) return y;
    doc.addPage();
    return M + 5;
  };
  const picture = (data: string | undefined, x: number, y: number, maxW: number, maxH: number) => {
    if (!data) return;
    const { width: w, height: h } = doc.getImageProperties(data);
    const k = Math.min(maxW / w, maxH / h);
    doc.addImage(data, x, y, w * k, h * k);
  };

  doc.setFillColor("#6d1a26");
  doc.rect(0, 0, width, 4, "F");
  let left = M + 5;
  if (i.assets.logo) { picture(i.assets.logo, M, 9, 45, 16); left = 31; }
  doc.setFont("Noto", "bold");
  left = write([i.supplier.name], M, left, 95, "left", 13);
  let r = write([taxed || i.taxMode === "export_lut" ? "TAX INVOICE" : "INVOICE"], right, M + 5, 80, "right", 15);
  r = write([i.number ?? "DRAFT"], right, r, 80, "right", 11);
  doc.setFont("Noto", "normal");
  left = write([i.supplier.address, STATES[i.supplier.stateCode]!, [i.supplier.phone, i.supplier.email].filter(Boolean).join("  |  "), i.supplier.gstin && `GSTIN ${i.supplier.gstin}`], M, left, 95);
  r = write([`Invoice date: ${displayDate(i.issueDate)}`, `Due date: ${displayDate(i.dueDate)}`, `Place of supply: ${STATES[i.placeOfSupply]} (${i.placeOfSupply})`, taxed && "Reverse charge: No"], right, r, 80, "right");

  let y = Math.max(left, r) + 5;
  doc.setFont("Noto", "bold");
  y = write(["Bill to", i.client.name], M, y, 120, "left", 10);
  doc.setFont("Noto", "normal");
  y = write([i.client.address, i.client.gstin && `GSTIN ${i.client.gstin}`, [i.client.phone, i.client.email].filter(Boolean).join("  |  ")], M, y, 120);

  autoTable(doc, {
    startY: y + 2,
    margin: { left: M, right: M, bottom: M + 5 },
    head: [["Item", "HSN/SAC", "Qty", "Price", ...(taxed ? ["GST"] : []), "Amount"]],
    body: i.lines.map((l) => [l.description, l.hsn, formatDecimal(l.qtyMilli, 3, true), money(l.unitPriceMinor), ...(taxed ? [`${l.gstRate}%`] : []), money(l.taxableMinor)]),
    theme: "plain",
    styles: { font: "Noto", fontSize: 9, overflow: "linebreak", lineColor: "#dcddd9", lineWidth: { bottom: 0.2 } },
    headStyles: { fontStyle: "bold", lineColor: "#1e2127", lineWidth: { top: 0.3, bottom: 0.3 } },
    columnStyles: Object.fromEntries([2, 3, 4, 5].map((c) => [c, { halign: "right" }])),
    didParseCell: (c) => { if (c.section === "head" && c.column.index >= 2) c.cell.styles.halign = "right"; },
  });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 7;

  const totals: [string, number, boolean?][] = [
    [taxed ? "Taxable value" : "Subtotal", i.taxableMinor],
    ...(taxed ? (i.supplier.stateCode === i.placeOfSupply ? [["CGST", i.cgstMinor], ["SGST/UTGST", i.sgstMinor]] : [["IGST", i.igstMinor]]) as [string, number][] : []),
    ["Total", i.totalMinor, true],
    ...(i.paidMinor ? ([["Paid", i.paidMinor], ["Balance due", i.balanceMinor, true]] as [string, number, boolean?][]) : []),
  ];
  const upi = upiFor(i);
  y = room(y, Math.max(totals.length * 6, upi ? 38 : 0) + 4);
  if (upi) {
    doc.addImage(await QR.toDataURL(upi, { margin: 0, width: 400 }), M, y - 3, 28, 28);
    write(["Scan to pay with any UPI app", i.supplier.upiId], M, y + 30, 60, "left", 8);
  }
  let ty = y;
  for (const [label, value, strong] of totals) {
    doc.setFont("Noto", strong ? "bold" : "normal");
    doc.setFontSize(strong ? 11 : 9);
    doc.text(label, right - 65, ty);
    doc.text(money(value), right, ty, { align: "right" });
    ty += 6;
  }
  doc.setFont("Noto", "normal");
  y = Math.max(ty, upi ? y + 38 : 0) + 2;

  const notes = [i.currency === "INR" && rupeesInWords(i.totalMinor), i.taxMode === "export_lut" && EXPORT_DECLARATION, i.notes];
  doc.setFontSize(9);
  y = room(y, notes.filter(Boolean).flatMap((n) => doc.splitTextToSize(n as string, width - 2 * M) as string[]).length * 4.5 + 2);
  y = write(notes as (string | false)[], M, y, width - 2 * M);

  if (i.assets.signature || i.assets.stamp || i.supplier.signatoryName) {
    y = room(y + 3, 34);
    picture(i.assets.stamp, right - 85, y, 28, 24);
    picture(i.assets.signature, right - 45, y, 40, 16);
    write([i.supplier.signatoryName || i.supplier.name, i.supplier.signatoryTitle || "Authorised signatory"], right, y + 22, 60, "right");
  }
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    doc.setFontSize(8);
    doc.text(`${i.number ?? "Draft"}  |  Page ${p} of ${pages}`, width / 2, height - 7, { align: "center" });
  }
  doc.save(`${(i.number ?? "draft").replace(/\//g, "-")}.pdf`);
}
