// Sauvola threshold with rolling column sums. Keep a ring of untouched
// luminance rows so writing results cannot influence later thresholds.
export function binary(data: Uint8ClampedArray, w: number, h: number) {
  const radius = Math.max(7, Math.min(75, Math.round(Math.min(w, h) / 40)));
  const rows = 2 * radius + 1;
  const ring = new Uint8Array(rows * w),
    sum = new Uint32Array(w),
    squares = new Uint32Array(w);
  function add(y: number) {
    if (y >= h) return;
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4,
        v = (data[i] + 2 * data[i + 1] + data[i + 2]) >> 2;
      ring[(y % rows) * w + x] = v;
      sum[x] += v;
      squares[x] += v * v;
    }
  }
  for (let j = 0; j < radius; j++) add(j);
  for (let y = 0; y < h; y++) {
    if (y > radius)
      for (let x = 0; x < w; x++) {
        const v = ring[((y - radius - 1) % rows) * w + x];
        sum[x] -= v;
        squares[x] -= v * v;
      }
    add(y + radius);
    const height = Math.min(y + radius + 1, h) - Math.max(y - radius, 0);
    let a = 0,
      b = 0;
    for (let x = 0; x < Math.min(radius, w); x++) {
      a += sum[x];
      b += squares[x];
    }
    for (let x = 0; x < w; x++) {
      if (x > radius) {
        a -= sum[x - radius - 1];
        b -= squares[x - radius - 1];
      }
      if (x + radius < w) {
        a += sum[x + radius];
        b += squares[x + radius];
      }
      const n =
        height * (Math.min(x + radius + 1, w) - Math.max(x - radius, 0));
      const mean = a / n,
        sd = Math.sqrt(Math.max(0, b / n - mean * mean));
      const threshold = Math.max(42, mean * (1 + 0.18 * (sd / 128 - 1)));
      const i = (y * w + x) * 4;
      data[i] =
        data[i + 1] =
        data[i + 2] =
          ring[(y % rows) * w + x] < threshold ? 0 : 255;
    }
  }
}
