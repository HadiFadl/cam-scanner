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
export async function exportPdf(pages: Page[], searchable = false) {
  const { PDFDocument, degrees, PDFName } = await import("pdf-lib");
  const { simple } = await import("./pdfPolicy");
  const out = await PDFDocument.create(),
    sources = new Map<Blob, typeof out>();
  let font: import("pdf-lib").PDFFont | undefined;
  if (searchable) {
    const fontkit = await import("@pdf-lib/fontkit");
    out.registerFontkit(fontkit.default);
    const url = (await import("dejavu-fonts-ttf/ttf/DejaVuSans.ttf?url"))
      .default;
    font = await out.embedFont(await (await fetch(url)).arrayBuffer());
  }
  let bytes = 0;
  for (const p of pages) {
    let paper;
    if (p.source.type === "application/pdf") {
      let src = sources.get(p.source);
      if (!src) {
        src = await PDFDocument.load(await p.source.arrayBuffer());
        if (!simple(src))
          throw Error(
            "This PDF contains advanced features. Keep the original and use the desktop editor.",
          );
        sources.set(p.source, src);
      }
      const original = src.getPage(p.index);
      const { width, height } = original.getCropBox();
      paper =
        (original.getRotation().angle + p.rotation) % 180
          ? { width: height, height: width }
          : { width, height };
      if (original.node.Annots()?.size() || original.node.has(PDFName.of("AA")))
        throw Error(
          "Annotated or interactive pages require the desktop editor.",
        );
      if (
        !searchable &&
        !p.corners &&
        !p.skew &&
        (!p.mode || p.mode === "Original")
      ) {
        const [copy] = await out.copyPages(src, [p.index]);
        copy.setRotation(
          degrees((copy.getRotation().angle + p.rotation) % 360),
        );
        out.addPage(copy);
        continue;
      }
    }
    const canvas = await raster(
      p,
      paper
        ? Math.min(
            4500,
            Math.ceil((Math.max(paper.width, paper.height) * 300) / 72),
          )
        : 4500,
    );
    const png = await encode(canvas);
    bytes += png.size;
    if (bytes > 100 * 1024 ** 2)
      throw Error("Export exceeds 100 MB. Try fewer pages.");
    const image = await out.embedPng(await png.arrayBuffer());
    const size = paper
      ? image.scaleToFit(paper.width, paper.height)
      : image.scale(72 / 200);
    const box = paper ?? size;
    const x = (box.width - size.width) / 2,
      y = (box.height - size.height) / 2;
    const target = out.addPage([box.width, box.height]);
    target.drawImage(image, { ...size, x, y });
    if (font) {
      if (!p.ocr?.words.length)
        throw Error("Recognize every page before searchable export.");
      const {
        beginText,
        endText,
        setTextRenderingMode,
        setTextMatrix,
        setFontAndSize,
        showText,
      } = await import("pdf-lib");
      const ref = target.node.newFontDictionary(font.name, font.ref);
      const sx = size.width / p.ocr.width,
        sy = size.height / p.ocr.height;
      target.pushOperators(
        beginText(),
        setTextRenderingMode(3),
        setFontAndSize(ref, 1),
      );
      for (const {
        text,
        bbox: { x0, y0, x1, y1 },
      } of p.ocr.words) {
        const width = font.widthOfTextAtSize(text, 1);
        if (width <= 0 || x1 <= x0 || y1 <= y0) continue;
        target.pushOperators(
          setTextMatrix(
            ((x1 - x0) * sx) / width,
            0,
            0,
            (y1 - y0) * sy,
            x + x0 * sx,
            y + size.height - y1 * sy,
          ),
          showText(font.encodeText(text)),
        );
      }
      target.pushOperators(endText());
    }
  }
  const result = await out.save();
  if ((await PDFDocument.load(result)).getPageCount() !== pages.length)
    throw Error("Page validation failed");
  return new Blob([new Uint8Array(result)], { type: "application/pdf" });
}
