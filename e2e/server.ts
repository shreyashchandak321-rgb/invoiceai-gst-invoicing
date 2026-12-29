/** The real API with two stand-ins: a fake token check and a canned AI reply. For browser tests only. */
import { createApp } from "../backend/app.js";
import { connectDB } from "../backend/lib/db.js";

let uri = process.env.TEST_MONGODB_URI;
if (!uri) {
  const { MongoMemoryServer } = await import("mongodb-memory-server-core");
  uri = (await MongoMemoryServer.create()).getUri("invoice_e2e");
}
const run = Date.now();
const reply = JSON.stringify({
  clientName: "Acme Pvt Ltd", clientEmail: "", clientPhone: "", clientAddress: "", clientGstin: "", currency: "INR", issueDate: "", dueDate: "", dueInDays: 15,
  gstRate: -1, priceIncludesTax: false, notes: "",
  items: [{ description: "Website design", quantity: "1", unitPrice: "45000" }, { description: "Hosting", quantity: "1", unitPrice: "6000" }],
});
createApp({
  env: { CRON_SECRET: "e2e", AI_DAILY_LIMIT: 1000 },
  // A fresh account each time the server starts, so reruns don't see old data.
  verifyToken: async (t) => { if (t !== "user:e2e") throw new Error("bad token"); return `e2e-${run}`; },
  generate: async () => reply,
  connect: () => connectDB(uri),
}).listen(4000, () => console.log("e2e API ready"));
