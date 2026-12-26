// Perspective mapping remains usable when the OpenCV detector is unavailable.
import type { Corners } from "./vision";

const worker = self as unknown as {
  onmessage: ((event: MessageEvent<{ image: ImageData; corners: Corners }>) => void) | null;
  postMessage: (message: unknown, transfer?: Transferable[]) => void;
};

worker.onmessage = ({ data: { image, corners } }) => {
  try {
    const { width: w, height: h, data: source } = image;
    if (w < 2 || h < 2 || !Array.isArray(corners) || corners.length !== 4) throw Error("Corners");
    const points = corners.map(([x, y]) => [x * (w - 1), y * (h - 1)]);
    const length = (a: number, b: number) => Math.hypot(points[a][0] - points[b][0], points[a][1] - points[b][1]);
    let W = Math.max(length(0, 1), length(2, 3));
    let H = Math.max(length(0, 3), length(1, 2));
    const scale = Math.min(1, Math.sqrt((w * h) / (W * H)));
    W = Math.round(W * scale);
    H = Math.round(H * scale);
    if (W < 2 || H < 2 || W * H > w * h * 2) throw Error("Dimensions");
    const [p0, p1, p2, p3] = points;
    const dx1 = p1[0] - p2[0], dy1 = p1[1] - p2[1];
    const dx2 = p3[0] - p2[0], dy2 = p3[1] - p2[1];
    const dx3 = p0[0] - p1[0] + p2[0] - p3[0];
    const dy3 = p0[1] - p1[1] + p2[1] - p3[1];
    const determinant = dx1 * dy2 - dx2 * dy1;
    const affine = Math.abs(dx3) + Math.abs(dy3) < 1e-7;
    if (!affine && Math.abs(determinant) < 1e-8) throw Error("Transform");
    const g = affine ? 0 : (dx3 * dy2 - dx2 * dy3) / determinant;
    const q = affine ? 0 : (dx1 * dy3 - dx3 * dy1) / determinant;
    if (!Number.isFinite(g) || !Number.isFinite(q)) throw Error("Transform");
    const a = p1[0] - p0[0] + g * p1[0];
    const b = p3[0] - p0[0] + q * p3[0];
    const d = p1[1] - p0[1] + g * p1[1];
    const e = p3[1] - p0[1] + q * p3[1];
    const pixels = new Uint8ClampedArray(W * H * 4);
    for (let y = 0; y < H; y++) {
      const v = y / (H - 1);
      for (let x = 0; x < W; x++) {
        const u = x / (W - 1);
        const divisor = g * u + q * v + 1;
        if (!Number.isFinite(divisor) || Math.abs(divisor) < 1e-8) throw Error("Transform");
        const sx = Math.max(0, Math.min(w - 1, (a * u + b * v + p0[0]) / divisor));
        const sy = Math.max(0, Math.min(h - 1, (d * u + e * v + p0[1]) / divisor));
        const ix = Math.min(w - 2, Math.floor(sx)), iy = Math.min(h - 2, Math.floor(sy));
        const tx = sx - ix, ty = sy - iy;
        const top = 4 * (iy * w + ix), bottom = top + 4 * w;
        const dest = 4 * (y * W + x);
        for (let channel = 0; channel < 4; channel++)
          pixels[dest + channel] =
            (source[top + channel] * (1 - tx) + source[top + 4 + channel] * tx) * (1 - ty) +
            (source[bottom + channel] * (1 - tx) + source[bottom + 4 + channel] * tx) * ty;
      }
    }
    worker.postMessage({ pixels, width: W, height: H }, [pixels.buffer]);
  } catch {
    worker.postMessage({ error: "Invalid crop" });
  }
};