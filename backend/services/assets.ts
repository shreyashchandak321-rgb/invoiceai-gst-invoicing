import { createHash } from "node:crypto";
import type { AssetKind, AssetUrls } from "../../shared/types.js";
import { HttpError } from "../lib/errors.js";
import { Asset } from "../models/index.js";

export const MAX_IMAGE_BYTES = 300 * 1024;

/** Goes by the file's first bytes. The name and Content-Type come from the sender and prove nothing. */
export function sniffImage(b: Buffer): "image/png" | "image/jpeg" | null {
  if (b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  return null;
}

/** Stored under its hash and never changed, so a new logo doesn't alter invoices already issued. */
export async function storeAsset(owner: string, image: Buffer): Promise<string> {
  const mime = sniffImage(image);
  if (!mime) throw new HttpError(415, "invalid_image", "Upload a PNG or JPEG image");
  const sha256 = createHash("sha256").update(image).digest("hex");
  await Asset.updateOne({ owner, sha256 }, { $setOnInsert: { mime, base64: image.toString("base64") } }, { upsert: true });
  return sha256;
}

export async function assetUrls(owner: string, ids: Partial<Record<AssetKind, string>> | null | undefined): Promise<AssetUrls> {
  const wanted = Object.entries(ids ?? {}).filter((e): e is [AssetKind, string] => typeof e[1] === "string" && e[1] !== "");
  if (!wanted.length) return {};
  const rows = await Asset.find({ owner, sha256: { $in: wanted.map(([, id]) => id) } }).lean();
  const byId = new Map(rows.map((r) => [r.sha256, `data:${r.mime};base64,${r.base64}`]));
  return Object.fromEntries(wanted.flatMap(([kind, id]) => (byId.has(id) ? [[kind, byId.get(id)]] : [])));
}
