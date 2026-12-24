import { test, expect } from "vitest";
import { enhance, modes } from "./tone";
for (const mode of modes)
  test(mode + " retains alpha", () => {
    const data = new Uint8ClampedArray([
      180, 180, 180, 255, 180, 30, 24, 255, 0, 0, 0, 255,
    ]);
    enhance(data, 3, 1, mode);
    expect(data[3]).toBe(255);
    if (mode === "Optical Scan") {
      expect(data[0]).toBeGreaterThan(220);
      expect(Array.from(data.slice(4))).toEqual([
        180, 30, 24, 255, 0, 0, 0, 255,
      ]);
    }
  });

test("optical scan balances uneven light without erasing ink or colored stamps", () => {
  const pixels = new Uint8ClampedArray(96 * 32 * 4);
  for (let i = 0; i < pixels.length; i += 4) {
    const v = (i / 4) % 96 < 48 ? 160 : 225;
    pixels.set([v, v, v, 255], i);
  }
  pixels.set([255, 255, 255, 255, 40, 40, 40, 255, 150, 20, 60, 255]);
  enhance(pixels, 96, 32, "Optical Scan");
  expect(Math.abs(pixels[40] - pixels[340])).toBeLessThan(5);
  expect(pixels[40]).toBeGreaterThan(240);
  expect(pixels[4]).toBeLessThan(50);
  expect([...pixels.slice(8, 12)]).toEqual([150, 20, 60, 255]);
});
