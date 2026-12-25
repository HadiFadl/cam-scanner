// One disposable classic worker per scan. OpenCV's UMD loader requires importScripts.
self.onmessage = async ({ data: { url, image, corners, visible } }) => {
  const memory = [];
  const own = (m) => {
    memory.push(m);
    return m;
  };
  try {
    importScripts(url);
    const cv = self.cv;
    // Module.then returns itself. Resolve with no value to avoid recursion.
    await new Promise((ready) => cv.then(() => ready()));
    const src = own(cv.matFromImageData(image));
    const { width: w, height: h } = image;
    if (!corners) {
      const gray = own(new cv.Mat()),
        edges = own(new cv.Mat()),
        contours = own(new cv.MatVector()),
        hierarchy = own(new cv.Mat());
      cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY);
      cv.GaussianBlur(gray, gray, new cv.Size(5, 5), 0);
      let best = 0.15 * w * h,
        found = null;
      const width = visible
        ? Math.max(7, Math.round(Math.min(w, h) * 0.016)) | 1
        : 5;
      const kernel = own(cv.Mat.ones(width, width, cv.CV_8U));
      for (const mask of visible ? ["paper"] : ["edges", "paper"]) {
        if (mask === "edges") cv.Canny(gray, edges, 28, 90);
        else
          cv.threshold(gray, edges, 0, 255, cv.THRESH_BINARY | cv.THRESH_OTSU);
        cv.morphologyEx(edges, edges, cv.MORPH_CLOSE, kernel);
        cv.findContours(
          edges,
          contours,
          hierarchy,
          cv.RETR_EXTERNAL,
          cv.CHAIN_APPROX_SIMPLE,
        );

        for (let i = 0; i < Math.min(contours.size(), 5000); i++) {
          const c = contours.get(i),
            p = new cv.Mat();
          try {
            if (cv.contourArea(c) <= best || cv.contourArea(c) > 0.96 * w * h)
              continue;
            cv.approxPolyDP(
              c,
              p,
              (visible ? 0.018 : 0.025) * cv.arcLength(c, true),
              true,
            );
            const area = cv.contourArea(p);
            if (p.rows !== 4 || area <= best || !cv.isContourConvex(p))
              continue;
            const pts = Array.from({ length: 4 }, (_, j) => [
              p.data32S[2 * j] / w,
              p.data32S[2 * j + 1] / h,
            ]);
            // A threshold mask that runs into the frame often traces a shadow.
            if (
              !visible &&
              mask === "paper" &&
              pts.some(
                ([u, v]) => u < 0.004 || u > 0.996 || v < 0.004 || v > 0.996,
              )
            )
              continue;
            const x = pts.reduce((a, b) => a + b[0] / 4, 0),
              y = pts.reduce((a, b) => a + b[1] / 4, 0);
            pts.sort(
              (a, b) =>
                Math.atan2(a[1] - y, a[0] - x) - Math.atan2(b[1] - y, b[0] - x),
            );
            const start = pts.indexOf(
              pts.reduce((a, b) => (a[0] + a[1] < b[0] + b[1] ? a : b)),
            );
            found = pts.slice(start).concat(pts.slice(0, start));
            best = area;
          } finally {
            c.delete();
            p.delete();
          }
        }
      }
      self.postMessage(found);
      return;
    }
    const points = corners.map(([x, y]) => [x * (w - 1), y * (h - 1)]);
    const distance = (a, b) =>
      Math.hypot(points[a][0] - points[b][0], points[a][1] - points[b][1]);
    let W = Math.max(distance(0, 1), distance(2, 3)),
      H = Math.max(distance(1, 2), distance(0, 3));
    const k = Math.min(1, Math.sqrt((w * h) / (W * H)));
    W = Math.round(W * k);
    H = Math.round(H * k);
    if (W < 2 || H < 2) throw Error();
    const a = own(cv.matFromArray(4, 1, cv.CV_32FC2, points.flat()));
    const b = own(
      cv.matFromArray(4, 1, cv.CV_32FC2, [
        0,
        0,
        W - 1,
        0,
        W - 1,
        H - 1,
        0,
        H - 1,
      ]),
    );
    const transform = own(cv.getPerspectiveTransform(a, b)),
      out = own(new cv.Mat());
    cv.warpPerspective(src, out, transform, new cv.Size(W, H));
    const data = new Uint8ClampedArray(out.data);
    self.postMessage(new ImageData(data, W, H), [data.buffer]);
  } catch {
    self.postMessage("failed");
  } finally {
    memory.reverse().forEach((m) => m.delete());
  }
};
