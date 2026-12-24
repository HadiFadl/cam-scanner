import { existsSync } from "node:fs";
import { writeFileSync, readFileSync, copyFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
const dest = "public/ocr";
const data = process.env.TESSDATA_PREFIX;
const fetchPacks = process.argv.includes("--fetch");
if (!data && !fetchPacks)
  throw Error("Set TESSDATA_PREFIX to the approved local tessdata directory.");
mkdirSync(dest, { recursive: true });
const sums = readFileSync("../desktop/checksums.txt", "utf8");
for (const lang of ["eng", "ara", "fra", "osd"]) {
  const name = lang + ".traineddata";
  let bytes;
  if (fetchPacks) {
    const response = await fetch(
      "https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/87416418657359cb625c412a48b6e1d6d41c29bd/" +
        name,
    );
    if (!response.ok) throw Error("Model unavailable");
    bytes = new Uint8Array(await response.arrayBuffer());
  } else bytes = readFileSync(join(data, name));
  const hash = createHash("sha256").update(bytes).digest("hex");
  if (!sums.split(/\r?\n/).includes(hash + "  " + name))
    throw Error("Unexpected language file " + name);
  writeFileSync(join(dest, name), bytes);
}
copyFileSync(
  "node_modules/tesseract.js/dist/worker.min.js",
  dest + "/worker.min.js",
);
copyFileSync(
  "node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js",
  dest + "/tesseract-core-lstm.wasm.js",
);
const lock = JSON.parse(readFileSync("package-lock.json", "utf8"));
const notices = [
  "SmartScan",
  readFileSync("../LICENSE", "utf8"),
  "Official tessdata_fast packs (Apache-2.0)",
  readFileSync("../desktop/Apache-2.0.txt", "utf8"),
];
for (const [path, entry] of Object.entries(lock.packages)) {
  if (!path || entry.dev || entry.optional) continue;
  notices.push(path + " " + entry.version + " " + entry.license);
  for (const file of [
    "LICENSE",
    "LICENSE.md",
    "LICENSE.txt",
    "NOTICE",
    "COPYING",
  ]) {
    const name = join(path, file);
    if (existsSync(name)) notices.push(readFileSync(name, "utf8"));
  }
}
writeFileSync("public/ocr/notices.txt", notices.join("\n\n"));

for (const name of ["LICENSE.md", "THIRD_PARTY_NOTICES.md"])
  copyFileSync(
    "node_modules/@hyzyla/pdfium/" + name,
    "public/ocr/PDFium-" + name,
  );
copyFileSync(
  "node_modules/tesseract.js-core/tesseract-core.wasm.js",
  dest + "/tesseract-core.wasm.js",
);
