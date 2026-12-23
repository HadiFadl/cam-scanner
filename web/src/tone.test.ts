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
