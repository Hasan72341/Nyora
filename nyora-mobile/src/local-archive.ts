import { unzipSync } from "fflate";
const image = /\.(jpe?g|png|webp|gif|avif|bmp)$/i;
export function readComicArchive(
  input: Uint8Array,
  options: { maxBytes?: number; maxPages?: number } = {},
): Array<{ name: string; bytes: Uint8Array }> {
  const max = options.maxBytes ?? 256 * 1024 * 1024,
    maxPages = options.maxPages ?? 1000;
  let total = 0,
    count = 0;
  if (input.byteLength > 128 * 1024 * 1024)
    throw Error("This archive is too large (128 MB limit).");
  const files = unzipSync(input, {
    filter: (entry) => {
      const name = entry.name.replace(/\\/g, "/");
      if (
        name.startsWith("/") ||
        /^[A-Za-z]:/.test(name) ||
        name.split("/").some((p) => p === "..")
      )
        throw Error("This archive contains an unsafe path.");
      if (!image.test(name) || name.startsWith("__MACOSX/")) return false;
      total += entry.originalSize;
      count++;
      if (
        entry.originalSize > 25 * 1024 * 1024 ||
        total > max ||
        count > maxPages
      )
        throw Error("This archive exceeds the image size or page limit.");
      return true;
    },
  });
  const entries = Object.entries(files)
    .map(([name, bytes]) => ({ name, bytes }))
    .sort((a, b) =>
      a.name.localeCompare(b.name, undefined, {
        numeric: true,
        sensitivity: "base",
      }),
    );
  if (!entries.length)
    throw Error("No supported images were found in this comic.");
  return entries;
}
