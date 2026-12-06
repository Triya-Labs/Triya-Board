import type { Font } from "fontkit/core";

/**
 * A font file cut down to the glyphs a document uses (ARCHITECTURE §8.2): a TrueType file with
 * the six tables a PDF needs of an embedded font, and nothing else.
 *
 * The canvas's fonts are WOFF2 files, which hold their outlines in a packed form. The glyphs
 * are therefore written again from the outlines as fontkit reads them: the same points, on
 * and off the curve, so the shapes in the PDF are the font's own. (fontkit's own subsetting
 * copies bytes from a table a WOFF2 file does not have, and writes glyphs that are not the
 * font's.) Instructions for small screens are left out: a PDF reader does not use them.
 */

interface PathCommand {
  readonly command: string;
  readonly args: readonly number[];
}

interface OutlineGlyph {
  readonly advanceWidth: number;
  readonly path: { readonly commands: readonly PathCommand[] };
}

interface OutlinePoint {
  readonly x: number;
  readonly y: number;
  readonly onCurve: boolean;
}

/** The contours of a glyph as TrueType holds them: points on the curve and control points. */
export function glyphContours(commands: readonly PathCommand[]): OutlinePoint[][] {
  const contours: OutlinePoint[][] = [];
  let contour: OutlinePoint[] = [];
  const close = () => {
    if (contour.length > 0) contours.push(tidyContour(contour));
    contour = [];
  };
  for (const { command, args } of commands) {
    const [a = 0, b = 0, c = 0, d = 0] = args;
    if (command === "moveTo") {
      close();
      contour.push({ x: a, y: b, onCurve: true });
    } else if (command === "lineTo") {
      contour.push({ x: a, y: b, onCurve: true });
    } else if (command === "quadraticCurveTo") {
      contour.push({ x: a, y: b, onCurve: false }, { x: c, y: d, onCurve: true });
    } else if (command === "closePath") {
      close();
    } else {
      throw new Error(`The font's outlines are not TrueType outlines (${command})`);
    }
  }
  close();
  return contours;
}

const samePlace = (a: OutlinePoint, b: OutlinePoint) => a.x === b.x && a.y === b.y;

/**
 * Takes out what a TrueType contour leaves unsaid: the last point when it is the first again,
 * and a point on the curve that lies exactly half-way between two control points. What is left
 * are the points the font file itself had, which are whole numbers.
 */
function tidyContour(points: readonly OutlinePoint[]): OutlinePoint[] {
  let contour = [...points];
  const first = contour[0];
  const last = contour.at(-1);
  if (contour.length > 1 && first && last?.onCurve && samePlace(first, last)) {
    contour = contour.slice(0, -1);
  }
  if (contour.length < 3) return contour.map(rounded);
  const kept = contour.filter((point, index) => {
    if (!point.onCurve) return true;
    const before = contour[(index - 1 + contour.length) % contour.length];
    const after = contour[(index + 1) % contour.length];
    if (!before || !after || before.onCurve || after.onCurve) return true;
    return !(point.x * 2 === before.x + after.x && point.y * 2 === before.y + after.y);
  });
  return kept.map(rounded);
}

const rounded = (point: OutlinePoint): OutlinePoint => ({
  x: Math.round(point.x),
  y: Math.round(point.y),
  onCurve: point.onCurve,
});

interface EncodedGlyph {
  readonly bytes: Uint8Array;
  readonly advance: number;
  readonly leftBearing: number;
  readonly points: number;
  readonly contours: number;
}

/** Writes numbers the way font files hold them: highest byte first. */
class Bytes {
  private readonly view: DataView;
  private at = 0;
  readonly bytes: Uint8Array;

  constructor(length: number) {
    this.bytes = new Uint8Array(length);
    this.view = new DataView(this.bytes.buffer);
  }

  u8(value: number): this {
    this.view.setUint8(this.at, value);
    this.at += 1;
    return this;
  }

  u16(value: number): this {
    this.view.setUint16(this.at, value & 0xffff);
    this.at += 2;
    return this;
  }

  i16(value: number): this {
    this.view.setInt16(this.at, value);
    this.at += 2;
    return this;
  }

  u32(value: number): this {
    this.view.setUint32(this.at, value >>> 0);
    this.at += 4;
    return this;
  }
}

const inInt16 = (value: number) => value >= -32768 && value <= 32767;

/** One glyph as the `glyf` table holds it. An empty glyph (a space) is no bytes at all. */
export function encodeGlyph(glyph: OutlineGlyph): EncodedGlyph {
  const contours = glyphContours(glyph.path.commands).filter((contour) => contour.length > 0);
  const points = contours.flat();
  const advance = Math.round(glyph.advanceWidth);
  if (points.length === 0) {
    return { bytes: new Uint8Array(0), advance, leftBearing: 0, points: 0, contours: 0 };
  }
  if (points.length > 0xffff || !points.every((point) => inInt16(point.x) && inInt16(point.y))) {
    throw new Error("A glyph's outline is larger than a font file can hold");
  }
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const length = 10 + contours.length * 2 + 2 + points.length * 5;
  const out = new Bytes(Math.ceil(length / 4) * 4);
  out.i16(contours.length);
  out
    .i16(Math.min(...xs))
    .i16(Math.min(...ys))
    .i16(Math.max(...xs))
    .i16(Math.max(...ys));
  let end = -1;
  for (const contour of contours) {
    end += contour.length;
    out.u16(end);
  }
  // No instructions.
  out.u16(0);
  // One flag a point: only "on the curve" is ever set, so every coordinate is a full number.
  for (const point of points) out.u8(point.onCurve ? 1 : 0);
  let last = 0;
  for (const point of points) {
    out.i16(point.x - last);
    last = point.x;
  }
  last = 0;
  for (const point of points) {
    out.i16(point.y - last);
    last = point.y;
  }
  return {
    bytes: out.bytes,
    advance,
    leftBearing: Math.min(...xs),
    points: points.length,
    contours: contours.length,
  };
}

function checksum(bytes: Uint8Array): number {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let sum = 0;
  for (let at = 0; at + 4 <= bytes.length; at += 4) sum = (sum + view.getUint32(at)) >>> 0;
  return sum;
}

/** The measures of a font as a whole that its file states. */
interface FontMeasures {
  readonly unitsPerEm: number;
  readonly flags: number;
  readonly xMin: number;
  readonly yMin: number;
  readonly xMax: number;
  readonly yMax: number;
  readonly lowestRecPPEM: number;
  readonly ascent: number;
  readonly descent: number;
  readonly lineGap: number;
}

/** The parts of fontkit's `head` and `hhea` tables that are copied over. */
interface FontTables {
  readonly head: Partial<Omit<FontMeasures, "unitsPerEm" | "ascent" | "descent" | "lineGap">>;
  readonly hhea: Partial<Pick<FontMeasures, "ascent" | "descent" | "lineGap">>;
}

export class FontSubset {
  private readonly font: Font;
  /** Glyph numbers of the font file, by their number in the subset. */
  private readonly order: number[] = [];
  private readonly place = new Map<number, number>();
  private readonly glyphs: EncodedGlyph[] = [];

  constructor(font: Font) {
    this.font = font;
    // Glyph 0 is the font's sign for "no such glyph", in every font file.
    this.includeGlyph(0);
  }

  /**
   * Takes a glyph into the subset and answers with its number there. Throws when the glyph's
   * outline cannot be written as TrueType.
   */
  includeGlyph(glyphId: number): number {
    const known = this.place.get(glyphId);
    if (known !== undefined) return known;
    const encoded = encodeGlyph(this.font.getGlyph(glyphId) as unknown as OutlineGlyph);
    const place = this.order.length;
    this.order.push(glyphId);
    this.glyphs.push(encoded);
    this.place.set(glyphId, place);
    return place;
  }

  /** The subset as a TrueType font file. */
  encode(): Uint8Array {
    const { head, hhea } = this.font as unknown as FontTables;
    return writeFontFile(this.glyphs, {
      unitsPerEm: this.font.unitsPerEm,
      flags: head.flags ?? 0,
      xMin: head.xMin ?? 0,
      yMin: head.yMin ?? 0,
      xMax: head.xMax ?? 0,
      yMax: head.yMax ?? 0,
      lowestRecPPEM: head.lowestRecPPEM ?? 8,
      ascent: hhea.ascent ?? this.font.ascent,
      descent: hhea.descent ?? this.font.descent,
      lineGap: hhea.lineGap ?? 0,
    });
  }
}

/** A font file with one glyph that draws nothing: the font of text that is not to be seen. */
export function emptyFontFile(): Uint8Array {
  return writeFontFile(
    [{ bytes: new Uint8Array(0), advance: 1000, leftBearing: 0, points: 0, contours: 0 }],
    {
      unitsPerEm: 1000,
      flags: 0,
      xMin: 0,
      yMin: -250,
      xMax: 1000,
      yMax: 1000,
      lowestRecPPEM: 8,
      ascent: 1000,
      descent: -250,
      lineGap: 0,
    },
  );
}

function writeFontFile(glyphs: readonly EncodedGlyph[], font: FontMeasures): Uint8Array {
  const count = glyphs.length;

  const glyfLength = glyphs.reduce((sum, glyph) => sum + glyph.bytes.length, 0);
  // A font of empty glyphs still has the table: some readers take a table of no bytes for none.
  const glyf = new Uint8Array(Math.max(4, glyfLength));
  const loca = new Bytes((count + 1) * 4);
  let offset = 0;
  for (const glyph of glyphs) {
    loca.u32(offset);
    glyf.set(glyph.bytes, offset);
    offset += glyph.bytes.length;
  }
  loca.u32(offset);

  const hmtx = new Bytes(count * 4);
  for (const glyph of glyphs) hmtx.u16(glyph.advance).i16(glyph.leftBearing);

  const head = new Bytes(54);
  head.u16(1).u16(0); // version 1.0
  head.u32(0x00010000); // the font's own revision: not kept
  head.u32(0); // the file's checksum, filled in below
  head.u32(0x5f0f3cf5);
  head.u16(font.flags).u16(font.unitsPerEm);
  head.u32(0).u32(0).u32(0).u32(0); // made and changed: no dates
  head.i16(font.xMin).i16(font.yMin).i16(font.xMax).i16(font.yMax);
  head.u16(0); // plain style
  head.u16(font.lowestRecPPEM);
  head.i16(2); // left to right
  head.i16(1); // long offsets in `loca`
  head.i16(0);

  const hhea = new Bytes(36);
  hhea.u32(0x00010000);
  hhea.i16(font.ascent).i16(font.descent).i16(font.lineGap);
  hhea.u16(Math.max(0, ...glyphs.map((glyph) => glyph.advance)));
  hhea.i16(Math.min(0, ...glyphs.map((glyph) => glyph.leftBearing)));
  hhea.i16(0); // smallest right bearing: not used by a PDF reader
  hhea.i16(font.xMax);
  hhea.i16(1).i16(0).i16(0); // upright
  hhea.i16(0).i16(0).i16(0).i16(0);
  hhea.i16(0);
  hhea.u16(count);

  const maxp = new Bytes(32);
  maxp.u32(0x00010000).u16(count);
  maxp.u16(Math.max(0, ...glyphs.map((glyph) => glyph.points)));
  maxp.u16(Math.max(0, ...glyphs.map((glyph) => glyph.contours)));
  maxp.u16(0).u16(0); // no glyphs made of other glyphs
  maxp.u16(2).u16(0).u16(0).u16(0).u16(0).u16(0).u16(0).u16(0).u16(0);

  // In the order of their names, as a font file lists them.
  const parts: (readonly [string, Uint8Array])[] = [
    ["glyf", glyf],
    ["head", head.bytes],
    ["hhea", hhea.bytes],
    ["hmtx", hmtx.bytes],
    ["loca", loca.bytes],
    ["maxp", maxp.bytes],
  ];
  const headerLength = 12 + parts.length * 16;
  const padded = (length: number) => Math.ceil(length / 4) * 4;
  const total = headerLength + parts.reduce((sum, [, bytes]) => sum + padded(bytes.length), 0);
  const file = new Uint8Array(total);
  const header = new Bytes(headerLength);
  const power = 2 ** Math.floor(Math.log2(parts.length));
  header.u32(0x00010000).u16(parts.length);
  header
    .u16(power * 16)
    .u16(Math.log2(power))
    .u16(parts.length * 16 - power * 16);
  let at = headerLength;
  let headAt = 0;
  for (const [name, bytes] of parts) {
    const whole = new Uint8Array(padded(bytes.length));
    whole.set(bytes);
    for (const letter of name) header.u8(letter.charCodeAt(0));
    header.u32(checksum(whole)).u32(at).u32(bytes.length);
    file.set(whole, at);
    if (name === "head") headAt = at;
    at += whole.length;
  }
  file.set(header.bytes, 0);
  // The whole file must add up to a fixed number; `head` holds what makes it so.
  const adjustment = (0xb1b0afba - checksum(file)) >>> 0;
  new DataView(file.buffer).setUint32(headAt + 8, adjustment);
  return file;
}
