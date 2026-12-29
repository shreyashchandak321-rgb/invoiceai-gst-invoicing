import mongoose from "mongoose";

mongoose.set("strictQuery", "throw");
// Fail fast instead of queueing queries while disconnected.
mongoose.set("bufferCommands", false);

let connecting: Promise<unknown> | null = null;

/** One cached connection per warm function instance; a failed attempt is not cached. */
export async function connectDB(uri: string): Promise<void> {
  if (mongoose.connection.readyState === 1) return;
  connecting ??= (async () => {
    await mongoose.connect(uri, { maxPoolSize: 5, serverSelectionTimeoutMS: 5000, autoIndex: false });
    // The unique indexes are part of correctness (numbering, idempotency), so wait for them.
    await Promise.all(Object.values(mongoose.models).map((m) => m.createIndexes()));
  })().finally(() => {
    connecting = null;
  });
  await connecting;
}

export function isDuplicateKey(err: unknown): boolean {
  return typeof err === "object" && err !== null && "code" in err && err.code === 11000;
}
