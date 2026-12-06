import { describe, expect, it } from "vitest";
import { FaceIndex, parseFontFamilies, parseUnicodeRange } from "./faces";

describe("parseUnicodeRange", () => {
  it("reads single code points, ranges and wildcards", () => {
    expect(parseUnicodeRange("U+20-7E, U+A0, u+4??")).toEqual([
      { from: 0x20, to: 0x7e },
      { from: 0xa0, to: 0xa0 },
      { from: 0x400, to: 0x4ff },
    ]);
  });

  it("takes an empty, whole or unreadable range as every character", () => {
    expect(parseUnicodeRange("")).toBeUndefined();
    expect(parseUnicodeRange("U+0-10FFFF")).toBeUndefined();
    expect(parseUnicodeRange("latin")).toBeUndefined();
  });
});

describe("parseFontFamilies", () => {
  it("lists the families in order, without quotes", () => {
    expect(parseFontFamilies('Excalifont, Xiaolai, "Segoe UI Emoji"')).toEqual([
      "Excalifont",
      "Xiaolai",
      "Segoe UI Emoji",
    ]);
    expect(parseFontFamilies("Lilita One, sans-serif")).toEqual(["Lilita One", "sans-serif"]);
  });
});

describe("FaceIndex", () => {
  const index = new FaceIndex([
    { family: "Nunito", url: "/nunito-cyrillic.woff2", unicodeRange: "U+400-45F" },
    { family: "Nunito", url: "/nunito-latin.woff2", unicodeRange: "U+0-FF, U+131" },
    { family: '"Liberation Sans"', url: "/liberation.woff2", unicodeRange: "U+0-10FFFF" },
    { family: "Xiaolai", url: "/xiaolai-1.woff2", unicodeRange: "U+4E00-4EFF" },
  ]);
  const urls = (families: string[], character: string) =>
    index.candidates(families, character.codePointAt(0) ?? 0).map((face) => face.url);

  it("finds the file of the first family that holds the character", () => {
    expect(urls(["Nunito", "Segoe UI Emoji"], "A")).toEqual(["/nunito-latin.woff2"]);
    expect(urls(["Nunito", "Segoe UI Emoji"], "Ж")).toEqual(["/nunito-cyrillic.woff2"]);
  });

  it("goes on to the next family, in the order the canvas tries them", () => {
    expect(urls(["Excalifont", "Xiaolai"], "三")).toEqual(["/xiaolai-1.woff2"]);
    expect(urls(["Nunito", "Liberation Sans"], "A")).toEqual([
      "/nunito-latin.woff2",
      "/liberation.woff2",
    ]);
  });

  it("has no file for a character only a font of the device could draw", () => {
    expect(urls(["Nunito", "Segoe UI Emoji"], "✅")).toEqual([]);
    expect(index.isBundled("Segoe UI Emoji")).toBe(false);
  });

  it("stands Liberation Sans in for the device's Helvetica", () => {
    expect(urls(["Helvetica"], "A")).toEqual(["/liberation.woff2"]);
    expect(index.isBundled("Helvetica")).toBe(true);
  });
});
