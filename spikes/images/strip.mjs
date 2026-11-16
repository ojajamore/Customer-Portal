// Spike 5 — what the real upload path will do to every shopper photo:
// auto-orient, bound the long edge, strip all metadata, re-encode to WebP.
// HEIC is decoded with a WASM fallback because sharp's prebuilt libvips
// ships HEVC out of the box on Windows (see RESULTS.md, Spike 5).
// Run: node strip.mjs
import sharp from "sharp";
import convert from "heic-convert";
import { readdir, mkdir, stat, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const SRC = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(SRC, "out");
const MAX_EDGE = 2000;
const QUALITY = 80;

const hasExifMarker = (buffer) => buffer.includes(Buffer.from("Exif\0\0", "latin1"));
const hasGpsText = (buffer) => buffer.includes(Buffer.from("GPS", "latin1"));

await mkdir(OUT, { recursive: true });

const files = (await readdir(SRC, { withFileTypes: true }))
  .filter((entry) => entry.isFile() && /\.(jpe?g|png|webp|heic|heif)$/i.test(entry.name))
  .map((entry) => entry.name)
  .sort();

if (!files.length) {
  console.error("No input images found.");
  process.exit(1);
}

async function openImage(inPath) {
  const isHeic = /\.(heic|heif)$/i.test(inPath);
  if (!isHeic) {
    try {
      await sharp(inPath).metadata();
      return { input: inPath, via: "sharp" };
    } catch (error) {
      if (!/heif|heic|HEVC/i.test(error.message)) throw error;
    }
  }
  const buffer = await convert({ buffer: await readFile(inPath), format: "JPEG", quality: 0.92 });
  return { input: buffer, via: "wasm" };
}

const rows = [];
const failures = [];

for (const file of files) {
  const inPath = path.join(SRC, file);
  const outPath = path.join(OUT, `${path.parse(file).name}.webp`);

  const started = Date.now();
  const { input, via } = await openImage(inPath);
  const before = await sharp(input).metadata();

  await sharp(input)
    .rotate()
    .resize({ width: MAX_EDGE, height: MAX_EDGE, fit: "inside", withoutEnlargement: true })
    .webp({ quality: QUALITY })
    .toFile(outPath);
  const elapsed = Date.now() - started;

  const after = await sharp(outPath).metadata();
  const afterBytes = await stat(outPath);
  const beforeBytes = await stat(inPath);
  const raw = await sharp(outPath).toBuffer();

  const checks = {
    "long edge <= 2000": Math.max(after.width, after.height) <= MAX_EDGE,
    "no EXIF block": after.exif === undefined && !hasExifMarker(raw),
    "no GPS text": !hasGpsText(raw),
    "no orientation tag": after.orientation === undefined,
    "output is webp": after.format === "webp",
  };
  for (const [name, ok] of Object.entries(checks)) {
    if (!ok) failures.push(`${file}: ${name}`);
  }

  rows.push({
    file: file.length > 26 ? `${file.slice(0, 23)}...` : file,
    via,
    ms: elapsed,
    inKB: Math.round(beforeBytes.size / 1024),
    outKB: Math.round(afterBytes.size / 1024),
    saved: `${Math.round((1 - afterBytes.size / beforeBytes.size) * 100)}%`,
    inShape: `${before.width}x${before.height}${before.orientation ? ` o${before.orientation}` : ""}`,
    outShape: `${after.width}x${after.height}`,
    exifOut: after.exif ? after.exif.length : 0,
  });
}

console.table(rows);

const totalIn = rows.reduce((sum, row) => sum + row.inKB, 0);
const totalOut = rows.reduce((sum, row) => sum + row.outKB, 0);
console.log(
  `Total ${totalIn} KB -> ${totalOut} KB (${Math.round((1 - totalOut / totalIn) * 100)}% smaller), ` +
    `${rows.length} images, output in spikes/images/out/`,
);

if (failures.length) {
  console.error(`\nFAILED checks:\n  ${failures.join("\n  ")}`);
  process.exit(1);
}
console.log("All checks passed: metadata gone, orientation applied, WebP q80.");
