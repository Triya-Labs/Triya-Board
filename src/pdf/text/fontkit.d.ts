/**
 * The parts of fontkit the PDF engine uses. fontkit ships no types of its own for its
 * `core` and `formats` entries; these are written from its documentation.
 */
declare module "fontkit/core" {
  export interface Glyph {
    readonly id: number;
    readonly advanceWidth: number;
    /** The characters the glyph stands for: more than one for a ligature. */
    readonly codePoints: readonly number[];
  }
  export interface GlyphPosition {
    readonly xAdvance: number;
    readonly yAdvance: number;
    readonly xOffset: number;
    readonly yOffset: number;
  }
  export interface GlyphRun {
    readonly glyphs: readonly Glyph[];
    readonly positions: readonly GlyphPosition[];
    readonly advanceWidth: number;
  }
  export interface Font {
    readonly postscriptName: string | null;
    readonly unitsPerEm: number;
    readonly ascent: number;
    readonly descent: number;
    readonly capHeight: number;
    readonly xHeight: number;
    readonly italicAngle: number;
    readonly numGlyphs: number;
    readonly bbox: {
      readonly minX: number;
      readonly minY: number;
      readonly maxX: number;
      readonly maxY: number;
    };
    readonly characterSet: readonly number[];
    hasGlyphForCodePoint(codePoint: number): boolean;
    glyphForCodePoint(codePoint: number): Glyph;
    getGlyph(id: number): Glyph;
    layout(text: string): GlyphRun;
  }
  export function create(buffer: Uint8Array): Font;
  export function registerFormat(format: unknown): void;
}

declare module "fontkit/formats/WOFF2Font" {
  export const WOFF2Font: unknown;
}

declare module "fontkit/formats/TTFFont" {
  export const TTFFont: unknown;
}
