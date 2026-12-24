import { raster, type Page } from "./model";
import { encode } from "./export";

const mismatch =
  "Could not match the header and footer rules reliably. Original retained.";

// Fit long, mostly continuous rules independently of the text on each page.
function rule(image: ImageData, from: number, to: number) {
  const { width: w, height: h, data } = image;
  let best = 0,
    slope = 0,
    center = 0;
  const dark = (x: number, y: number) => data[4 * (y * w + x) + 1] < 226;
  const lo = Math.round(h * from),
    hi = Math.round(h * to);
  const rows = new Uint16Array(h);
  for (let step = -45; step <= 45; step++) {
    rows.fill(0);
    const m = step / 500;
    for (let x = 0; x < w; x += 3) {
      const dy = Math.round((x - w / 2) * m);
      for (let y = lo; y < hi; y++) if (dark(x, y + dy)) rows[y]++;
    }
    for (let y = lo; y < hi; y++)
      if (rows[y] > best) {
        best = rows[y];
        center = y;
        slope = m;
      }
  }
  if (best * 3 < w * 0.61) throw Error(mismatch);
  const points = [];
  for (let x = 0; x < w; x++) {
    let sum = 0,
      n = 0;
    const mid = Math.round(center + (x - w / 2) * slope);
    for (let y = mid - 4; y <= mid + 4; y++)
      if (dark(x, y)) {
        sum += y;
        n++;
      }
    if (n) points.push({ x, y: sum / n });
  }
  const left = points[Math.floor(points.length * 0.01)].x,
    right = points[Math.floor(points.length * 0.99)].x;
  const width = (right - left) / 0.98;
  if (points.length < width * 0.93) throw Error(mismatch);
  const x = (left + right) / 2;
  const y = points.reduce((a, p) => a + p.y, 0) / points.length;
  const m =
    points.reduce((a, p) => a + (p.x - x) * (p.y - y), 0) /
    points.reduce((a, p) => a + (p.x - x) ** 2, 0);
  return { x, y, width, m };
}

function reference(canvas: HTMLCanvasElement) {
  const c = document.createElement("canvas");
  c.width = 1000;
  c.height = Math.round((canvas.height * 1000) / canvas.width);
  if (c.height < 1050 || c.height > 1650) throw Error(mismatch);
  const ctx = c.getContext("2d")!;
  ctx.drawImage(canvas, 0, 0, c.width, c.height);
  const pixels = ctx.getImageData(0, 0, c.width, c.height);
  const top = rule(pixels, 0.09, 0.28),
    bottom = rule(pixels, 0.73, 0.91);
  if (Math.abs(top.m - bottom.m) > 0.008) throw Error(mismatch);
  const slope = (top.m + bottom.m) / 2;
  const angle = Math.atan(slope);
  const scale = canvas.width / 1000;
  // Dark neutral ink and the dominant saturated letterhead color.
  const hist = new Uint32Array(256);
  let n = 0,
    colors = 0,
    r = 0,
    g = 0,
    b = 0;
  for (let y = 0; y < bottom.y; y++)
    for (let x = 0; x < c.width; x++) {
      const i = 4 * (y * c.width + x),
        [a, d, e] = [pixels.data[i], pixels.data[i + 1], pixels.data[i + 2]];
      const spread = Math.max(a, d, e) - Math.min(a, d, e);
      if (y > top.y && spread < 25 && d < 180) {
        hist[d]++;
        n++;
      }
      if (y < top.y && spread > 90) {
        r += a;
        g += d;
        b += e;
        colors++;
      }
    }
  let ink = 0,
    total = 0;
  while (ink < 180 && (total += hist[ink]) < n * 0.08) ink++;
  if (n < 500) throw Error(mismatch);
  return {
    x: top.x * scale,
    y: top.y * scale,
    width: top.width * scale,
    height: (bottom.y - top.y) * scale,
    angle,
    ink,
    color: colors > 100 ? [r / colors, g / colors, b / colors] : null,
  };
}

export async function matchLetterhead(first: Page, current: Page) {
  const { PDFDocument } = await import("pdf-lib");
  const ref = await raster(first, 3000),
    src = await raster(current, 3000);
  const a = reference(ref),
    b = reference(src);
  const sx = a.width / b.width,
    sy = a.height / b.height;
  if (Math.abs(sx / sy - 1) > 0.035 || Math.abs(a.angle) > 0.005)
    throw Error(mismatch);
  const out = document.createElement("canvas");
  out.width = ref.width;
  out.height = ref.height;
  const ctx = out.getContext("2d")!;
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.translate(a.x, a.y);
  ctx.rotate(a.angle);
  ctx.scale(sx, sy);
  ctx.rotate(-b.angle);
  ctx.translate(-b.x, -b.y);
  ctx.drawImage(src, 0, 0);
  const image = ctx.getImageData(0, 0, out.width, out.height),
    data = image.data;
  const black = Math.min(95, Math.max(0, b.ink - a.ink));
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i],
      g = data[i + 1],
      blue = data[i + 2];
    const saturation = Math.max(r, g, blue) - Math.min(r, g, blue);
    if (saturation < 24) {
      const level = i < 4 * out.width * a.y ? black * 0.72 : black;
      for (let k = 0; k < 3; k++)
        data[i + k] = (255 * (data[i + k] - level)) / (255 - level);
    } else if (i < 4 * out.width * a.y && a.color && b.color) {
      const strength = Math.min(1, saturation / 120);
      for (let k = 0; k < 3; k++)
        data[i + k] += strength * (a.color[k] - b.color[k]);
    }
  }
  ctx.putImageData(image, 0, 0);
  const pdf = await PDFDocument.create();
  const source = await PDFDocument.load(await first.source.arrayBuffer());
  const original = source.getPage(first.index);
  const { width, height } = original.getSize();
  if (
    original.getRotation().angle % 180 ||
    Math.abs(width / height - out.width / out.height) > 0.002
  )
    throw Error(mismatch);
  const png = await pdf.embedPng(await (await encode(out)).arrayBuffer());
  pdf.addPage([width, height]).drawImage(png, { width, height });
  return new Blob([new Uint8Array(await pdf.save())], {
    type: "application/pdf",
  });
}
