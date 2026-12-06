import {
  PDF_TEXT_MAX_SPACING_EM,
  PDF_TEXT_PIXEL_ADVANCE_EM,
  PDF_TEXT_PIXEL_ADVANCE_TOLERANCE,
  PDF_TEXT_WIDTH_TOLERANCE,
} from "@/core/limits";
import type { SceneElement, SheetInfo } from "@/core/sheets";
import type { PdfObjects, WritableFont } from "../pdfObjects";
import { alphaName, num } from "../pdfObjects";
import type { TextStyle, TextTools } from "../types";
import type { PdfColour } from "./colour";
import { parseColour } from "./colour";
import type { EmbeddedGlyph } from "./embed";
import { EmbeddedFont, HiddenFont } from "./embed";
import { FaceIndex, parseFontFamilies } from "./faces";
import type { TextElement } from "./layout";
import { cssFont, isTextElement, lineStart, placeOnPage, textLines } from "./layout";
import { openFont } from "./openFont";
import type { FontResolver, LoadedFont, ShapedGlyph, ShapedLine, ShapeReach } from "./shape";
import { shapeLine } from "./shape";

/**
 * The text emitter (ARCHITECTURE §8.1, OUT-1, OUT-5): text goes into the PDF as text, glyph by
 * glyph, in the font files the canvas drew with, each glyph where the canvas has it.
 *
 * Whether that is possible for an element is decided here and nowhere else, by one test: the
 * engine shapes each line from the font's own tables and compares the line's width with what
 * the canvas measures. If they agree, the glyphs are where the canvas's are. Some canvases set
 * every glyph on a whole pixel (Chromium's headless shell, and Chromium on some screens): then
 * each glyph is put where the canvas measures it to start, as long as each one's step is close
 * to the font's own. If neither holds, or if a character is in none of the bundled
 * fonts (an emoji, Arabic), the element is drawn as a picture, and its text is laid under the
 * picture, unseen, in the same place: it can still be selected, searched and copied.
 */

/** Text the engine does not place glyph by glyph: marks that sit on other letters, and text that turns direction. */
const NEEDS_MORE_THAN_GLYPHS = /[\p{M}\p{Cf}\p{Script=Arabic}\p{Script=Hebrew}]/u;

interface PlannedLine {
  readonly text: string;
  /** Undefined for an empty line. */
  readonly shaped: ShapedLine | undefined;
  /** The size the canvas really sets the line at, in scene units: see `drawnSizes`. */
  readonly size: number;
}

const isWhole = (value: number) => Math.abs(value - Math.round(value)) < 1e-6;

/**
 * A line set by a canvas that puts every glyph on a whole pixel, with each glyph where that
 * canvas has it, or undefined when the line was not set that way. Such a canvas rounds each
 * glyph's step and hints it, so its line is longer or shorter than the font's tables give, by
 * up to a pixel or two a glyph, and no font size explains the difference. Where glyph `i` starts is
 * measured: the width of the text up to and with it, less its own width, which takes in what
 * the font pulls together and how the canvas rounds. Each glyph's step must stay within
 * `PDF_TEXT_PIXEL_ADVANCE_TOLERANCE` plus `PDF_TEXT_PIXEL_ADVANCE_EM` of the font size of the
 * font's own, or the canvas drew some other font.
 *
 * The canvas's hinting widens its glyphs along with their steps; the PDF draws the font's own
 * glyphs, and a gap of a tenth of an em between two of them reads as a space to a PDF reader
 * (pdf.js counts 0.102 em). So each glyph goes as near its place on the canvas as it can
 * without its gap to the glyph before moving more than `PDF_TEXT_MAX_SPACING_EM` from the
 * font's own, and makes up what is left over the next glyphs.
 *
 * `measure` gives widths in scene units at `size`. Left-to-right text only: text that turns
 * direction never gets here.
 */
export function placeOnWholePixels(
  shaped: ShapedLine,
  size: number,
  measure: (text: string) => number,
): ShapedLine | undefined {
  const width = measure(shaped.glyphs.map((glyph) => glyph.text).join(""));
  if (!isWhole(width)) return undefined;
  const starts: number[] = [];
  let prefix = "";
  for (const glyph of shaped.glyphs) {
    prefix += glyph.text;
    const upTo = measure(prefix);
    const own = measure(glyph.text);
    if (!isWhole(upTo) || !isWhole(own)) return undefined;
    starts.push(upTo - own);
  }
  const tolerance = PDF_TEXT_PIXEL_ADVANCE_TOLERANCE + PDF_TEXT_PIXEL_ADVANCE_EM * size;
  const glyphs: ShapedGlyph[] = [];
  let previous: ShapedGlyph | undefined;
  for (const [index, glyph] of shaped.glyphs.entries()) {
    const start = starts[index] ?? 0;
    const end = starts[index + 1] ?? width;
    const fontEnd = shaped.glyphs[index + 1]?.x ?? shaped.width;
    const step = end - start;
    if (step < 0 || Math.abs(step - (fontEnd - glyph.x) * size) > tolerance) return undefined;
    let x = start / size;
    if (previous) {
      // The gap the font itself leaves after the glyph before (its kerning), widened or
      // narrowed by no more than a reader takes for letters of one word.
      const before = shaped.glyphs[index - 1] as ShapedGlyph;
      const fontGap = glyph.x - before.x - before.advance;
      const from = previous.x + previous.advance + fontGap;
      x = Math.min(Math.max(x, from - PDF_TEXT_MAX_SPACING_EM), from + PDF_TEXT_MAX_SPACING_EM);
    }
    previous = { ...glyph, x };
    glyphs.push(previous);
  }
  return { glyphs, width: width / size, spaced: true };
}

/**
 * The sizes a canvas may really draw text of a font size at. Some browsers set type only in
 * steps of a 64th of a pixel (Chromium on Linux, Android and Windows does), so a size of 25.6
 * is drawn, and measured, at 25.59375. Which of them it was shows in the line's width.
 */
export function drawnSizes(fontSize: number): number[] {
  return [...new Set([fontSize, Math.floor(fontSize * 64) / 64, Math.round(fontSize * 64) / 64])];
}

interface TextPlan {
  readonly style: TextStyle;
  readonly colour: PdfColour;
  readonly lines: readonly PlannedLine[];
}

const RIGHT_TO_LEFT = "\\p{Script=Arabic}\\p{Script=Hebrew}";
const RIGHT_TO_LEFT_RUN = new RegExp(
  `[${RIGHT_TO_LEFT}](?:[${RIGHT_TO_LEFT}\\p{M} ]*[${RIGHT_TO_LEFT}\\p{M}])?`,
  "gu",
);

/**
 * A line in the order its letters stand on the page, left to right, which is the order a PDF
 * holds text in: words in Arabic or Hebrew are turned round. A reader turns them back.
 */
export function inPageOrder(line: string): string {
  return line.replace(RIGHT_TO_LEFT_RUN, (run) => [...run].reverse().join(""));
}

type Planned =
  | { readonly drawable: true; readonly plan: TextPlan }
  | { readonly drawable: false; readonly reason: string; readonly style: TextStyle | undefined };

const hex4 = (value: number) => value.toString(16).toUpperCase().padStart(4, "0");

export class TextEmitter {
  private readonly tools: TextTools;
  private readonly objects: PdfObjects;
  private readonly faces: FaceIndex;
  private readonly loading = new Map<string, Promise<LoadedFont | undefined>>();
  private readonly loaded = new Map<string, LoadedFont | undefined>();
  private readonly embedded = new Map<LoadedFont, EmbeddedFont>();
  private readonly planned = new Map<string, Planned>();
  private hidden: HiddenFont | undefined;
  private reach: ShapeReach = "words";

  constructor(tools: TextTools, objects: PdfObjects) {
    this.tools = tools;
    this.objects = objects;
    this.faces = new FaceIndex(tools.faces);
  }

  private load(url: string): Promise<LoadedFont | undefined> {
    let pending = this.loading.get(url);
    if (!pending) {
      pending = this.tools.loadFont(url).then(
        (bytes) => ({ url, font: openFont(bytes) }),
        (error: unknown) => {
          // Without the file the text cannot be drawn glyph by glyph; it is still in the PDF,
          // under a picture of it.
          console.error("A font file could not be read", url, error);
          return undefined;
        },
      );
      this.loading.set(
        url,
        pending.then((font) => {
          this.loaded.set(url, font);
          return font;
        }),
      );
    }
    return pending;
  }

  /**
   * Works out, for every text element that is to be printed, whether it can be drawn as text.
   * Must be called once, before anything is drawn.
   */
  async plan(elements: readonly SceneElement[]): Promise<void> {
    const texts = elements.filter(isTextElement);
    const styles = await this.tools.prepare(texts);

    // First the font files: every file that may draw a character of these texts.
    const wanted = new Set<string>();
    for (const element of texts) {
      const style = styles.get(element.fontFamily);
      if (!style) continue;
      const families = parseFontFamilies(style.fontFamily);
      for (const character of new Set(element.text)) {
        const codePoint = character.codePointAt(0) ?? 0;
        if (codePoint === 0x0a || codePoint === 0x0d) continue;
        for (const face of this.faces.candidates(families, codePoint)) wanted.add(face.url);
      }
    }
    await Promise.all([...wanted].map((url) => this.load(url)));

    for (const element of elements) {
      if (element.type !== "text") continue;
      if (!isTextElement(element)) {
        this.planned.set(element.id, {
          drawable: false,
          reason: "the text element is incomplete",
          style: undefined,
        });
        continue;
      }
      this.planned.set(element.id, this.planOne(element, styles.get(element.fontFamily)));
    }

    if ([...this.planned.values()].some((planned) => !planned.drawable)) {
      this.hidden ??= new HiddenFont();
    }
  }

  private resolver(style: TextStyle): FontResolver {
    const families = parseFontFamilies(style.fontFamily);
    const known = new Map<number, LoadedFont | undefined>();
    return (codePoint) => {
      if (known.has(codePoint)) return known.get(codePoint);
      let found: LoadedFont | undefined;
      for (const family of families) {
        // A family of the device comes first for this character: what it draws is not known.
        if (!this.faces.isBundled(family)) break;
        for (const face of this.faces.candidates([family], codePoint)) {
          const font = this.loaded.get(face.url);
          if (font?.font.hasGlyphForCodePoint(codePoint)) {
            found = font;
            break;
          }
        }
        if (found) break;
      }
      known.set(codePoint, found);
      return found;
    };
  }

  private planOne(element: TextElement, style: TextStyle | undefined): Planned {
    if (!style) return { drawable: false, reason: "the canvas does not know the font", style };
    const colour = parseColour(element.strokeColor);
    if (!colour) return { drawable: false, reason: "the colour is not a plain one", style };
    if (NEEDS_MORE_THAN_GLYPHS.test(element.text)) {
      return {
        drawable: false,
        reason: "the text has marks or a direction the engine does not place glyph by glyph",
        style,
      };
    }
    const resolve = this.resolver(style);
    const font = cssFont(element, style);
    const lines: PlannedLine[] = [];
    for (const text of textLines(element)) {
      if (text === "") {
        lines.push({ text, shaped: undefined, size: element.fontSize });
        continue;
      }
      const onCanvas = this.tools.measure(font, text);
      const limit = PDF_TEXT_WIDTH_TOLERANCE + onCanvas * 1e-4;
      let shaped: ShapedLine | undefined;
      let size = element.fontSize;
      let reason = "";
      const reaches =
        this.reach === "words" ? (["words", "run"] as const) : (["run", "words"] as const);
      search: for (const reach of reaches) {
        const result = shapeLine(text, resolve, reach);
        if (!result.ok) {
          reason = result.reason;
          break;
        }
        for (const candidate of drawnSizes(element.fontSize)) {
          if (Math.abs(result.line.width * candidate - onCanvas) <= limit) {
            shaped = result.line;
            size = candidate;
            this.reach = reach;
            break search;
          }
        }
        reason = "the canvas sets the line to another width than the font's own tables give";
      }
      if (!shaped && reason.startsWith("the canvas sets")) {
        const words = shapeLine(text, resolve, "words");
        if (words.ok) {
          shaped = placeOnWholePixels(words.line, element.fontSize, (part) =>
            this.tools.measure(font, part),
          );
          size = element.fontSize;
        }
      }
      if (!shaped) return { drawable: false, reason, style };
      for (const glyph of shaped.glyphs) {
        const problem = this.embed(glyph.font).glyphProblem(glyph.glyphId);
        if (problem !== undefined) return { drawable: false, reason: problem, style };
      }
      lines.push({ text, shaped, size });
    }
    return { drawable: true, plan: { style, colour, lines } };
  }

  /** Why an element cannot be drawn as text, or undefined when it can. */
  problem(element: SceneElement): string | undefined {
    const planned = this.planned.get(element.id);
    if (!planned) return "the text was not looked at";
    return planned.drawable ? undefined : planned.reason;
  }

  private embed(font: LoadedFont): EmbeddedFont {
    let embedded = this.embedded.get(font);
    if (!embedded) {
      embedded = new EmbeddedFont(font, this.embedded.size);
      this.embedded.set(font, embedded);
    }
    return embedded;
  }

  /**
   * What is embedded of each font file, by the file's address: the glyphs with the widths the
   * PDF states for them, and the font file the PDF holds. For the font metric test.
   */
  embeddedFonts(): ReadonlyMap<string, { glyphs: readonly EmbeddedGlyph[]; file: Uint8Array }> {
    return new Map(
      [...this.embedded].map(([font, embedded]) => [
        font.url,
        { glyphs: embedded.glyphs(), file: embedded.fileBytes() },
      ]),
    );
  }

  /**
   * Draws text elements, each of which can be drawn as text, onto the current page.
   */
  draw(elements: readonly SceneElement[], sheet: SheetInfo): void {
    const fonts = new Set<WritableFont>();
    const alphas = new Set<number>();
    const content: string[] = [];
    for (const element of elements) {
      const planned = this.planned.get(element.id);
      if (!planned?.drawable || !isTextElement(element)) {
        throw new Error("The text emitter was given an element it cannot draw");
      }
      const { plan } = planned;
      const alpha = ((element.opacity ?? 100) / 100) * plan.colour.alpha;
      content.push("q");
      if (alpha < 1) {
        alphas.add(alpha);
        content.push(`/${alphaName(alpha)} gs`);
      }
      const [red, green, blue] = plan.colour.rgb;
      content.push(`${num(red)} ${num(green)} ${num(blue)} rg`, "BT");
      plan.lines.forEach((line, index) => {
        if (!line.shaped) return;
        const start = lineStart(element, plan.style, index, line.shaped.width * line.size);
        const place = placeOnPage(element, start, sheet);
        const sizePt = place.sizePt * (line.size / element.fontSize);
        this.writeLine(content, fonts, line.shaped, place.matrix, sizePt);
      });
      content.push("ET", "Q");
    }
    this.objects.drawForm({
      content: content.join("\n"),
      width: sheet.paper.width,
      height: sheet.paper.height,
      fonts,
      alphas,
    });
  }

  private writeLine(
    content: string[],
    fonts: Set<WritableFont>,
    line: ShapedLine,
    matrix: readonly [number, number, number, number, number, number],
    sizePt: number,
  ): void {
    const [a, b, c, d, e, f] = matrix;
    const nextStart = new Map(
      line.glyphs.map((glyph, index) => [glyph, line.glyphs[index + 1]?.x ?? line.width]),
    );
    // Glyphs that follow each other in one font file are one piece of text.
    const pieces: ShapedGlyph[][] = [];
    for (const glyph of line.glyphs) {
      const last = pieces.at(-1);
      if (last && last[0]?.font === glyph.font) last.push(glyph);
      else pieces.push([glyph]);
    }
    for (const piece of pieces) {
      const first = piece[0];
      if (!first) continue;
      const embedded = this.embed(first.font);
      fonts.add(embedded);
      // The piece starts where its first glyph is drawn, along the turned baseline.
      const along = first.x * sizePt;
      content.push(
        `/${embedded.resourceName} ${num(sizePt)} Tf`,
        `${num(a)} ${num(b)} ${num(c)} ${num(d)} ${num(e + a * along)} ${num(f + b * along)} Tm`,
      );
      let pen = first.x;
      let rise = 0;
      let spacing = "0";
      let showing: string[] = [];
      let codes = "";
      const flushCodes = () => {
        if (codes !== "") showing.push(`<${codes}>`);
        codes = "";
      };
      const flushShowing = () => {
        flushCodes();
        if (showing.length > 0) content.push(`[${showing.join(" ")}] TJ`);
        showing = [];
      };
      for (const glyph of piece) {
        if (line.spaced) {
          // The canvas's step to the next glyph is the font's advance plus character spacing,
          // which a reader counts as part of the glyph: no gap in the text is taken for a space,
          // as a move within the text would be.
          const next = nextStart.get(glyph) ?? line.width;
          const wanted = num((next - glyph.x - glyph.advance) * sizePt);
          if (wanted !== spacing) {
            flushShowing();
            spacing = wanted;
            content.push(`${spacing} Tc`);
          }
          pen = glyph.x;
        }
        if (glyph.y !== rise) {
          flushShowing();
          rise = glyph.y;
          content.push(`${num(rise * sizePt)} Ts`);
        }
        // What the PDF would do by itself is to go on by the font's own advance. Where the
        // canvas has the glyph elsewhere (letters pulled together), the pen is moved there.
        const move = Math.round((pen - glyph.x) * 1_000_000) / 1000;
        if (move !== 0) {
          flushCodes();
          showing.push(num(move));
          pen -= move / 1000;
        }
        codes += hex4(embedded.codeFor(glyph));
        pen += glyph.advance;
      }
      flushShowing();
      if (rise !== 0) content.push("0 Ts");
      if (spacing !== "0") content.push("0 Tc");
    }
  }

  /**
   * Lays the text of an element that was drawn as a picture under that picture: in place, line
   * by line, selectable and searchable, and not drawn.
   */
  drawHidden(element: SceneElement, sheet: SheetInfo): void {
    const planned = this.planned.get(element.id);
    const hidden = this.hidden;
    if (!isTextElement(element) || !planned || planned.drawable || !hidden || !planned.style) {
      return;
    }
    const { style } = planned;
    const font = cssFont(element, style);
    const content: string[] = ["q", "BT", "3 Tr"];
    textLines(element).forEach((text, index) => {
      const characters = [...inPageOrder(text)];
      if (characters.length === 0) return;
      const onCanvas = this.tools.measure(font, text);
      if (!(onCanvas > 0)) return;
      const place = placeOnPage(element, lineStart(element, style, index, onCanvas), sheet);
      // Every character of this font is one em wide; the line is stretched to the canvas's width.
      const stretch = (onCanvas / (characters.length * element.fontSize)) * 100;
      const [a, b, c, d, e, f] = place.matrix;
      content.push(
        `/${hidden.resourceName} ${num(place.sizePt)} Tf`,
        `${num(stretch)} Tz`,
        `${num(a)} ${num(b)} ${num(c)} ${num(d)} ${num(e)} ${num(f)} Tm`,
        `<${characters.map((character) => hex4(hidden.codeFor(character))).join("")}> Tj`,
      );
    });
    content.push("ET", "Q");
    this.objects.drawForm({
      content: content.join("\n"),
      width: sheet.paper.width,
      height: sheet.paper.height,
      fonts: new Set<WritableFont>([hidden]),
      alphas: new Set(),
    });
  }
}
