# Manual testing guide

For the owner to test every feature by hand before/after deployment. No real
customer data — use the sample values below.

## Option A: test the deployed app (recommended)

1. Open the Vercel URL, sign in with Clerk.
2. Business profile: name "Demo Studio", state Maharashtra, GSTIN
   `27AAAPL1234C1Z5` (format-valid sample), UPI ID `demostudio@okhdfcbank`.
3. Run the checklist below.

## Option B: run locally

Needs Node 22/24, a MongoDB (Atlas free tier or local), and a free Clerk app.

```bash
npm install
cp .env.example .env   # fill MONGODB_URI, CLERK_SECRET_KEY, VITE_CLERK_PUBLISHABLE_KEY
npm run dev            # API + web together
npm test               # 115 automated tests (unit + API on real Mongo + web)
npm run lint && npm run build
```

AI drafting needs `GEMINI_API_KEY`; without it everything else works and the
AI button reports it is not configured. Recurring cron needs `CRON_SECRET`.

## Feature checklist (sample data)

- [ ] **Intra-state GST:** client in Maharashtra, item ₹10,000 @18% →
      CGST ₹900 + SGST ₹900, total ₹11,800.
- [ ] **Inter-state GST:** client in Delhi, same item → IGST ₹1,800, total ₹11,800.
- [ ] **TDS:** set TDS 10% on the ₹11,800 invoice → net receivable ₹10,620.
- [ ] **Gap-free numbering:** issue two invoices back-to-back → consecutive
      numbers in the same financial-year series, no gaps/duplicates.
- [ ] **Part payment:** record ₹5,000 against ₹11,800 → balance ₹6,800,
      status part-paid; record the rest → paid.
- [ ] **UPI:** invoice page shows QR + pay link for the net amount; scan with
      any UPI app (do not pay) and check payee/amount/note.
- [ ] **WhatsApp:** Share → English and Hindi messages with client link;
      overdue invoice shows reminder wording.
- [ ] **Client portal:** open the public link in a private window (no login),
      toggle English/हिन्दी, check UPI QR; revoke link → page stops working.
- [ ] **Recurring:** create a monthly recurring invoice, run generate →
      draft created once; run again → no duplicate for the same period.
- [ ] **Exports:** sales register CSV, GSTR summary, Tally XML download and
      open; totals match the dashboard for the same month.
- [ ] **Multi-currency:** USD/AED export invoice → zero-rated, no GST,
      excluded from INR dashboard totals.
- [ ] **AI drafting:** type "Sharma ji ko website ke 45000, 18% GST" →
      draft fills, amounts checked against your words, nothing auto-saved.
- [ ] **Dashboard:** billed/collected/outstanding/overdue match your invoices;
      last-six-months bars move after issuing/paying.
- [ ] **Audit trail:** invoice history shows created/issued/payment events.
- [ ] **Hindi toggle:** sidebar हिन्दी button switches navigation labels;
      choice survives reload.
- [ ] **PWA:** browser install prompt / Add to Home Screen; offline banner
      appears when network is off; API data is never cached.
- [ ] **Auth isolation:** sign in as a second user → first user's invoices
      are not visible; signed-out API call returns 401.

## Honest limits to confirm while testing

- No e-invoice IRN / e-way bill / return filing (needs licensed GSP access).
- UPI/WhatsApp are deep links: payment is confirmed manually, not in-app.
- Tally XML follows the documented format; verify once in real TallyPrime.
- Have an accountant sanity-check one GST invoice before real use.
