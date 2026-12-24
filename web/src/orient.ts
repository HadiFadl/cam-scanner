// OSD is optional. Sparse receipts and pictures are poor evidence of reading direction.
export async function upright(canvas: HTMLCanvasElement) {
  const { width, height } = canvas;
  const { data } = canvas.getContext("2d")!.getImageData(0, 0, width, height);
  let transitions = 0;
  for (let i = 4; i < data.length; i += 4)
    if (data[i + 1] < 128 && data[i - 3] >= 160) transitions++;
  if (transitions < 3200) return 0;
  // Repeating blank gutters between columns support a quarter turn.
  const columns = new Uint16Array(width),
    rows = new Uint16Array(height);
  for (let i = 0; i < data.length; i += 4)
    if (data[i + 1] < 128) {
      columns[(i / 4) % width]++;
      rows[Math.floor(i / 4 / width)]++;
    }
  function gaps(profile: Uint16Array) {
    let n = 0,
      run = 0;
    for (const count of profile) {
      if (count < 3) {
        run++;
        continue;
      }
      if (run >= 3 && run < profile.length * 0.06) n++;
      run = 0;
    }
    return n;
  }
  const vertical = gaps(columns) >= Math.max(6, gaps(rows) * 2);
  try {
    const { createWorker, OEM } = await import("tesseract.js");
    const root = new URL(import.meta.env.BASE_URL + "ocr/", location.origin)
      .href;
    const worker = await createWorker("osd", OEM.TESSERACT_ONLY, {
      workerPath: root + "worker.min.js",
      corePath: root + "tesseract-core.wasm.js",
      langPath: root.slice(0, -1),
      legacyCore: true,
      legacyLang: true,
      cacheMethod: "none",
      gzip: false,
      workerBlobURL: false,
      errorHandler: () => {},
    });
    try {
      const { data } = await worker.detect(canvas);
      const turn = data.orientation_degrees ?? 0;
      const threshold = vertical && turn % 180 === 90 ? 8 : 12;
      return (data.orientation_confidence ?? 0) >= threshold &&
        [90, 180, 270].includes(turn)
        ? turn
        : 0;
    } finally {
      await worker.terminate();
    }
  } catch {
    return 0;
  }
}
