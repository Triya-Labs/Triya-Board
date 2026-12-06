import type { FontFaceSource } from "../types";

/**
 * Which font file the canvas draws a character with (ARCHITECTURE §8.2). The canvas is given a
 * list of font families; each family is one or more files, each for a range of characters. The
 * browser takes the first family that has a file for the character. This module answers the
 * same question from the same data, so the PDF embeds the very file the canvas drew with.
 *
 * Pure: no fonts are opened here.
 */

export interface CodeRange {
  readonly from: number;
  readonly to: number;
}

/** A CSS `unicode-range` as ranges of code points. Empty, or anything unreadable, means all. */
export function parseUnicodeRange(css: string): readonly CodeRange[] | undefined {
  const ranges: CodeRange[] = [];
  for (const part of css.split(",")) {
    const text = part.trim();
    if (text === "") continue;
    const match = /^U\+([0-9A-F?]{1,6})(?:-([0-9A-F]{1,6}))?$/i.exec(text);
    if (!match?.[1]) return undefined;
    const first = match[1];
    if (first.includes("?")) {
      ranges.push({
        from: Number.parseInt(first.replaceAll("?", "0"), 16),
        to: Number.parseInt(first.replaceAll("?", "F"), 16),
      });
    } else {
      const from = Number.parseInt(first, 16);
      ranges.push({ from, to: match[2] ? Number.parseInt(match[2], 16) : from });
    }
  }
  if (ranges.length === 0) return undefined;
  if (ranges.some((range) => range.from === 0 && range.to >= 0x10ffff)) return undefined;
  return ranges;
}

/** The family names of a CSS `font-family` list, in order, without their quotes. */
export function parseFontFamilies(css: string): string[] {
  return css
    .split(",")
    .map((name) => name.trim().replace(/^(['"])(.*)\1$/, "$2"))
    .filter((name) => name !== "");
}

/**
 * Families the canvas takes from the device, with the bundled family that has the same widths.
 * Excalidraw's "Helvetica" is the device's own Helvetica or its stand-in (Arial, Liberation
 * Sans), which all share their letter widths; the PDF cannot embed a device's font, so it uses
 * the bundled Liberation Sans, and only where the canvas's line is exactly as wide.
 */
export const DEVICE_FAMILY_STAND_INS: Readonly<Record<string, string>> = {
  Helvetica: "Liberation Sans",
};

export interface IndexedFace {
  readonly url: string;
  readonly family: string;
  /** Undefined: every character. */
  readonly ranges: readonly CodeRange[] | undefined;
}

const normalise = (family: string) => family.trim().replace(/^(['"])(.*)\1$/, "$2");

function covers(face: IndexedFace, codePoint: number): boolean {
  return (
    face.ranges === undefined ||
    face.ranges.some((range) => codePoint >= range.from && codePoint <= range.to)
  );
}

export class FaceIndex {
  private readonly byFamily = new Map<string, IndexedFace[]>();

  constructor(faces: readonly FontFaceSource[]) {
    for (const face of faces) {
      const family = normalise(face.family);
      const list = this.byFamily.get(family) ?? [];
      list.push({ url: face.url, family, ranges: parseUnicodeRange(face.unicodeRange) });
      this.byFamily.set(family, list);
    }
  }

  /** Whether the family is one whose files the app has. */
  isBundled(family: string): boolean {
    return this.byFamily.has(family) || DEVICE_FAMILY_STAND_INS[family] !== undefined;
  }

  /**
   * The files that may draw a character, best first: for each family in order the file whose
   * range holds the character. Where two files of a family both do, the one declared later
   * wins, as in CSS. A file can still lack the glyph; the next one is then tried.
   */
  candidates(families: readonly string[], codePoint: number): IndexedFace[] {
    const found: IndexedFace[] = [];
    for (const name of families) {
      const faces =
        this.byFamily.get(name) ?? this.byFamily.get(DEVICE_FAMILY_STAND_INS[name] ?? "");
      if (!faces) continue;
      for (let index = faces.length - 1; index >= 0; index -= 1) {
        const face = faces[index];
        if (face && covers(face, codePoint)) found.push(face);
      }
    }
    return found;
  }
}
