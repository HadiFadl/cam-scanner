import { raster, type Page } from "./model";
export function normalize(text: string) {
  return text
    .normalize("NFKD")
    .replace(/[\p{M}ـ]/gu, "")
    .toLocaleLowerCase()
    .trim();
}
export type Recognition = {
  lang: string;
  text: string;
  confidence: number;
  width: number;
  height: number;
  words: {
    text: string;
    bbox: { x0: number; y0: number; x1: number; y1: number };
  }[];
};
export async function recognize(
  page: Page,
  lang: string,
  progress: (n: number) => void,
): Promise<Recognition> {
  const canvas = await raster(page, 2500);
  const { createWorker, OEM, PSM } = await import("tesseract.js");
  const root = new URL(import.meta.env.BASE_URL + "ocr/", location.origin).href;
  const worker = await createWorker(lang, OEM.LSTM_ONLY, {
    workerPath: root + "worker.min.js",
    corePath: root + "tesseract-core-lstm.wasm.js",
    langPath: root.slice(0, -1),
    cacheMethod: "none",
    gzip: false,
    workerBlobURL: false,
    errorHandler: () => {},
    logger: (e) => {
      if (e.status === "recognizing text")
        progress(Math.round(e.progress * 100));
    },
  });
  try {
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK });
    const { data } = await worker.recognize(
      canvas,
      {},
      { text: true, blocks: true },
    );
    const words = (data.blocks ?? []).flatMap((b) =>
      b.paragraphs.flatMap((p) =>
        p.lines.flatMap((l) =>
          l.words.map(({ text, bbox }) => ({ text, bbox })),
        ),
      ),
    );
    return {
      lang,
      text: data.text,
      confidence: data.confidence,
      width: canvas.width,
      height: canvas.height,
      words,
    };
  } finally {
    await worker.terminate();
  }
}
