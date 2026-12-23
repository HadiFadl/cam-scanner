import { raster, type Page } from "./model";
export function encode(canvas: HTMLCanvasElement, type = "image/png") {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(Error("Image encoding failed"))),
      type,
      0.94,
    ),
  );
}
export async function exportPdf(pages: Page[]) {
  const { PDFDocument, degrees, PDFName } = await import("pdf-lib");
  const out = await PDFDocument.create(),
    sources = new Map<Blob, typeof out>();
  let bytes = 0;
  for (const p of pages) {
    if (p.source.type === "application/pdf") {
      let src = sources.get(p.source);
      if (!src) {
        src = await PDFDocument.load(await p.source.arrayBuffer());
        if (
          [
            "AcroForm",
            "OpenAction",
            "AA",
            "Names",
            "Outlines",
            "StructTreeRoot",
            "Perms",
          ].some((k) => src!.catalog.has(PDFName.of(k)))
        )
          throw Error(
            "This PDF contains advanced features. Keep the original and use the desktop editor.",
          );
        sources.set(p.source, src);
      }
      const original = src.getPage(p.index);
      if (original.node.Annots()?.size() || original.node.has(PDFName.of("AA")))
        throw Error(
          "Annotated or interactive pages require the desktop editor.",
        );
      if (!p.corners && (!p.mode || p.mode === "Original")) {
        const [copy] = await out.copyPages(src, [p.index]);
        copy.setRotation(
          degrees((copy.getRotation().angle + p.rotation) % 360),
        );
        out.addPage(copy);
        continue;
      }
    }
    const canvas = await raster(p, 4500);
    const png = await encode(canvas);
    bytes += png.size;
    if (bytes > 100 * 1024 ** 2)
      throw Error("Export exceeds 100 MB. Try fewer pages.");
    const image = await out.embedPng(await png.arrayBuffer());
    const size = image.scale(72 / 200);
    out.addPage([size.width, size.height]).drawImage(image, size);
  }
  const result = await out.save();
  if ((await PDFDocument.load(result)).getPageCount() !== pages.length)
    throw Error("Page validation failed");
  return new Blob([new Uint8Array(result)], { type: "application/pdf" });
}
