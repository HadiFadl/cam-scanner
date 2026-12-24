import { PDFiumLibrary } from "@hyzyla/pdfium";
import wasm from "@hyzyla/pdfium/pdfium.wasm?url";

// Disposable worker owns the WASM heap, including malformed-file failures.
self.onmessage = async ({ data: { source, index, edge } }) => {
  try {
    const library = await PDFiumLibrary.init({
      wasmUrl: new URL(wasm, self.location.href).href,
    });
    const doc = await library.loadDocument(
      new Uint8Array(await source.arrayBuffer()),
    );
    const count = doc.getPageCount();
    if (index === -1) {
      if (count > 50) throw Error();
      const scans = [];
      for (let i = 0; i < count; i++) {
        const p = doc.getPage(i);
        // A text layer, a form, or even a vector mark keeps the page native.
        if (p.getObjectCount() === 1 && p.getObject(0).type === "image")
          scans.push(i);
        p.close();
      }
      self.postMessage({ count, scans });
      return;
    }
    if (index === undefined) {
      self.postMessage({ count });
      return;
    }
    const page = doc.getPage(index);
    const { originalWidth: width, originalHeight: height } =
      page.getOriginalSize();
    if (!(
      width > 0 &&
      height > 0 &&
      Number.isFinite(width + height) &&
      edge > 0 &&
      edge <= 4500
    ))
      throw Error();
    const image = await page.render({
      scale: edge / Math.max(width, height),
      colorSpace: "RGBA",
    });
    const pixels = new Uint8ClampedArray(image.data);
    self.postMessage(
      { count, image: new ImageData(pixels, image.width, image.height) },
      { transfer: [pixels.buffer] },
    );
  } catch {
    self.postMessage(null);
  }
};
