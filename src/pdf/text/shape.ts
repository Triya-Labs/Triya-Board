import type { Font } from "./openFont";

/**
 * Shaping (ARCHITECTURE §8.1, the text emitter): which glyphs a line of text is drawn with and
 * where each one sits. A font is more than a table of letters: "fi" may be one joined glyph, "AV"
 * may be pulled together. The canvas applies all of that, so the PDF must too, or its text
 * would sit in other places than the canvas's. fontkit works it out from the font's own tables.
 *
 * Lengths here are in em: multiples of the font size.
 */

/** An opened font file. */
export interface LoadedFont {
  readonly url: string;
  readonly font: Font;
}

export interface ShapedGlyph {
  readonly font: LoadedFont;
  /** The glyph's number in its font file. */
  readonly glyphId: number;
  /** The characters the glyph stands for: two or more for a ligature. */
  readonly text: string;
  /** How far the font itself moves on after this glyph. */
  readonly advance: number;
  /** Where the glyph is drawn, from the start of the line and from the baseline (up is positive). */
  readonly x: number;
  readonly y: number;
}

export interface ShapedLine {
  readonly glyphs: readonly ShapedGlyph[];
  /** The width of the line: where the glyph after the last would start. */
  readonly width: number;
  /**
   * True when the glyphs stand where a canvas that sets type on whole pixels has them, off the
   * font's own steps: the PDF then writes each step as character spacing (see the text emitter).
   */
  readonly spaced?: boolean;
}

export type ShapeResult =
  | { readonly ok: true; readonly line: ShapedLine }
  | { readonly ok: false; readonly reason: string };

/**
 * How far shaping reaches. Chromium shapes a line word by word, so nothing is pulled together
 * across a space; other browsers shape the whole run. Which one the canvas did shows in the
 * width of its line, and the engine takes the one that gives that width.
 */
export type ShapeReach = "words" | "run";

/** The font file the canvas draws a character with, or undefined when the app has none for it. */
export type FontResolver = (codePoint: number) => LoadedFont | undefined;

/** Splits a stretch of text at its spaces, each space a piece of its own. */
function words(text: string): string[] {
  return text.split(/( )/).filter((piece) => piece !== "");
}

export function shapeLine(text: string, resolve: FontResolver, reach: ShapeReach): ShapeResult {
  // Neighbouring characters drawn with the same font file are shaped together.
  const stretches: { font: LoadedFont; text: string }[] = [];
  for (const character of text) {
    const font = resolve(character.codePointAt(0) ?? 0);
    if (!font) {
      return { ok: false, reason: `no bundled font has "${character}"` };
    }
    const last = stretches.at(-1);
    if (last && last.font === font) last.text += character;
    else stretches.push({ font, text: character });
  }

  const glyphs: ShapedGlyph[] = [];
  let pen = 0;
  for (const stretch of stretches) {
    const { font } = stretch.font;
    const em = font.unitsPerEm;
    for (const piece of reach === "words" ? words(stretch.text) : [stretch.text]) {
      const run = font.layout(piece);
      let drawn = "";
      for (const [index, glyph] of run.glyphs.entries()) {
        const position = run.positions[index];
        if (!position) return { ok: false, reason: "the font gave a glyph no place" };
        if (position.yAdvance !== 0)
          return { ok: false, reason: "the text does not run along a line" };
        const stands = String.fromCodePoint(...glyph.codePoints);
        if (stands === "") {
          return { ok: false, reason: "a glyph stands for no character" };
        }
        drawn += stands;
        glyphs.push({
          font: stretch.font,
          glyphId: glyph.id,
          text: stands,
          advance: glyph.advanceWidth / em,
          x: pen + position.xOffset / em,
          y: position.yOffset / em,
        });
        pen += position.xAdvance / em;
      }
      // Every character must be found again in the glyphs, in order, or the text taken out of
      // the PDF would not be the text on the canvas.
      if (drawn !== piece) {
        return { ok: false, reason: "the glyphs do not spell the text" };
      }
    }
  }
  return { ok: true, line: { glyphs, width: pen } };
}
