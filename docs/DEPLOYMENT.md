# Deploy to Vercel and MongoDB Atlas

One Vercel project serves both the website and the API. There is no Render service and no CORS to set up.

## Environment variables

Enter these in **Vercel > your project > Settings > Environment Variables**. Never put values in a file you commit.

| Name | Where the value comes from | Needed? |
|---|---|---|
| `MONGODB_URI` | MongoDB Atlas > Connect > Drivers | Required |
| `CLERK_SECRET_KEY` | Clerk > API keys | Required |
| `VITE_CLERK_PUBLISHABLE_KEY` | Clerk > API keys | Required. Public by design. Read when the site is **built**, so redeploy after changing it |
| `APP_ORIGIN` | Your site's address, such as `https://your-app.vercel.app`, with no slash at the end | Required |
| `CRON_SECRET` | You make it: `openssl rand -hex 32` | For recurring invoices |
| `GEMINI_API_KEY` | Google AI Studio > API keys | For AI drafting |
| `CLERK_JWT_KEY` | Clerk > API keys > JWT public key | Optional. Checks sign-ins without a network call |
| `GEMINI_MODEL` | Default `gemini-3.5-flash-lite` | Optional |
| `GEMINI_FALLBACK_MODEL` | Default `gemini-3.8-flash`. Used when the primary model returns 500, 503 or 404, or times out | Optional |
| `AI_DAILY_LIMIT` | AI drafts per user per day. Default `20` | Optional |
| `AI_TIMEOUT_MS` | Timeout per AI model attempt in ms. Default `9000`, so primary + fallback fits the function limit | Optional |
| `LOG_LEVEL` | Default `info` | Optional |

Use separate databases and Clerk keys for Preview and Production.

## Steps

**1. Rotate first.** If you are moving from version 1, its database password, Clerk secret and Gemini key were in `DEPLOYMENT.md`. Make new ones (see "Leaked keys" below) and use only those here.

**2. MongoDB Atlas.**
1. Create a cluster. Mumbai (`ap-south-1`) matches the Vercel region set in `vercel.json`.
2. Database Access: add a user with **Read and write to a single database**, not Atlas admin.
3. Network Access: Vercel's Hobby plan has no fixed address, so you have to allow `0.0.0.0/0`. That leaves the password as the only lock, so make it long and random.
4. Copy the connection string and put a database name before the `?`: `...mongodb.net/invoiceai?...`. Use a **new** name. Version 1 data doesn't fit the new structure.

The app creates its own indexes the first time it connects.

**3. Clerk.** Create an application and choose the sign-in methods. Development keys work for a demo. For real users, create a Production instance, which needs your own domain.

**4. Gemini (optional).** Create a key in Google AI Studio. Client names in notes go to Google, so read the data terms of the tier you use.

**5. Vercel.**
1. Push the code to GitHub, then **Add New > Project** and import it.
2. Leave **Root Directory** as the top of the repo. `vercel.json` sets the rest.
3. Add the variables, then deploy.
4. Set `APP_ORIGIN` to the address you were given, then redeploy. Until it is right, every signed-in request gets 401.

## Check the deployment

### Automatic

```bash
npm run verify -- https://your-app.vercel.app
```

It makes 17 read-only checks and prints `ok` or `FAIL` for each.

To include signed-in checks, sign in on the site, open the browser console and run `await window.Clerk.session.getToken()`. The token lasts about a minute:

```bash
SESSION_TOKEN='paste-here' npm run verify -- https://your-app.vercel.app
```

### By hand

```bash
B=https://your-app.vercel.app
curl -i $B/api/health
curl -i $B/api/ready
curl -i $B/api/invoices
curl -i -H "Authorization: Bearer fake" $B/api/invoices
curl -i $B/api/cron/recurring
curl -i -H "Authorization: Bearer $CRON_SECRET" $B/api/cron/recurring
curl -i $B/api/public/invoices/nope
```

| Request | Expect |
|---|---|
| `/api/health` | 200 `{"status":"ok"}` |
| `/api/ready` | 200 with `"database":"ok"`, and `"ai"` and `"cron"` as `configured` if you set those keys |
| `/api/invoices` with no token, or a fake one | 401 with `"code":"unauthenticated"` |
| `/api/cron/recurring` without the secret | 401 |
| `/api/cron/recurring` with it | 200 `{"schedules":0,"created":0,"failed":0}` |
| `/api/public/invoices/nope` | 404 with `"code":"not_found"` |

Then in the browser:

1. Sign up, fill in the business profile, upload a logo. Refresh: it's still there.
2. New invoice: type a price of `99.50`. It stays `99.50`.
3. Try an AI note. Check the warnings, then save.
4. Issue it. The number is `INV/26-27/0001` (for the current financial year).
5. Download the PDF. `₹` shows correctly. **Scan the QR code with your own UPI app and check the name and amount before giving it to anyone.**
6. Share: open the WhatsApp link, then the client link in a private window. Switch to Hindi.
7. Record a part payment, then the rest as TDS. The status becomes Paid.
8. Sign up as a second user. They must see no invoices. Paste the first user's invoice address: "Invoice not found".
9. Add a recurring schedule starting today. A draft appears at once. Tomorrow, look for `recurring run` in Vercel > Logs.

### If something fails

| You see | Likely cause |
|---|---|
| Every signed-in request is 401 | `APP_ORIGIN` doesn't match the address exactly, or the Clerk secret and publishable key are from different apps |
| `/api/ready` is 503 | Wrong `MONGODB_URI`, or Atlas > Network Access |
| `/api/health` is 500 | A required variable is missing. Vercel > Logs names it |
| "Setup needed" on the page | `VITE_CLERK_PUBLISHABLE_KEY` was missing when the site was built. Add it and redeploy |
| AI says it isn't responding | Check the key, `GEMINI_MODEL` and `GEMINI_FALLBACK_MODEL`. Google retires models; the log lines `ai model fallback` and `ai provider failed` have the status |

Every error includes a `requestId`. Search for it in Vercel > Logs.

## Leaked keys

Deleting a key from a file doesn't help: it stays in Git history and in any copy. In this order:

1. **Replace the keys.** Atlas: Database Access > Edit > new password, or better, delete that user and make a new one. Clerk: API keys > add a secret key, then delete the old one. Gemini: delete the key and create another.
2. **Look for misuse.** Atlas access history, Clerk user list, Google Cloud billing.
3. **Clean the history.** Back up first. Everyone with a clone has to clone again afterwards.
   ```bash
   pip install git-filter-repo
   git filter-repo --invert-paths --path DEPLOYMENT.md
   git push --force --all && git push --force --tags
   ```
   GitHub can keep old commits reachable by their id, so contact GitHub Support if that matters. Starting a new repository is simpler for a small project.
4. **Stop it happening again.** GitHub > Settings > Code security: turn on secret scanning and push protection. CI already runs `npm run check:secrets`.

## Limits to know about

- Vercel Hobby runs cron jobs once a day, at some point within the chosen hour. Here that is about 1:30 to 2:30 am India time.
- Vercel Hobby is for non-commercial use. Check its terms before you charge anyone.
