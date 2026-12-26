import { upright } from "./orient";
import { raster, type Page } from "./model";
import { vision, valid, type Corners } from "./vision";

// Require contrast along the outline, with a lower edge count for visible crops.
export function supported(image: ImageData, points: Corners, visible = false) {
  const { width: w, height: h, data } = image;
  const pixel = (x: number, y: number) => {
    const i = 4 * (Math.floor(y * h) * w + Math.floor(x * w));
    return x < 0 || x >= 1 || y < 0 || y >= 1
      ? NaN
      : (data[i] + 2 * data[i + 1] + data[i + 2]) / 4;
  };
  let area = 0,
    strong = 0;
  for (let i = 0; i < 4; i++) {
    const [x, y] = points[i],
      [a, b] = points[(i + 1) % 4];
    area += x * b - y * a;
    const dx = (a - x) * w,
      dy = (b - y) * h,
      len = Math.hypot(dx, dy);
    const step = Math.max(3, Math.min(w, h) * 0.012) / len;
    let votes = 0;
    for (let j = 1; j < 20; j++) {
      const u = x + ((a - x) * j) / 20,
        v = y + ((b - y) * j) / 20;
      const inside = pixel(u - (dy * step) / w, v + (dx * step) / h);
      if (
        inside > 115 &&
        inside - pixel(u + (dy * step) / w, v - (dx * step) / h) > 14
      )
        votes++;
    }
    if (votes >= 14) strong++;
    else if (!visible) return false;
  }
  return area / 2 > 0.23 && (!visible || strong >= 2);
}

// Score alignment of dark ink along text rows. Ignore weak or isolated peaks.
export function analyze(
  { width: w, height: h, data }: ImageData,
  paperCrop = false,
) {
  const xs: number[] = [],
    ys: number[] = [];
  let paper = 0,
    total = 0;
  // Sampling every other row creates a false peak at zero degrees.
  const stride = Math.max(1, Math.ceil((w * h) / 380000));
  for (let y = Math.floor(h * 0.05); y < h * 0.95; y++)
    for (let x = Math.floor(w * 0.05); x < w * 0.95; x += stride) {
      const i = 4 * (y * w + x),
        r = data[i],
        g = data[i + 1],
        b = data[i + 2];
      total++;
      if (data[i + 3] < 240) continue;
      const value = (r + 2 * g + b) / 4;
      if (
        value > 145 &&
        Math.max(r, g, b) - Math.min(r, g, b) < (paperCrop ? 75 : 38)
      )
        paper++;
      if (value < (paperCrop ? 145 : 120)) {
        xs.push(x);
        ys.push(y);
      }
    }
  if (
    paper < total * 0.68 ||
    xs.length < Math.max(90, total * 0.003) ||
    xs.length > total * 0.21
  )
    return null;
  const bins = new Uint32Array(h + w + 2);
  function score(angle: number) {
    bins.fill(0);
    const slope = Math.tan((angle * Math.PI) / 180);
    let sum = 0;
    for (let i = 0; i < xs.length; i++) {
      const row = Math.round(ys[i] + w / 2 + (xs[i] - w / 2) * slope);
      sum += 2 * bins[row] + 1;
      bins[row]++;
    }
    return sum;
  }
  const base = score(0);
  let peak = base,
    angle = 0;
  for (let i = -40; i <= 40; i++) {
    const s = score(i / 4);
    if (s > peak) {
      peak = s;
      angle = i / 4;
    }
  }
  const coarse = angle;
  for (let j = -5; j <= 5; j++) {
    const trial = coarse + j / 20;
    const s = score(trial);
    if (s > peak) {
      peak = s;
      angle = trial;
    }
  }
  return peak > base * 1.06 && Math.abs(angle) >= 0.2 && Math.abs(angle) < 10
    ? Math.round(angle * 100) / 100
    : 0;
}

export async function scan(
  page: Page,
  explicit = false,
  visible = false,
): Promise<Page> {
  const source = {
    ...page,
    rotation: 0,
    mode: undefined,
    corners: undefined,
    refineEdges: undefined,
    skew: undefined,
    ocr: undefined,
  };
  const canvas = await raster(source, 1100);
  const image = canvas
    .getContext("2d")!
    .getImageData(0, 0, canvas.width, canvas.height);
  const canCrop = page.source.type !== "application/pdf" || explicit;
  let points: Awaited<ReturnType<typeof vision>> = null;
  let detectionFailed = false;
  if (page.source.type !== "application/pdf" || explicit) {
    try {
      points = await vision(canvas);
    } catch (error) {
      if (!explicit) throw error;
      detectionFailed = true;
    }
  }
  const normal =
    Array.isArray(points) && valid(points) && supported(image, points);
  if (!normal && visible && canCrop && !detectionFailed) {
    try {
      points = await vision(canvas, undefined, true);
    } catch (error) {
      if (!explicit) throw error;
      detectionFailed = true;
    }
  }
  if (detectionFailed && page.corners)
    return { ...page, ocr: undefined, mode: "Optical Scan" };
  const candidate = Array.isArray(points) && valid(points);
  if (
    Array.isArray(points) &&
    candidate &&
    (normal || (visible && supported(image, points, true)))
  ) {
    const crop = await raster({ ...source, corners: points }, 950);
    const result = analyze(
      crop.getContext("2d")!.getImageData(0, 0, crop.width, crop.height),
      true,
    );
    if (result !== null || (explicit && normal))
      return {
        ...source,
        rotation: explicit ? page.rotation : await upright(crop),
        corners: points,
        refineEdges: true,
        mode: "Optical Scan",
      };
  }
  const angle = analyze(image);
  if (!explicit && (candidate || angle === null)) return page;
  return {
    ...source,
    rotation: explicit ? page.rotation : await upright(canvas),
    skew: angle ?? 0,
    mode: "Optical Scan",
  };
}
