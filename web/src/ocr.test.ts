import { describe, expect, it } from "vitest";
import { correctWord, locateWords, type Recognition } from "./ocr";

const bbox = { x0: 1, y0: 2, x1: 10, y1: 20 };
function result(text: string, values: string[]): Recognition {
  return {
    text,
    lang: "eng+ara+fra",
    width: 200,
    height: 300,
    confidence: 80,
    words: locateWords(
      text,
      values.map((text) => ({ text, bbox, confidence: 60 })),
    ),
  };
}

describe("reviewed OCR", () => {
  it("updates the selected occurrence while retaining layout and raw text", () => {
    const before = result("Date 101\nTotal 101\n", [
      "Date",
      "101",
      "Total",
      "101",
    ]);
    const after = correctWord(correctWord(before, 1, "1010"), 3, "102");
    expect(after.raw).toBe(before.text);
    expect(after.text).toBe("Date 1010\nTotal 102\n");
    expect(after.words.map((word) => word.text)).toEqual([
      "Date",
      "1010",
      "Total",
      "102",
    ]);
    expect(after.words[3].bbox).toEqual(bbox);
    expect(before.raw).toBeUndefined();
  });

  it("preserves accents and logical Arabic order", () => {
    const before = result("facture المبلغ", ["facture", "المبلغ"]);
    expect(correctWord(before, 0, "référence").text).toBe("référence المبلغ");
  });

  it("rejects ambiguously aligned and multiword changes", () => {
    const wrongOrder = result("second first", ["first", "second"]);
    expect(() => correctWord(wrongOrder, 0, "another")).toThrow(
      "cannot be aligned",
    );
    expect(() => correctWord(result("one", ["one"]), 0, "two words")).toThrow(
      "without spaces",
    );
  });
});
