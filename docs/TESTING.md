# Test plan

| Layer | Runs | Covers |
|---|---|---|
| Unit, 38 tests | `npm test -- --project unit` | Money, GST, GSTIN check digit, India dates, UPI and WhatsApp links, AI guardrails, eval scoring |
| API, 70 tests | `npm test -- --project api` | Every route group against a real database: sign-in (with real signed tokens), data separation, validation, numbering races, payments, sharing, recurring, reports, uploads, error codes |
| Frontend, 7 tests | `npm test -- --project web` | Typing decimals, form errors, one AI call, token on every request, Hindi reminder, client page |
| Browser, 2 tests | `npm run test:e2e` | Profile > AI draft > issue > PDF > share > client page > payment + TDS > reports > recurring; and every page at phone width |
| AI evals, 10 cases | `npm run eval` | The real model on English, Hindi, Hinglish, lakh, foreign currency and a prompt injection. Passes at 9 of 10 |
| Live site, 17 checks | `npm run verify -- <url>` | The deployed site from outside |

In browser tests Clerk is replaced by `e2e/clerk-stub.tsx` and Gemini by a fixed reply. The stub is only used by `vite --mode e2e`. The server has no switch that turns sign-in off.

## Version 1 bugs that now have a test

| Bug | Test |
|---|---|
| Anyone was `dev_user` | `auth.test.ts`: signing in is required; one customer can't reach another's data |
| Marking an invoice paid set its total to 0 | `invoices.test.ts`: payments |
| Typing 99.50 gave 9950 | `app.test.tsx`: lets you type decimals |
| Saving called a route that didn't exist | same test, checks the address; and the browser journey |
| Tax, notes and signatory dropped from the profile | `features.test.ts`: saves every field |
| A blocked AI reply came back as an invoice | `ai.test.ts`: rejects a bad reply |
| "$500" became ₹500 | `ai.test.ts`: keeps the currency |
| Random 17-character numbers | `invoices.test.ts`: issuing |

## Not covered by automated tests

Check by hand: real Clerk sign-up, a real UPI scan, WhatsApp on a phone, importing the XML into TallyPrime, and installing the PWA on Android and iOS.
