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
  raw?: string;
  width: number;
  height: number;
  words: {
    text: string;
    confidence?: number;
    start?: number;
    bbox: { x0: number; y0: number; x1: number; y1: number };
  }[];
};
export function locateWords(text: string, words: Recognition["words"]) {
  let cursor = 0;
  return words.map((word) => {
    const space = text.slice(cursor).match(/^\s*/u)?.[0].length ?? 0;
    const start = cursor + space;
    if (
      !word.text ||
      !text.startsWith(word.text, start) ||
      !/^(?:\s|$)/u.test(text.slice(start + word.text.length))
    ) {
      cursor = text.length;
      return word;
    }
    cursor = start + word.text.length;
    return { ...word, start };
  });
}

export function correctWord(
  result: Recognition,
  index: number,
  input: string,
): Recognition {
  const value = input.trim().normalize("NFC");
  if (!/^[^\s\p{Cc}]{1,120}$/u.test(value)) {
    throw Error("Enter one word without spaces.");
  }
  const word = result.words[index];
  const start = word?.start;
  if (
    start === undefined ||
    start < 0 ||
    result.text.slice(start, start + word.text.length) !== word.text
  ) {
    throw Error("This word cannot be aligned to the original text.");
  }
  if (word.text === value) return result;
  const end = start + word.text.length;
  const shift = value.length - word.text.length;
  return {
    ...result,
    raw: result.raw ?? result.text,
    text: result.text.slice(0, start) + value + result.text.slice(end),
    words: result.words.map((item, i) =>
      i === index
        ? { ...item, text: value }
        : item.start !== undefined && item.start >= end
          ? { ...item, start: item.start + shift }
          : item,
    ),
  };
}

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
          l.words.map(({ text, bbox, confidence }) => ({
            text,
            bbox,
            confidence,
          })),
        ),
      ),
    );
    return {
      lang,
      text: data.text,
      confidence: data.confidence,
      width: canvas.width,
      height: canvas.height,
      words: locateWords(data.text, words),
    };
  } finally {
    await worker.terminate();
  }
}
