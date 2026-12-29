# Review of version 1, and what changed

Version 1 looked finished, but its main jobs didn't work: you couldn't save an invoice, list invoices or save your profile, and every visitor shared one account. File and line numbers refer to version 1.

**How each was found:** `R` reproduced by running the original code. `C` found by reading it.

## Critical

| # | Problem | Where | Found | Now |
|---|---|---|---|---|
| 1 | **No authentication.** All three routers set `userId: "dev_user"` whatever token was sent, and did so again in the `catch`. Anyone could read, change and delete everything | `invoiceRouter.js:15-29`, `businessProfileRouter.js:22-31`, `aiInvoiceRouter.js:7-16` | R | One middleware checks the Clerk signature, expiry and origin, and refuses when unsure |
| 2 | **Secrets in Git.** A Gemini API key, a MongoDB connection string and a Clerk secret in the deployment guide | `DEPLOYMENT.md:182-185` | C | Removed. CI scans for keys. **Rotate them and clean history: see DEPLOYMENT.md** |
| 3 | **Saving, listing, editing and deleting invoices all failed.** The pages called `/api/invoice`; the server had `/api/invoices` | `CreateInvoice.jsx:335,528,691`, `Invoices.jsx:293,433,522` against `server.js:34` | R | One typed API helper; browser test |
| 4 | **Failed saves claimed success.** They went to `localStorage` with "Saved locally", and nothing ever listed them. Client data stayed on shared computers after logout | `CreateInvoice.jsx:773-798` | R | No silent fallback: you see the error and keep the form |
| 5 | **Updating the status erased the amount.** `PUT {"status":"paid"}` kept the items but set subtotal, tax and total to 0 | `invoiceController.js:281-323` | R | Status is derived; payments are separate |
| 6 | **Decimals couldn't be typed.** `99.50` became `9950` because each keystroke went through `Number()` | `CreateInvoice.jsx:261` | R | Text until save, then exact parsing |

## High

| # | Problem | Where | Found | Now |
|---|---|---|---|---|
| 7 | The business profile couldn't be saved: no `POST /` or `PUT /:id` route existed. The one that did rejected the page's file field names, and dropped tax rate, notes and signatory | `BusinessProfile.jsx:186-190`, `businessProfileRouter.js:48-61` | R | One route, all fields |
| 8 | AI drafting never worked. The modal called Gemini, then passed the result object to a function expecting text. Locally that crashed; with `VITE_API_URL` set, it paid for a second call with the prompt `[object Object]` | `AiInvoiceModal.jsx:41`, `Invoices.jsx:459-472,565` | R | One call, one flow |
| 9 | The AI route was open to anyone, with no limit on use or length: your bill, their prompts | `aiInvoiceRouter.js:123` | R | Sign-in, 2,000 characters, daily limit |
| 10 | AI output wasn't checked. A reply blocked for safety came back as `success: true` with Gemini's own response in place of an invoice | `aiInvoiceRouter.js:107-113,186-204` | R | Schema, then guardrails |
| 11 | "$500" became ₹500: the prompt had no currency field | `aiInvoiceRouter.js:32-45` | R | Currency is extracted and tested |
| 12 | Outdated models: `gemini-2.0-flash` was shut down on 1 June 2026, Google now redirects `gemini-2.5-flash` to a newer model, and `gemini-2.0` isn't in Google's model list | `aiInvoiceRouter.js:23-27` | C | One model, set by variable |
| 13 | Not valid GST invoices: random 17-character numbers (the limit is 16, consecutive), no CGST/SGST/IGST split, place of supply, HSN/SAC, client GSTIN or rate per item | `invoiceController.js:53-65`, `CreateInvoice.jsx:366`, `invoiceModel.js` | R | All added |
| 14 | Money in floats: `3 × 0.10` was stored as `0.30000000000000004`, and `1.005` gave a subtotal and total that disagreed | `invoiceController.js:18-26` | R | Integer paise |
| 15 | Dashboard money was always ₹0.00: it read `totalAmount` and `clientName`, which don't exist. The trends (`8.5%`, `12.2%`, `3.1%`) were typed into the code | `Dashboard.jsx:13,23,29,38,44,76,250,261` | R | Real sums from the database |
| 16 | PDFs showed `¹100.00` for `₹100.00`, cut off long invoices after one page, ran long text over other columns, and left out the logo, signature, stamp and notes | `InvoicePreview.jsx:52-259` | R | Font with ₹, page breaks, wrapping, images |
| 17 | Invoice numbers were unique across all users, so one customer's number blocked another's | `invoiceModel.js:6` | C | Unique per business |

## Medium

| # | Problem | Where | Found | Now |
|---|---|---|---|---|
| 18 | Almost no validation: negative quantities, 500% tax, `issueDate: "banana"` and due dates in 1999 were accepted. A missing tax rate made the tax *amount* get used as the *percentage* | `invoiceController.js:82` | R | One set of zod rules for both sides |
| 19 | Bad input gave 500 (wrong id, broken JSON, unknown status, `search=(`, oversized upload) | `server.js:44-47` | R | 400, 404, 413, 415 and 422 |
| 20 | Query operators reached MongoDB: `?status[$ne]=paid` | `invoiceController.js:205` | R | Only known values pass |
| 21 | Uploads trusted the sender's file type, so SVG with script was stored. Images sat inside every invoice as base64, so lists carried megabytes. The page said 5 MB; the server allowed 2 MB | `invoiceRouter.js:36-42`, `invoiceModel.js:27-29` | R | File signature check, 300 KB, separate collection |
| 22 | Preview on an unsaved invoice lost everything typed | `CreateInvoice.jsx:808-819` | R | Save draft first, then view |
| 23 | No Edit button anywhere, so edit was reachable only by typing the address | `Invoices.jsx`, `InvoicePreview.jsx` | C | Edit on drafts |
| 24 | "Today" was the UTC date: yesterday in India until 5:30 am | `invoiceController.js:109`, `CreateInvoice.jsx:215` | C | India dates |
| 25 | Dashboard and AI requests carried no sign-in token, so fixing #1 alone would have broken them | `Dashboard.jsx:58`, `AiInvoiceModal.jsx:32` | R | One API helper always sends it |
| 26 | Deployment didn't match itself: a Render guide, a half-made Vercel function, and docs describing `vercel.json` and `render.yaml` files that weren't there. The server created a folder at startup, which fails on Vercel's read-only disk | `api/index.js`, `server.js:14-18`, `TECH_STACK.md:295-298` | C | One Vercel project, checked with `vercel build` |
| 27 | Provider error text and raw AI output were returned to the browser | `aiInvoiceRouter.js:163-197` | R | Safe messages; details in logs |
| 28 | Known holes in packages: `npm audit` listed 7 in the backend and 15 in the frontend. Multer 1.x is deprecated for security reasons | both `package.json` files | R | 0 on 29 December 2026 |

## Low

- Dead code: `businessProfileController.js` (196 lines, never imported), `Navbar`, `KpiCard`, `Gbtn`, 9 unused style groups, and about 4 MB of images nothing used. (R)
- The same helper copied into three pages; `useSafeAuth` could never do its job, because Clerk's provider fails first. (C)
- "Unpaid" had no badge style and looked like a draft. "Pending" was styled but didn't exist. (C)
- A quantity of 0 was shown as 1 but charged as 0. (R)
- The browser tab was called "frontend", and the only README was Vite's template. `TECH_STACK.md` claimed JWT checks that weren't there and listed what the author still had to learn. (C)
- Lint: 17 errors. No tests. No CI. (R)

## Size, before and after

| | Version 1 | Now |
|---|---|---|
| Application code | 7,127 lines | about 3,300 lines, with more features |
| Main JavaScript bundle (gzip) | 256 KB, everything at once | 100 KB, then each page as needed |
| Tests | 0 | 115, plus 2 browser journeys |

## What was checked, and what wasn't

**Checked:** type check, lint, 115 tests on Node 22 and 24, the browser journey in Chrome, `vercel build`, and the built function and pages served locally and passing all 17 deployment checks.

**Not checked:**
- **Real MongoDB.** It couldn't be downloaded where this was built. API tests ran on a MongoDB-compatible server (FerretDB with DocumentDB on Postgres), with a small adapter for how it reports duplicate keys and deadlocks. The simultaneous-issue test sometimes failed there on that server's own deadlock errors; no duplicate or missing number was seen. The CI workflow runs all of it on real MongoDB: **look at your first CI run.**
- **A live Vercel deployment, real Clerk sign-in, and real Gemini replies.** No keys were used. Token checks were tested with real signed tokens made for the test.
- **UPI, WhatsApp and Tally** on real devices and software.
- **GST rules** were taken from published sources, not reviewed by an accountant.
