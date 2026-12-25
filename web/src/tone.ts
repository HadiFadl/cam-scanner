import { binary } from "./binary";
export const modes = [
  "Original",
  "Optical Scan",
  "Official Document",
  "Grayscale",
  "Black & White",
  "Photo Enhance",
  "Magic Color",
  "Receipt Scan",
  "Book Scan",
  "High Contrast",
] as const;
export type Mode = (typeof modes)[number];
// Estimate the uniform warm cast from bright, unclipped paper samples.
function neutralize(data: Uint8ClampedArray) {
  const sample: [number, number][] = [];
  const stride = 4 * Math.max(1, Math.floor(data.length / 100000));
  let measured = 0;
  for (let i = 0; i < data.length; i += stride) {
    if (data[i + 3] < 240) continue;
    measured++;
    const red = data[i],
      green = data[i + 1],
      blue = data[i + 2];
    if (green >= 158 && green < 247) sample.push([red - green, green - blue]);
  }
  if (sample.length < measured * 0.3) return;
  const median = (index: 0 | 1) =>
    sample.map((v) => v[index]).sort((a, b) => a - b)[
      Math.floor(sample.length / 2)
    ];
  const warmRed = median(0),
    warmBlue = median(1);
  if (
    warmRed < 1 ||
    warmRed > 37 ||
    warmBlue < 10 ||
    warmBlue > 58 ||
    sample.filter(
      ([r, b]) => Math.abs(r - warmRed) + Math.abs(b - warmBlue) < 13,
    ).length <
      sample.length * 0.88
  )
    return;
  for (let i = 0; i < data.length; i += 4) {
    const red = data[i],
      green = data[i + 1],
      blue = data[i + 2];
    const weight = Math.max(
      0,
      Math.min(
        1,
        (24 -
          Math.abs(red - green - warmRed) -
          Math.abs(green - blue - warmBlue)) /
          12,
      ),
    );
    const offset = (warmRed - warmBlue) / 4;
    data[i] += (offset - warmRed) * weight;
    data[i + 1] += offset * weight;
    data[i + 2] += (offset + warmBlue) * weight;
  }
}

export function enhance(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  mode: Mode,
  cropped = false,
) {
  if (cropped && (mode === "Optical Scan" || mode === "Book Scan"))
    neutralize(data);
  if (mode === "Black & White") return binary(data, w, h);
  const local = ![
    "Original",
    "Grayscale",
    "Photo Enhance",
    "Magic Color",
  ].includes(mode);
  const grid = cropped ? Math.max(24, Math.round(Math.min(w, h) * 0.05)) : 32,
    cols = Math.ceil(w / grid),
    rows = Math.ceil(h / grid);
  const light = new Float32Array(cols * rows);
  // Estimate paper from the 85th percentile so glare and isolated noise
  // cannot set exposure for a whole tile.
  const hist = new Uint32Array(cols * 64);
  if (local && mode === "Optical Scan") {
    for (let top = 0; top < h; top += grid) {
      hist.fill(0);
      for (let y = top; y < Math.min(h, top + grid); y++)
        for (let x = 0; x < w; x++) {
          const i = 4 * (y * w + x);
          hist[
            Math.floor(x / grid) * 64 +
              ((data[i] + 2 * data[i + 1] + data[i + 2]) >> 4)
          ]++;
        }
      for (let x = 0; x < cols; x++) {
        let count =
          Math.min(grid, w - x * grid) * Math.min(grid, h - top) * 0.85;
        for (let j = 0; j < 64; j++)
          if ((count -= hist[x * 64 + j]) <= 0) {
            light[Math.floor(top / grid) * cols + x] = 4 * j + 2;
            break;
          }
      }
    }
  } else if (local)
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = 4 * (y * w + x),
          b = Math.floor(y / grid) * cols + Math.floor(x / grid);
        light[b] = Math.max(
          light[b],
          (data[i] + 2 * data[i + 1] + data[i + 2]) / 4,
        );
      }
  function bg(x: number, y: number) {
    const a = Math.max(0, Math.min(cols - 1, x / grid - 0.5)),
      b = Math.max(0, Math.min(rows - 1, y / grid - 0.5));
    const l = Math.floor(a),
      t = Math.floor(b);
    function row(j: number) {
      return (
        light[j * cols + l] * (1 - a + l) +
        light[j * cols + Math.min(cols - 1, l + 1)] * (a - l)
      );
    }
    return row(t) * (1 - b + t) + row(Math.min(rows - 1, t + 1)) * (b - t);
  }
  const strength =
    mode === "Official Document"
      ? 0.32
      : mode === "Book Scan"
        ? 0.65
        : mode === "Receipt Scan"
          ? 1
          : 0.86;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = 4 * (y * w + x),
        r = data[i],
        g = data[i + 1],
        b = data[i + 2],
        v = (r + 2 * g + b) / 4;
      if (mode === "Original") continue;
      if (mode === "Grayscale") {
        data[i] = data[i + 1] = data[i + 2] = v;
        continue;
      }
      if (local && Math.max(r, g, b) - Math.min(r, g, b) > 22) continue;
      if (mode === "Optical Scan") {
        const paper = cropped
          ? Math.max(180, bg(x, y) * 0.975)
          : Math.max(140, bg(x, y));
        const ratio = Math.min(1, v / paper);
        // Preserve white highlights and faint strokes on clean pages.
        const value = Math.min(
          255,
          Math.max(
            v > 245 ? v : 0,
            (cropped ? 255 : 254) * ratio ** (cropped ? 1.65 : 1.42),
          ),
        );
        for (let j = i; j < i + 3; j++) data[j] = value + data[j] - v;
        continue;
      }
      const gain = local
        ? 1 +
          strength *
            Math.max(0, Math.min(0.5, 248 / Math.max(120, bg(x, y)) - 1))
        : 1;
      const contrast =
        mode === "High Contrast"
          ? 1.35
          : mode === "Photo Enhance"
            ? 1.04
            : mode === "Magic Color"
              ? 1.12
              : 1;
      for (let j = i; j < i + 3; j++)
        data[j] =
          ((data[j] - v) * (mode === "Magic Color" ? 1.2 : 1) + v) *
            gain *
            contrast -
          128 * (contrast - 1);
    }
}
