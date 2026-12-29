/** Words on the invoice itself. The client page can switch between them. */
export const LABELS = {
  en: {
    taxInvoice: "Tax invoice", invoice: "Invoice", draft: "Draft", date: "Invoice date", due: "Due date", from: "From", billTo: "Bill to",
    place: "Place of supply", item: "Item", hsn: "HSN/SAC", qty: "Qty", price: "Price", gst: "GST", amount: "Amount",
    taxable: "Taxable value", subtotal: "Subtotal", total: "Total", paid: "Paid", balance: "Balance due", notes: "Notes", words: "Amount in words",
    signatory: "Authorised signatory", reverse: "Reverse charge: No", pay: "Pay with UPI", scan: "Scan with any UPI app",
    payHint: "Paying here doesn't update this page by itself. The seller marks it paid once the money arrives.",
    paidNote: "This invoice is paid. Thank you!", cancelledNote: "This invoice was cancelled. Please don't pay it.",
    download: "Download PDF", print: "Print", missing: "This link doesn't work", missingBody: "The seller may have turned it off. Ask them for a new one.",
  },
  hi: {
    taxInvoice: "कर बीजक (Tax invoice)", invoice: "बीजक (Invoice)", draft: "ड्राफ़्ट", date: "बीजक की तारीख", due: "भुगतान की अंतिम तारीख", from: "विक्रेता", billTo: "ग्राहक",
    place: "आपूर्ति का स्थान", item: "विवरण", hsn: "HSN/SAC", qty: "मात्रा", price: "दर", gst: "GST", amount: "राशि",
    taxable: "कर योग्य मूल्य", subtotal: "उप-योग", total: "कुल", paid: "भुगतान हुआ", balance: "बाकी राशि", notes: "टिप्पणी", words: "राशि शब्दों में",
    signatory: "अधिकृत हस्ताक्षरकर्ता", reverse: "रिवर्स चार्ज: नहीं", pay: "UPI से भुगतान करें", scan: "किसी भी UPI ऐप से स्कैन करें",
    payHint: "भुगतान करने पर यह पेज अपने आप नहीं बदलता। पैसा मिलने पर विक्रेता इसे अपडेट करते हैं।",
    paidNote: "इस बीजक का भुगतान हो चुका है। धन्यवाद!", cancelledNote: "यह बीजक रद्द हो चुका है। कृपया भुगतान न करें।",
    download: "PDF डाउनलोड करें", print: "प्रिंट करें", missing: "यह लिंक काम नहीं कर रहा", missingBody: "शायद विक्रेता ने इसे बंद कर दिया है। उनसे नया लिंक माँगें।",
  },
} as const;
export type Language = keyof typeof LABELS;
export type Labels = (typeof LABELS)[Language];

/** Wording the GST rules ask for on exports made without paying tax. */
export const EXPORT_DECLARATION = "Supply meant for export under Letter of Undertaking without payment of integrated tax";
