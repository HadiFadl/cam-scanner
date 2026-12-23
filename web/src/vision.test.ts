import { test, expect } from "vitest";
import { valid } from "./vision";
test("crop requires clockwise convex geometry within source bounds", () => {
  expect(
    valid([
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ]),
  ).toBe(true);
  expect(
    valid([
      [0, 0],
      [1, 1],
      [1, 0],
      [0, 1],
    ]),
  ).toBe(false);
  expect(
    valid([
      [0, 0],
      [1, 0],
      [1, 0],
      [0, 1],
    ]),
  ).toBe(false);
  expect(
    valid([
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 2],
    ]),
  ).toBe(false);
});
