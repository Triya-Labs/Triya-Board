import type { ObjectWriter, WritableFont } from "../pdfObjects";
import { binaryString, num, pdfName } from "../pdfObjects";
import type { LoadedFont, ShapedGlyph } from "./shape";
import { emptyFontFile, FontSubset } from "./subset";

/**
 * Fonts as the PDF holds them (ARCHITECTURE §8.2): each font file the canvas drew with is cut
 * down to the glyphs the document uses and embedded as TrueType, with the table that turns
 * glyphs back into characters. That table is what makes the text selectable and searchable
 * (OUT-1).
 *
 * A glyph is written under a code of the engine's own, one for each pair of glyph and
 * characters. One glyph can stand for different characters (a Latin A and a Greek Α often
 * share one), and each must come back out as the character that was typed.
 */

const hex4 = (value: number) => value.toString(16).toUpperCase().padStart(4, "0");

/** Characters as UTF-16, as a PDF's character table writes them. */
function utf16Hex(text: string): string {
  let hex = "";
  for (let index = 0; index < text.length; index += 1) hex += hex4(text.charCodeAt(index));
  return hex;
}

/** The table that says which characters each code stands for. */
export function toUnicodeCMap(entries: readonly (readonly [code: number, text: string])[]): string {
  const blocks: string[] = [];
  for (let at = 0; at < entries.length; at += 100) {
    const block = entries.slice(at, at + 100);
    blocks.push(
      `${block.length} beginbfchar`,
      ...block.map(([code, text]) => `<${hex4(code)}> <${utf16Hex(text)}>`),
      "endbfchar",
    );
  }
  return [
    "/CIDInit /ProcSet findresource begin",
    "12 dict begin",
    "begincmap",
    "/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def",
    "/CMapName /Adobe-Identity-UCS def",
    "/CMapType 2 def",
    "1 begincodespacerange",
    "<0000> <FFFF>",
    "endcodespacerange",
    ...blocks,
    "endcmap",
    "CMapName currentdict /CMap defineresource pop",
    "end",
    "end",
  ].join("\n");
}

/** Six capital letters from a number: the tag a subset font's name starts with. */
function subsetTag(index: number): string {
  let tag = "";
  let rest = index + 1;
  for (let place = 0; place < 6; place += 1) {
    tag = String.fromCharCode(65 + (rest % 26)) + tag;
    rest = Math.floor(rest / 26);
  }
  return tag;
}

/** Which code maps to which glyph of the embedded file, two bytes a code. */
function codeToGlyphMap(glyphOfCode: readonly number[]): string {
  const bytes = new Uint8Array(glyphOfCode.length * 2);
  glyphOfCode.forEach((glyph, code) => {
    bytes[code * 2] = glyph >> 8;
    bytes[code * 2 + 1] = glyph & 0xff;
  });
  return binaryString(bytes);
}

interface Code {
  readonly code: number;
  /** The glyph's number in the canvas's font file. */
  readonly glyphId: number;
  /** The glyph's number in the subset file. */
  readonly subsetGlyph: number;
  readonly text: string;
  /** The glyph's own advance, in thousandths of an em. */
  readonly width: number;
}

export interface EmbeddedGlyph {
  readonly glyphId: number;
  readonly subsetGlyph: number;
  readonly text: string;
  readonly width: number;
}

/** One font file of the canvas, as far as the document uses it. */
export class EmbeddedFont implements WritableFont {
  readonly resourceName: string;
  private readonly source: LoadedFont;
  private readonly subset: FontSubset;
  private readonly codes = new Map<string, Code>();
  private readonly index: number;

  constructor(source: LoadedFont, index: number) {
    this.source = source;
    this.index = index;
    this.resourceName = `TbF${index + 1}`;
    this.subset = new FontSubset(source.font);
  }

  /**
   * Why a glyph of this font cannot be embedded, or undefined when it can: its outline is of
   * a kind the subset file does not hold.
   */
  glyphProblem(glyphId: number): string | undefined {
    try {
      this.subset.includeGlyph(glyphId);
      return undefined;
    } catch (error) {
      return error instanceof Error ? error.message : "the glyph cannot be embedded";
    }
  }

  /** The code a glyph is written under in this document. */
  codeFor(glyph: Pick<ShapedGlyph, "glyphId" | "text" | "advance">): number {
    const key = `${glyph.glyphId}\n${glyph.text}`;
    const known = this.codes.get(key);
    if (known) return known.code;
    // Code 0 is left to the font's "no such glyph".
    const code = this.codes.size + 1;
    this.codes.set(key, {
      code,
      glyphId: glyph.glyphId,
      subsetGlyph: this.subset.includeGlyph(glyph.glyphId),
      text: glyph.text,
      width: glyph.advance * 1000,
    });
    return code;
  }

  /**
   * Every glyph the document draws with this font: its number in the canvas's font file, its
   * number in the embedded file, and the advance the PDF states for it, in thousandths of an em.
   */
  glyphs(): readonly EmbeddedGlyph[] {
    return [...this.codes.values()].map(({ glyphId, subsetGlyph, text, width }) => ({
      glyphId,
      subsetGlyph,
      text,
      width,
    }));
  }

  /** The subset font file: TrueType, with only the glyphs used. */
  fileBytes(): Uint8Array {
    return this.subset.encode();
  }

  write(writer: ObjectWriter): number {
    const { font } = this.source;
    const scale = 1000 / font.unitsPerEm;
    const name = pdfName(`${subsetTag(this.index)}+${font.postscriptName ?? "TriyaBoardFont"}`);
    const codes = [...this.codes.values()];

    const fileId = writer.newObject();
    const file = binaryString(this.fileBytes());
    writer.stream(fileId, [["Length1", String(file.length)]], file);

    const descriptorId = writer.newObject();
    writer.out(
      [
        "<<",
        "/Type /FontDescriptor",
        `/FontName /${name}`,
        // Bit 3: the font has its own set of glyphs, not the standard Latin one.
        "/Flags 4",
        `/FontBBox [${num(font.bbox.minX * scale)} ${num(font.bbox.minY * scale)} ${num(font.bbox.maxX * scale)} ${num(font.bbox.maxY * scale)}]`,
        `/ItalicAngle ${num(font.italicAngle || 0)}`,
        `/Ascent ${num(font.ascent * scale)}`,
        `/Descent ${num(font.descent * scale)}`,
        `/CapHeight ${num((font.capHeight || font.ascent) * scale)}`,
        `/XHeight ${num((font.xHeight || 0) * scale)}`,
        "/StemV 0",
        `/FontFile2 ${fileId} 0 R`,
        ">>",
      ].join("\n"),
    );
    writer.out("endobj");

    const mapId = writer.newObject();
    writer.stream(mapId, [], codeToGlyphMap([0, ...codes.map((code) => code.subsetGlyph)]));

    const descendantId = writer.newObject();
    writer.out(
      [
        "<<",
        "/Type /Font",
        "/Subtype /CIDFontType2",
        `/BaseFont /${name}`,
        "/CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >>",
        `/FontDescriptor ${descriptorId} 0 R`,
        `/W [1 [${codes.map((code) => num(code.width)).join(" ")}]]`,
        `/CIDToGIDMap ${mapId} 0 R`,
        ">>",
      ].join("\n"),
    );
    writer.out("endobj");

    const unicodeId = writer.newObject();
    writer.stream(unicodeId, [], toUnicodeCMap(codes.map((code) => [code.code, code.text])));

    const fontId = writer.newObject();
    writer.out(
      [
        "<<",
        "/Type /Font",
        "/Subtype /Type0",
        `/BaseFont /${name}`,
        "/Encoding /Identity-H",
        `/DescendantFonts [${descendantId} 0 R]`,
        `/ToUnicode ${unicodeId} 0 R`,
        ">>",
      ].join("\n"),
    );
    writer.out("endobj");
    return fontId;
  }
}

/**
 * The font of the text that is not drawn: the searchable copy laid under a picture of text
 * (ARCHITECTURE §8.1). It has one empty glyph, every character is that glyph, and each
 * character is one em wide; the emitter stretches a line to the width the canvas gave it.
 */
export class HiddenFont implements WritableFont {
  readonly resourceName = "TbH";
  private readonly codes = new Map<string, number>();

  /** The code of a character: one for each character of the document. */
  codeFor(character: string): number {
    const known = this.codes.get(character);
    if (known !== undefined) return known;
    const code = this.codes.size + 1;
    this.codes.set(character, code);
    return code;
  }

  write(writer: ObjectWriter): number {
    const name = "TRIYAB+TriyaBoardHiddenText";
    const fileId = writer.newObject();
    const file = binaryString(emptyFontFile());
    writer.stream(fileId, [["Length1", String(file.length)]], file);

    const descriptorId = writer.newObject();
    writer.out(
      [
        "<<",
        "/Type /FontDescriptor",
        `/FontName /${name}`,
        "/Flags 4",
        "/FontBBox [0 -250 1000 1000]",
        "/ItalicAngle 0",
        "/Ascent 1000",
        "/Descent -250",
        "/CapHeight 1000",
        "/StemV 0",
        `/FontFile2 ${fileId} 0 R`,
        ">>",
      ].join("\n"),
    );
    writer.out("endobj");

    // Every code is the file's glyph 0.
    const mapId = writer.newObject();
    writer.stream(mapId, [], binaryString(new Uint8Array((this.codes.size + 1) * 2)));

    const descendantId = writer.newObject();
    writer.out(
      [
        "<<",
        "/Type /Font",
        "/Subtype /CIDFontType2",
        `/BaseFont /${name}`,
        "/CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >>",
        `/FontDescriptor ${descriptorId} 0 R`,
        "/DW 1000",
        `/CIDToGIDMap ${mapId} 0 R`,
        ">>",
      ].join("\n"),
    );
    writer.out("endobj");

    const unicodeId = writer.newObject();
    writer.stream(
      unicodeId,
      [],
      toUnicodeCMap([...this.codes].map(([character, code]) => [code, character])),
    );

    const fontId = writer.newObject();
    writer.out(
      [
        "<<",
        "/Type /Font",
        "/Subtype /Type0",
        `/BaseFont /${name}`,
        "/Encoding /Identity-H",
        `/DescendantFonts [${descendantId} 0 R]`,
        `/ToUnicode ${unicodeId} 0 R`,
        ">>",
      ].join("\n"),
    );
    writer.out("endobj");
    return fontId;
  }
}
