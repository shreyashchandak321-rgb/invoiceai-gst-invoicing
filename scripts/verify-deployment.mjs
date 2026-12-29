// Checks a live deployment from the outside.
//   node scripts/verify-deployment.mjs https://your-app.vercel.app
// Optional: SESSION_TOKEN=<token> also checks signed-in reads (docs/DEPLOYMENT.md says how to get one).
// It only reads. It never creates or changes data.
const base = (process.argv[2] ?? "").replace(/\/+$/, "");
if (!/^https?:\/\//.test(base)) {
  console.error("Usage: node scripts/verify-deployment.mjs https://your-app.vercel.app");
  process.exit(2);
}
let failed = 0;
async function check(name, path, expect, init = {}) {
  let problem;
  try {
    const res = await fetch(base + path, { redirect: "manual", signal: AbortSignal.timeout(30_000), ...init });
    const text = await res.text();
    let json;
    try { json = JSON.parse(text); } catch { /* not JSON */ }
    problem = expect({ status: res.status, headers: res.headers, text, json });
  } catch (err) {
    problem = `no answer (${err.name})`;
  }
  if (problem) failed++;
  console.log(`${problem ? "FAIL" : "ok  "}  ${name}${problem ? `\n        ${problem}` : ""}`);
}
const status = (want) => (r) => (r.status === want ? "" : `expected ${want}, got ${r.status}: ${r.text.slice(0, 160)}`);
const apiError = (want, code) => (r) => status(want)(r) || (r.json?.error?.code === code ? "" : `expected error code "${code}", got: ${r.text.slice(0, 160)}`);
const isApp = (r) => status(200)(r) || (r.text.includes('id="root"') ? "" : "this isn't the app's page");

console.log(`Checking ${base}\n`);
await check("API is up", "/api/health", (r) => status(200)(r) || (r.json?.status === "ok" ? "" : "unexpected body"));
await check("Database is reachable", "/api/ready", (r) => {
  if (r.status === 200) console.log(`        ai: ${r.json?.ai}, cron: ${r.json?.cron}`);
  return status(200)(r) && `${status(200)(r)}\n        Check MONGODB_URI and Atlas > Network Access.`;
});
await check("App loads", "/", isApp);
await check("Refreshing a deep link works", "/invoices/new", isApp);
await check("Client page loads", "/i/not-a-real-link", isApp);
await check("Unknown client link gives 404", "/api/public/invoices/not-a-real-link", apiError(404, "not_found"));
for (const p of ["/api/profile", "/api/invoices", "/api/dashboard", "/api/recurring", "/api/reports/gst?month=2026-12"]) {
  await check(`${p} refuses strangers`, p, apiError(401, "unauthenticated"));
}
await check("A forged token is refused", "/api/invoices", apiError(401, "unauthenticated"), { headers: { authorization: "Bearer forged.token.value" } });
await check("AI refuses strangers", "/api/ai/draft", apiError(401, "unauthenticated"), { method: "POST", headers: { "content-type": "application/json" }, body: '{"prompt":"hello there"}' });
await check("Cron refuses strangers", "/api/cron/recurring", apiError(401, "unauthenticated"));
await check("Bad JSON gives 400, not 500", "/api/invoices", apiError(400, "bad_request"), { method: "POST", headers: { "content-type": "application/json" }, body: "{bad" });
await check("Security headers are set", "/api/health", (r) => (r.headers.get("x-content-type-options") === "nosniff" && !r.headers.get("x-powered-by") ? "" : "missing nosniff, or x-powered-by is exposed"));
await check("Other sites can't read the API", "/api/health", (r) => (r.headers.get("access-control-allow-origin") ? "an Access-Control-Allow-Origin header is set" : ""), { headers: { origin: "https://evil.example" } });

if (process.env.SESSION_TOKEN) {
  const signedIn = { headers: { authorization: `Bearer ${process.env.SESSION_TOKEN}` } };
  console.log("");
  await check("Signed in: profile", "/api/profile", status(200), signedIn);
  await check("Signed in: invoices", "/api/invoices", (r) => status(200)(r) || (Array.isArray(r.json?.items) ? "" : "no items list"), signedIn);
  await check("Signed in: dashboard", "/api/dashboard", (r) => status(200)(r) || (Array.isArray(r.json?.months) ? "" : "no months"), signedIn);
  await check("Signed in: IRN is honestly not connected", "/api/invoices/000000000000000000000000/compliance/einvoice", status(404), { ...signedIn, method: "POST" });
} else console.log("\nSkipped signed-in checks (no SESSION_TOKEN).");

console.log(failed ? `\n${failed} check(s) failed.` : "\nAll checks passed.");
process.exit(failed ? 1 : 0);
