/** Shrinks to at most 600px and re-encodes, which also strips location data from photos. */
export async function shrinkImage(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error("That file isn't a picture we can read. Use PNG or JPEG");
  });
  const scale = Math.min(1, 600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const encode = (type: string, quality?: number) =>
    new Promise<Blob>((ok, fail) => canvas.toBlob((b) => (b ? ok(b) : fail(new Error("Couldn't process that picture"))), type, quality));
  // PNG keeps transparency for logos and stamps; fall back to JPEG when it would be too big.
  const png = await encode("image/png");
  return png.size <= 280 * 1024 ? png : encode("image/jpeg", 0.8);
}
