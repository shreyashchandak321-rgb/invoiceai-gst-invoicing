# InvoiceAI

GST invoices for Indian freelancers and small businesses. Write one line in English, Hindi or Hinglish, check the draft, issue it, send it on WhatsApp, and get paid by UPI.

<!-- Replace with your own links once deployed. Delete this line if you have none. -->
**[Live demo](https://YOUR-APP.vercel.app)** · **[2-minute video](https://YOUR-VIDEO-LINK)** · ![CI](https://github.com/YOUR-NAME/YOUR-REPO/actions/workflows/ci.yml/badge.svg)

| Dashboard | Issued invoice | Client's page in Hindi |
|---|---|---|
| ![Dashboard](docs/screenshots/dashboard.png) | ![Invoice](docs/screenshots/invoice.png) | ![Client page](docs/screenshots/client-hindi.png) |

## What it does

- **GST done properly.** CGST + SGST or IGST from the place of supply, a rate per item, GSTIN check-digit validation, HSN/SAC, and zero-rated exports under LUT in USD, EUR, GBP or AED.
- **Consecutive invoice numbers.** One series per financial year, no gaps, even when many invoices are issued at the same moment.
- **AI drafting with guardrails.** Gemini fills in the form; code checks every amount against your words and flags what doesn't match. Nothing is saved until you save it.
- **Getting paid.** UPI QR code and pay link, WhatsApp invoices and reminders in English or Hindi, part payments, and TDS.
- **A page for the client.** Private link, English or Hindi, no account needed.
- **Less admin.** Recurring drafts, GST summary by rate, sales register (CSV), Tally vouchers (XML), and a history on every invoice.
- **Installable** on a phone (PWA).

**What it doesn't do:** it isn't connected to any government system. It doesn't create e-invoices (IRN) or e-way bills and doesn't file returns. UPI links can't confirm a payment, so you mark invoices paid yourself. The Tally file follows Tally's documented format but hasn't been tried in a real TallyPrime. See the [roadmap](docs/ROADMAP.md).

## How it's built

React 19, Vite and Tailwind in the browser. Express 5 as one Vercel Function. MongoDB Atlas. Clerk for sign-in. Gemini for drafting. TypeScript throughout, with the validation rules and the tax calculator shared by both sides.

```
shared/     money, GST, dates, validation rules: used by browser and server
backend/    Express app: routes in app.ts, logic in services/
api/        the Vercel entry point
frontend/   React app
tests/      unit, API and frontend tests
e2e/        one customer's journey in a real browser
evals/      scored cases for the AI prompt
```

Three decisions worth reading about in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md):

1. **Money is whole paise, never decimals.** `0.1 + 0.2` problems can't happen.
2. **Invoice numbers use a unique index and a retry, not a counter,** because a counter leaves a gap when a save fails.
3. **"Overdue" and "Paid" are worked out, not stored,** so they can't be wrong.

## Run it

You need Node 22 or 24, a MongoDB database, and a free [Clerk](https://clerk.com) app.

```bash
npm install
cp .env.example .env     # fill in the names marked Required
npm run dev              # http://localhost:5173
```

| Command | What it does |
|---|---|
| `npm test` | 115 unit, API and frontend tests |
| `npm run test:e2e` | Browser journey (first run: `npx playwright install chromium`) |
| `npm run eval` | Scores the AI prompt against real Gemini; needs `GEMINI_API_KEY` |
| `npm run lint` / `npm run build` | Lint / type check and build |
| `npm run check:secrets` | Looks for committed keys |
| `npm run verify -- https://your-app.vercel.app` | Checks a live deployment |

API tests download a real MongoDB the first time. To use your own: `TEST_MONGODB_URI=mongodb://localhost:27017/invoice_test npm test`. **Tests delete everything in that database.**

**Deploying:** [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md). **Testing:** [docs/TESTING.md](docs/TESTING.md). **What was wrong with version 1:** [docs/REVIEW.md](docs/REVIEW.md).

This is a portfolio project, not tax advice. Check your invoices with an accountant.
