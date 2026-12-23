import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync, statSync } from "node:fs";
const digest = (data) => createHash("sha256").update(data).digest("base64");
const files = readdirSync("dist", { recursive: true })
  .filter((path) => statSync("dist/" + path).isFile() && path !== "sw.js")
  .sort()
  .map((file) => [
    file.replaceAll("\\", "/"),
    digest(readFileSync("dist/" + file)),
  ]);
for (const code of ["eng", "fra", "ara", "osd"])
  if (!files.some(([file]) => file === "ocr/" + code + ".traineddata"))
    throw Error("Run npm run resources:prepare before building.");
const worker = readFileSync("sw.js", "utf8");
const data = JSON.stringify(files);
writeFileSync(
  "dist/sw.js",
  "const files=" +
    data +
    ",version=" +
    JSON.stringify(digest(worker + data)) +
    ";\n" +
    worker,
);
