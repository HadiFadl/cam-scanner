import { expect, test } from "vitest";
import { analyze } from "./scan";

// Deterministic projection stress test. These are line patterns, not a photo dataset.
function sheet(degrees: number, seed: number) {
  const width = 380 + (seed % 7) * 10,
    height = 660;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  const m = Math.tan((degrees * Math.PI) / 180);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const dy = Math.round(y - (x - width / 2) * m);
      const row = dy % (16 + (seed % 7)),
        col = (x + dy - row) % 9;
      const ink =
        x > 40 &&
        x < width - 45 &&
        dy > 80 &&
        dy < 570 &&
        row < 6 &&
        col < 5 &&
        (x + seed) % 47 < 39;
      const shade = ink
        ? 45 + (seed % 64)
        : 250 - Math.floor(((seed % 75) * x) / width);
      const i = (y * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = shade;
    }
  return { width, height, data } as ImageData;
}
test("200 synthetic tilt controls including straight pages", () => {
  const errors: number[] = [];
  for (let n = 0; n < 200; n++) {
    const angle = n < 40 ? 0 : (((n * 137) % 1600) - 800) / 100;
    const detected = analyze(sheet(angle, n));
    expect(detected).not.toBeNull();
    errors.push(Math.abs(angle + detected!));
  }
  const falseRotations = errors.slice(0, 40).filter((e) => e > 0).length;
  errors.sort((a, b) => a - b);
  console.info({
    median: errors[100],
    p95: errors[190],
    worst: errors[199],
    falseRotations,
  });
  expect(falseRotations).toBe(0);
  expect(errors[100]).toBeLessThanOrEqual(0.2);
  expect(errors[190]).toBeLessThanOrEqual(0.3);
}, 30000);
