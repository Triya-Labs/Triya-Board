import { describe, expect, it } from "vitest";
import { alphaName, binaryString, num, pdfName } from "./pdfObjects";
import { parseColour } from "./text/colour";
import { toUnicodeCMap } from "./text/embed";

describe("what the engine writes into a PDF by hand", () => {
  it("writes numbers as plain decimals", () => {
    expect(num(12)).toBe("12");
    expect(num(0.5)).toBe("0.5");
    expect(num(1 / 3)).toBe("0.3333");
    expect(num(-0.00001)).toBe("0");
    expect(num(1e-7)).toBe("0");
    expect(num(1234567.891)).toBe("1234567.891");
    expect(() => num(Number.NaN)).toThrow();
  });

  it("writes names with anything unusual by its code", () => {
    expect(pdfName("AAAAAB+Nunito-Regular")).toBe("AAAAAB+Nunito-Regular");
    expect(pdfName("Lilita One")).toBe("Lilita#20One");
    expect(pdfName("A/B(C)")).toBe("A#2fB#28C#29");
  });

  it("names an opacity by its thousandths", () => {
    expect(alphaName(0.5)).toBe("TbA500");
    expect(alphaName(0.123456)).toBe("TbA123");
  });

  it("keeps bytes as they are, however many", () => {
    const bytes = new Uint8Array(70_000).map((_, index) => index % 256);
    const text = binaryString(bytes);
    expect(text).toHaveLength(70_000);
    expect(text.charCodeAt(255)).toBe(255);
    expect(text.charCodeAt(69_999)).toBe(69_999 % 256);
  });

  it("says which characters each code stands for, also beyond the first 65 536", () => {
    const map = toUnicodeCMap([
      [1, "A"],
      [2, "fi"],
      [3, "👍"],
    ]);
    expect(map).toContain("3 beginbfchar");
    expect(map).toContain("<0001> <0041>");
    expect(map).toContain("<0002> <00660069>");
    expect(map).toContain("<0003> <D83DDC4D>");
    // At most a hundred to a block.
    const many = toUnicodeCMap(
      Array.from({ length: 250 }, (_, index) => [index + 1, "x"] as const),
    );
    expect(many.match(/beginbfchar/g)).toHaveLength(3);
  });

  it("reads the colours Excalidraw writes", () => {
    expect(parseColour("#1e1e1e")).toEqual({ rgb: [30 / 255, 30 / 255, 30 / 255], alpha: 1 });
    expect(parseColour("#F00")).toEqual({ rgb: [1, 0, 0], alpha: 1 });
    expect(parseColour("#ff000080")?.alpha).toBeCloseTo(0.502, 3);
    expect(parseColour("transparent")).toEqual({ rgb: [0, 0, 0], alpha: 0 });
    expect(parseColour("rgb(1, 2, 3)")).toBeUndefined();
    expect(parseColour(undefined)).toBeUndefined();
  });
});
