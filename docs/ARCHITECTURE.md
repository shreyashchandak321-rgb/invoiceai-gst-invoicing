# Architecture

```mermaid
flowchart LR
  B[Browser: React] -->|Clerk token| F[Vercel Function: Express]
  C[Client with a link] -->|random link id, rate limited| F
  K[Vercel Cron, daily] -->|CRON_SECRET| F
  F --> M[(MongoDB Atlas)]
  F -->|note text only| G[Gemini]
  B -.->|opens| W[WhatsApp / UPI app]
```

A request passes through: request id and log > sign-in check > database connection > zod validation > service > response. Errors all end in one handler, so every failure has the same shape and never includes internal details.

## Decisions

**Money is an integer number of paise; quantity is an integer number of thousandths.** Multiplication uses BigInt and rounds half up once per line. CGST and SGST are each rounded, so they are always equal. A test runs thousands of awkward amounts and checks that lines, tax and total agree.

**One tax calculator, run twice.** `shared/gst.ts` gives the live preview in the browser and the stored amounts on the server. The API refuses totals sent by a client.

**Numbers are given at issue, without a counter.** Rule 46 of the CGST Rules wants a consecutive serial number of at most 16 characters, unique in a financial year. (Version 1 made random 17-character ones.) A counter document would skip a number whenever the save after it failed. Instead: read the highest number, try to write the next one, and let the unique index on `(owner, number)` reject the loser of a race, who retries. Cost: heavy contention for one business means retries, which is fine for people clicking a button and wrong for bulk imports.

**Drafts can change; issued invoices can't.** Issuing copies the seller's details and image ids into the invoice, so next year's address change doesn't rewrite this year's documents. Corrections are cancel and copy. Credit notes are on the roadmap.

**Status is derived.** Stored: `draft / issued / cancelled`, due date, paid, balance. "Overdue" is a comparison with today in India, so no job has to flip it.

**Payments are one atomic update.** The conditions (issued, enough balance, request id not seen) are in the filter. Two tabs can't overpay an invoice, and a double click records one payment. No transaction is needed because it is one document.

**The AI proposes; code decides.** Gemini must return JSON matching a schema. Then the server checks that every price and quantity appears in the user's note (it understands `45k` and `1.2 lakh`), drops emails, phones and GSTINs that aren't there, and works out due dates itself. Instructions hidden in a note can at worst produce a wrong draft on the user's own screen. Limits: 2,000 characters, 20 a day per user, 20 seconds, one retry.

**Client links are long random ids, stored as they are.** Hashing them would protect nothing: whoever can read the database can already read the invoice. The public response is a hand-written list of fields, so a new private field doesn't leak by default. Links can be turned off, aren't indexed, and don't appear in logs.

**Sessions are bearer tokens, not cookies,** so another site can't make a signed-in request. The page and API share an address, so CORS stays off.

**Schedules make drafts, idempotently.** Each draft carries a unique `schedule:date` key. A repeated or crashed run can't make a second one. A person issues it.

## Left out on purpose

- **Redis and queues.** Rate limits live in MongoDB with automatic expiry. The one background job is short and safe to rerun. Add a queue when there are emails to send or more than about 200 schedules due in a day (the current cap per run).
- **Caching.** Queries are indexed and per user. Measure first.
- **A strict script policy (CSP).** The current one blocks framing. Limiting scripts needs a list of Clerk's domains for your instance: worth doing once the domain is final.
- **A rate limit on every signed-in route.** Only the AI and public routes have one.
