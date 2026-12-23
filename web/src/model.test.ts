import { test, expect } from "vitest";
import { limits } from "./model";
test("reject oversized batches before decoding", () => {
  limits(50, 100 * 1024 ** 2);
  expect(() => limits(51, 1)).toThrow();
  expect(() => limits(1, 100 * 1024 ** 2 + 1)).toThrow();
});
