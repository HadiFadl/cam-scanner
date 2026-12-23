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
export function enhance(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  mode: Mode,
) {
  const local = ![
    "Original",
    "Grayscale",
    "Photo Enhance",
    "Magic Color",
  ].includes(mode);
  const grid = 32,
    cols = Math.ceil(w / grid),
    rows = Math.ceil(h / grid);
  const light = new Float32Array(cols * rows);
  if (local)
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = 4 * (y * w + x),
          b = (y >> 5) * cols + (x >> 5);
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
      if (mode === "Grayscale" || mode === "Black & White") {
        data[i] =
          data[i + 1] =
          data[i + 2] =
            mode === "Grayscale" ? v : v < bg(x, y) * 0.8 ? 0 : 255;
        continue;
      }
      if (local && Math.max(r, g, b) - Math.min(r, g, b) > 22) continue;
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
