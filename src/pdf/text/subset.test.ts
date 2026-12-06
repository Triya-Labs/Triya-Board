import { describe, expect, it } from "vitest";
import { fontFiles, TEXT_FAMILIES } from "./fontFiles.testSupport";
import { openFont } from "./openFont";
import { emptyFontFile, encodeGlyph, FontSubset, glyphContours } from "./subset";

interface WithPath {
  readonly path: {
    toSVG(): string;
    readonly commands: readonly { command: string; args: number[] }[];
  };
  readonly advanceWidth: number;
}

/**
 * A glyph's outline, contour by contour. A font file may end a contour with its first point
 * said again; closing the contour draws the same line, so that point is not part of the shape.
 */
const outline = (glyph: unknown) =>
  (glyph as WithPath).path.toSVG().replace(/M(-?[\d.]+ -?[\d.]+)([^MZ]*?)L\1Z/g, "M$1$2Z");

describe("glyph outlines", () => {
  it("keeps the points of a contour and drops what TrueType leaves unsaid", () => {
    const contours = glyphContours([
      { command: "moveTo", args: [0, 0] },
      { command: "lineTo", args: [100, 0] },
      { command: "quadraticCurveTo", args: [150, 0, 150, 50] },
      // A point half-way between two control points is implied.
      { command: "quadraticCurveTo", args: [150, 100, 100, 100] },
      { command: "lineTo", args: [0, 0] },
      { command: "closePath", args: [] },
    ]);
    expect(contours).toEqual([
      [
        { x: 0, y: 0, onCurve: true },
        { x: 100, y: 0, onCurve: true },
        { x: 150, y: 0, onCurve: false },
        { x: 150, y: 100, onCurve: false },
        { x: 100, y: 100, onCurve: true },
      ],
    ]);
  });

  it("writes an empty glyph as no bytes", () => {
    const space = encodeGlyph({ advanceWidth: 512, path: { commands: [] } });
    expect(space.bytes).toHaveLength(0);
    expect(space.advance).toBe(512);
  });

  it("refuses outlines that are not TrueType's", () => {
    expect(() =>
      encodeGlyph({
        advanceWidth: 500,
        path: {
          commands: [
            { command: "moveTo", args: [0, 0] },
            { command: "bezierCurveTo", args: [1, 2, 3, 4, 5, 6] },
          ],
        },
      }),
    ).toThrow(/not TrueType/);
  });
});

describe("font subsets", () => {
  // Every family but the Chinese one whole; of that one, with its 209 files, a sample.
  const files = Object.keys(TEXT_FAMILIES).flatMap((family) => {
    const all = fontFiles(family);
    return family === "Xiaolai" ? all.filter((_, index) => index % 30 === 0) : all;
  });

  it.each(files.map((file) => [file.family, file.name, file] as const))(
    "%s %s: every glyph in the subset is the font's own, shape and width",
    (_family, _name, file) => {
      const font = openFont(file.read());
      const subset = new FontSubset(font);
      const step = Math.max(1, Math.floor(font.numGlyphs / 400));
      const taken: [glyph: number, place: number][] = [];
      for (let glyph = 0; glyph < font.numGlyphs; glyph += step) {
        taken.push([glyph, subset.includeGlyph(glyph)]);
      }
      const again = openFont(subset.encode());
      expect(again.unitsPerEm).toBe(font.unitsPerEm);
      for (const [glyph, place] of taken) {
        const original = font.getGlyph(glyph);
        const copy = again.getGlyph(place);
        expect(copy.advanceWidth, `advance of glyph ${glyph}`).toBe(
          Math.round(original.advanceWidth),
        );
        expect(outline(copy), `outline of glyph ${glyph}`).toBe(outline(original));
      }
    },
  );

  it("gives a glyph the same place however often it is asked for", () => {
    const [file] = fontFiles("Nunito");
    if (!file) throw new Error("no font file");
    const font = openFont(fontFiles("Cascadia")[0]?.read() ?? file.read());
    const subset = new FontSubset(font);
    const first = subset.includeGlyph(40);
    expect(subset.includeGlyph(41)).toBe(first + 1);
    expect(subset.includeGlyph(40)).toBe(first);
    // Glyph 0, "no such glyph", is always there and always first.
    expect(subset.includeGlyph(0)).toBe(0);
  });

  it("makes a font file with one glyph that draws nothing", () => {
    const font = openFont(emptyFontFile());
    expect(font.numGlyphs).toBe(1);
    expect(outline(font.getGlyph(0))).toBe("");
    expect(font.getGlyph(0).advanceWidth).toBe(1000);
  });
});
