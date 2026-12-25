// Refine shallow bends only where a smooth paper boundary can be measured.
type Edge = (position: number) => number;
const unchanged: Edge = () => 0;

function fitEdge(samples: [number, number][], depth: number): Edge | null {
  const system = Array.from({ length: 3 }, () => [0, 0, 0, 0]);
  for (const [x, y] of samples) {
    const basis = [1, x, x * x];
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) system[i][j] += basis[i] * basis[j];
      system[i][3] += basis[i] * y;
    }
  }
  for (let i = 0; i < 3; i++) {
    const pivot = system[i][i];
    if (Math.abs(pivot) < 1e-6) return null;
    system[i] = system[i].map((v) => v / pivot);
    for (let j = 0; j < 3; j++) {
      if (i === j) continue;
      const factor = system[j][i];
      system[j] = system[j].map((v, k) => v - factor * system[i][k]);
    }
  }
  const [a, b, c] = system.map((row) => row[3]);
  const fit = (x: number) => a + x * (b + x * c);
  if (
    samples.filter(
      ([x, y]) => Math.abs(fit(x) - y) <= Math.max(3, depth * 0.008),
    ).length <
    samples.length * 0.9
  )
    return null;
  for (let j = -1; j <= 1; j += 0.1)
    if (fit(j) < -depth * 0.02 || fit(j) > depth * 0.1) return null;
  return (position) =>
    Math.max(0, Math.min(depth * 0.1, fit(2 * position - 1) + 2));
}

export function refinePaper(image: ImageData): ImageData {
  const { width, height, data } = image;
  if (Math.min(width, height) < 220) return image;
  const scale = Math.min(1, 800 / Math.max(width, height));
  const w = Math.round(width * scale),
    h = Math.round(height * scale);
  const gray = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = 4 * (Math.floor(y / scale) * width + Math.floor(x / scale));
      gray[y * w + x] = (data[i] + 2 * data[i + 1] + data[i + 2]) / 4;
    }
  const histogram = new Uint32Array(256);
  for (let y = Math.round(h * 0.2); y < h * 0.8; y++)
    for (let x = Math.round(w * 0.2); x < w * 0.8; x++)
      histogram[gray[y * w + x]]++;
  let count = histogram.reduce((a, b) => a + b, 0) * 0.75;
  let light = 0;
  while ((count -= histogram[light]) > 0) light++;
  const level = light - 26;
  if (level < 140) return image;
  function measure(horizontal: boolean, reverse: boolean): Edge | null {
    const depth = horizontal ? h : w,
      length = horizontal ? w : h;
    const pixel = (offset: number, along: number) => {
      const a = reverse ? depth - 1 - offset : offset;
      return horizontal ? gray[a * w + along] : gray[along * w + a];
    };
    const samples: [number, number][] = [];
    for (let col = Math.ceil(length * 0.05); col < length * 0.95; col += 2) {
      const average = (row: number) =>
        (pixel(row, col - 1) + pixel(row, col) + pixel(row, col + 1)) / 3;
      for (let row = 0; row < depth * 0.12; row++) {
        if (
          average(row) < level ||
          average(row + 2) < level ||
          average(row + 4) < level
        )
          continue;
        if (row >= 3 && average(row + 5) - average(row - 3) >= 20)
          samples.push([(2 * col) / (length - 1) - 1, row]);
        break;
      }
    }
    return samples.length >= length * 0.25 ? fitEdge(samples, depth) : null;
  }
  const edges = [
    measure(true, false),
    measure(true, true),
    measure(false, false),
    measure(false, true),
  ];
  if (edges.every((p) => !p)) return image;
  const [top, bottom, left, right] = edges.map((p) => p ?? unchanged);
  const ow = width - Math.round(((left(0.5) + right(0.5)) * width) / w);
  const oh = height - Math.round(((top(0.5) + bottom(0.5)) * height) / h);
  const out = new Uint8ClampedArray(ow * oh * 4);
  const tops = Float32Array.from(
    { length: ow },
    (_, x) => (top(x / (ow - 1)) * height) / h,
  );
  const bottoms = Float32Array.from(
    { length: ow },
    (_, x) => (bottom(x / (ow - 1)) * height) / h,
  );
  for (let y = 0; y < oh; y++) {
    const v = y / (oh - 1),
      l = (left(v) * width) / w,
      r = (right(v) * width) / w;
    for (let x = 0; x < ow; x++) {
      const sx = l + (x * (width - 1 - l - r)) / (ow - 1);
      const sy = tops[x] + v * (height - 1 - tops[x] - bottoms[x]);
      const ix = Math.floor(sx),
        iy = Math.floor(sy);
      const a = sx - ix,
        b = sy - iy;
      const i = 4 * (iy * width + ix),
        dest = 4 * (y * ow + x);
      const dx = ix + 1 === width ? 0 : 4;
      const dy = iy + 1 === height ? 0 : width * 4;
      for (let c = 0; c < 4; c++)
        out[dest + c] =
          (1 - b) * ((1 - a) * data[i + c] + a * data[i + dx + c]) +
          b * ((1 - a) * data[i + dy + c] + a * data[i + dy + dx + c]);
    }
  }
  return new ImageData(out, ow, oh);
}
