import type { Recognition } from "./ocr";
import { modes, type Mode } from "./tone";
import { vision, valid, type Corners } from "./vision";
import Dexie, { type Table } from "dexie";
import { imageSize } from "image-size";
export type Page = {
  id: string;
  source: Blob;
  index: number;
  rotation: number;
  skew?: number;
  ocr?: Recognition;
  mode?: Mode;
  corners?: Corners;
  refineEdges?: boolean;
};
export type Doc = { id: string; name: string; updated: number; pages: Page[] };
type StoredSource = Blob | { bytes: ArrayBuffer; type: string };
type StoredDoc = Omit<Doc, "pages"> & {
  pages: (Omit<Page, "source"> & { source: StoredSource })[];
};
function unpack(doc: StoredDoc): Doc {
  const blobs = new Map<StoredSource, Blob>();
  return {
    ...doc,
    pages: doc.pages.map((p) => {
      const source = p.source;
      if (!blobs.has(source))
        blobs.set(
          source,
          source instanceof Blob
            ? source
            : new Blob([source.bytes], { type: source.type }),
        );
      return { ...p, source: blobs.get(source)! };
    }),
  };
}
async function encodeSources(doc: Doc): Promise<StoredDoc> {
  const unique = new Map<Blob, StoredSource>();
  for (const { source } of doc.pages)
    if (!unique.has(source))
      unique.set(source, {
        type: source.type,
        bytes: await source.arrayBuffer(),
      });
  return {
    ...doc,
    pages: doc.pages.map((p) => ({ ...p, source: unique.get(p.source)! })),
  };
}
let byteStorage = false;
const db = new Dexie("smartscan-web-v1") as Dexie & {
  docs: Table<StoredDoc, string>;
};
db.version(1).stores({ docs: "id,updated" });
const transient = new Map<string, Doc>();
let temporary = false;
export let sessionEpoch = 0;
export function setTemporary(enabled: boolean) {
  sessionEpoch++;
  temporary = enabled;
  if (!enabled) transient.clear();
}
export const list = async () =>
  temporary
    ? Array.from(transient.values()).sort((a, b) => b.updated - a.updated)
    : (await db.docs.orderBy("updated").reverse().toArray()).map(unpack);
export async function save(doc: Doc, remove = false) {
  if (temporary) {
    if (remove) {
      transient.delete(doc.id);
      return;
    }
    const next = { ...doc, updated: Math.max(Date.now(), doc.updated + 1) };
    transient.set(doc.id, next);
    return next;
  }
  const epoch = sessionEpoch;
  const write = (stored: StoredDoc) => {
    if (sessionEpoch !== epoch) throw Error("Library changed.");
    return db.transaction("rw", db.docs, async () => {
      const old = await db.docs.get(doc.id);
      if ((old?.updated ?? 0) !== doc.updated)
        throw Error("Document changed in another tab. Reload before editing.");
      if (remove) {
        await db.docs.delete(doc.id);
        return;
      }
      const next = { ...doc, updated: Math.max(Date.now(), doc.updated + 1) };
      await db.docs.put({ ...stored, updated: next.updated });
      return next;
    });
  };
  if (remove) return write(doc);
  if (byteStorage) return write(await encodeSources(doc));
  try {
    return await write(doc);
  } catch (e) {
    // Private WebKit profiles can reject Blob values. Retry once in a new
    // transaction with structured-cloneable buffers, keeping the revision guard.
    if (
      !(e instanceof Error) ||
      ![
        "UnknownError",
        "DataCloneError",
        "AbortError",
        "DataError",
        "InvalidStateError",
      ].includes(e.name)
    )
      throw e;
    const saved = await write(await encodeSources(doc));
    byteStorage = true;
    return saved;
  }
}
export const clear = async () =>
  temporary ? transient.clear() : db.docs.clear();
export const maxDocumentPages = 50;
export const maxDocumentBytes = 100 * 1024 ** 2;
export function limits(count: number, bytes: number) {
  if (count > maxDocumentPages || bytes > maxDocumentBytes)
    throw Error("Limit of 50 pages and 100 MB per document.");
}
function alternate(source: Blob, index?: number, edge?: number) {
  return new Promise<{ count: number; image: ImageData; scans: number[] }>(
    (resolve, reject) => {
      const worker = new Worker(
        new URL("./pdfium.worker.ts", import.meta.url),
        {
          type: "module",
        },
      );
      function stop() {
        clearTimeout(timer);
        worker.terminate();
      }
      function fail() {
        stop();
        reject(
          Error(
            "Both PDF readers failed. Check that the PDF opens without a password and that WebAssembly is enabled.",
          ),
        );
      }
      const timer = setTimeout(fail, 45000);
      worker.onerror = fail;
      worker.onmessage = ({ data }) => {
        stop();
        if (data) resolve(data);
        else fail();
      };
      worker.postMessage({ source, index, edge });
    },
  );
}
export async function scanIndices(source: Blob) {
  const { PDFDocument, PDFName } = await import("pdf-lib");
  const { simple } = await import("./pdfPolicy");
  const document = await PDFDocument.load(await source.arrayBuffer());
  if (!simple(document)) return new Set<number>();
  const { scans } = await alternate(source, -1);
  return new Set(
    scans.filter((i) => {
      const page = document.getPage(i);
      return !page.node.Annots()?.size() && !page.node.has(PDFName.of("AA"));
    }),
  );
}
export async function pdf(blob: Blob) {
  const lib = await import("pdfjs-dist");
  lib.GlobalWorkerOptions.workerSrc = (
    await import("pdfjs-dist/build/pdf.worker.min.mjs?url")
  ).default;
  const task = lib.getDocument({
    data: new Uint8Array(await blob.arrayBuffer()),
    maxImageSize: 20000000,
    enableXfa: false,
    useWasm: false,
  });
  return task;
}
export async function read(files: File[], existing: Page[] = []) {
  const pages = [...existing];
  let bytes = Array.from(new Set(pages.map((p) => p.source))).reduce(
    (n, b) => n + b.size,
    0,
  );
  limits(files.length + pages.length, bytes);
  for (const file of files) {
    if (!file.size || file.size > 50 * 1024 ** 2)
      throw Error("Choose a file between 1 byte and 50 MB.");
    bytes += file.size;
    limits(pages.length + 1, bytes);
    const head = new Uint8Array(await file.slice(0, 512 * 1024).arrayBuffer());
    const isPdf = String.fromCharCode(...head.slice(0, 5)) === "%PDF-";
    let count = 1,
      type = "application/pdf";
    if (isPdf) {
      try {
        const task = await pdf(file);
        try {
          count = (await task.promise).numPages;
          if (!count) throw Error("Empty PDF");
        } finally {
          await task.destroy();
        }
      } catch {
        count = (await alternate(file)).count;
        if (!count) throw Error("Empty PDF");
      }
    } else {
      const dim = imageSize(head);
      if (
        !dim.type ||
        !["jpg", "png", "webp"].includes(dim.type) ||
        !dim.width ||
        !dim.height ||
        dim.width * dim.height > 20000000 ||
        Math.max(dim.width, dim.height) > 16384
      )
        throw Error("Use JPEG, PNG or WebP up to 20 megapixels.");
      type = "image/" + (dim.type === "jpg" ? "jpeg" : dim.type);
      const check = await createImageBitmap(file);
      check.close();
    }
    limits(pages.length + count, bytes);
    const source = file.slice(0, file.size, type);
    for (let index = 0; index < count; index++)
      pages.push({ id: crypto.randomUUID(), source, index, rotation: 0 });
  }
  return pages;
}
export async function raster(p: Page, edge = 1500) {
  const canvas = document.createElement("canvas");
  if (p.source.type === "application/pdf") {
    try {
      const task = await pdf(p.source);
      try {
        const page = await (await task.promise).getPage(p.index + 1);
        const v = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({
          scale: edge / Math.max(v.width, v.height),
        });
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        await page.render({ canvas, viewport }).promise;
      } finally {
        await task.destroy();
      }
    } catch {
      const { image } = await alternate(p.source, p.index, edge);
      canvas.width = image.width;
      canvas.height = image.height;
      canvas.getContext("2d")!.putImageData(image, 0, 0);
    }
  } else {
    const im = await createImageBitmap(p.source);
    const k = Math.min(1, edge / Math.max(im.width, im.height));
    canvas.width = Math.max(1, Math.round(im.width * k));
    canvas.height = Math.max(1, Math.round(im.height * k));
    canvas.getContext("2d")!.drawImage(im, 0, 0, canvas.width, canvas.height);
    im.close();
  }
  if (p.corners) {
    const warped = await vision(canvas, p.corners);
    if (!(warped instanceof ImageData)) throw Error("Invalid crop");
    canvas.width = warped.width;
    canvas.height = warped.height;
    canvas.getContext("2d")!.putImageData(warped, 0, 0);
  }
  if ((p.mode && p.mode !== "Original") || (p.corners && p.refineEdges)) {
    const ctx = canvas.getContext("2d")!,
      image = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const worker = new Worker(new URL("./tone.worker.ts", import.meta.url), {
      type: "module",
    });
    try {
      const result = await new Promise<ImageData>((resolve, reject) => {
        worker.onerror = reject;
        worker.onmessage = (e) => resolve(e.data);
        worker.postMessage(
          {
            image,
            mode: p.mode,
            refine: !!p.corners && p.refineEdges,
            cropped: !!p.corners,
          },
          [image.data.buffer],
        );
      });
      canvas.width = result.width;
      canvas.height = result.height;
      ctx.putImageData(result, 0, 0);
    } finally {
      worker.terminate();
    }
  }
  if (!p.rotation && !p.skew) return canvas;
  const out = document.createElement("canvas"),
    angle = ((p.rotation + (p.skew ?? 0)) * Math.PI) / 180,
    cos = Math.abs(Math.cos(angle)),
    sin = Math.abs(Math.sin(angle));
  out.width = Math.ceil(canvas.width * cos + canvas.height * sin - 1e-8);
  out.height = Math.ceil(canvas.height * cos + canvas.width * sin - 1e-8);
  const ctx = out.getContext("2d")!;
  ctx.translate(out.width / 2, out.height / 2);
  if (p.skew) {
    ctx.fillStyle = "white";
    ctx.fillRect(-out.width / 2, -out.height / 2, out.width, out.height);
  }
  ctx.rotate(angle);
  ctx.drawImage(canvas, -canvas.width / 2, -canvas.height / 2);
  return out;
}
export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = name.replace(/[\\/:*?"<>|]/g, "_");
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
export function backup(doc: Doc) {
  const sources = Array.from(new Set(doc.pages.map((p) => p.source)));
  const meta = {
    version: 1,
    name: doc.name,
    sizes: sources.map((b) => b.size),
    pages: doc.pages.map((p) => [
      sources.indexOf(p.source),
      p.index,
      p.rotation,
      p.corners,
      p.mode,
      p.skew,
      p.refineEdges,
    ]),
  };
  return new Blob([JSON.stringify(meta) + "\n", ...sources]);
}
export async function restore(file: File): Promise<Doc> {
  const header = new Uint8Array(await file.slice(0, 8192).arrayBuffer());
  let offset = header.indexOf(10) + 1;
  const invalid = Error("Invalid SmartScan backup.");
  if (!offset) throw invalid;
  const meta = JSON.parse(new TextDecoder().decode(header.slice(0, offset)));
  if (
    meta.version !== 1 ||
    typeof meta.name !== "string" ||
    !Array.isArray(meta.sizes) ||
    !Array.isArray(meta.pages) ||
    !meta.pages.length
  )
    throw invalid;
  limits(Math.max(meta.pages.length, meta.sizes.length), file.size - offset);
  const groups: Page[][] = [];
  for (const size of meta.sizes) {
    if (!Number.isSafeInteger(size) || size <= 0 || size > file.size - offset)
      throw invalid;
    groups.push(
      await read([new File([file.slice(offset, offset + size)], "backup")]),
    );
    offset += size;
  }
  if (offset !== file.size) throw invalid;
  const pages = meta.pages.map(
    ([s, i, r, corners, mode, skew, refineEdges]: [
      number,
      number,
      number,
      Corners?,
      Mode?,
      number?,
      boolean?,
    ]) => {
      if (
        !Number.isInteger(s) ||
        !Number.isInteger(i) ||
        !groups[s]?.[i] ||
        ![0, 90, 180, 270].includes(r)
      )
        throw invalid;
      if (skew != null && (!Number.isFinite(skew) || Math.abs(skew) > 10))
        throw invalid;
      if (corners != null && !valid(corners)) throw invalid;
      return {
        ...groups[s][i],
        corners: corners ?? undefined,
        refineEdges: corners && refineEdges === true ? true : undefined,
        mode: mode && modes.includes(mode) ? mode : undefined,
        rotation: r,
        skew: skew ?? undefined,
        id: crypto.randomUUID(),
      };
    },
  );
  return {
    pages,
    name: meta.name.slice(0, 180),
    id: crypto.randomUUID(),
    updated: 0,
  };
}
