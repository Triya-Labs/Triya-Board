import type { jsPDF } from "jspdf";
import type { SceneElement } from "@/core/sheets";
import { paperSize } from "@/core/sheets";
import type { SheetOrientation, SheetSize } from "@/core/triyaMeta";
import type { BuildOptions } from "./document";
import { FaceIndex, parseFontFamilies } from "./text/faces";
import { faceSources, fontFiles, readFontFile } from "./text/fontFiles.testSupport";
import type { TextElement } from "./text/layout";
import { openFont } from "./text/openFont";
import type { LoadedFont } from "./text/shape";
import { shapeLine } from "./text/shape";
import type {
  PrintTools,
  SheetImageRequest,
  SheetSvgRequest,
  SourceImage,
  TextStyle,
  TextTools,
} from "./types";

/**
 * Helpers for the unit tests of the PDF engine. They run without a browser, so the canvas is
 * stood in for: pictures are tiny ones made for this repository, Excalidraw's SVG is a token
 * that a stand-in "draws", and text is measured from the font files themselves, which are the
 * real ones.
 */

/** 8 × 6 pixels, white with a black mark, drawn on a canvas and saved as JPEG at quality 80. */
const TINY_JPEG =
  "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCAAGAAgDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAj/xAAhEAAABQQCAwAAAAAAAAAAAAAAAQIDBQQGERQSEyEiYf/EABQBAQAAAAAAAAAAAAAAAAAAAAD/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCiaKLnWryr5KpuPYgHmSRTw+i2jXcwjK+8j5KzxX4Mse/wgAAH/9k=";

/** 8 × 6 pixels, see-through with a black line, written with pngjs. */
const TINY_PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAgAAAAGCAYAAAD+Bd/7AAAAFklEQVR4AWOgGDAyIMB/BlTAyEAfAAB5OgECRhSMYgAAAABJRU5ErkJggg==";

/** The same size with 16 bits a colour: a PNG the PDF writer cannot read. */
const DEEP_PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAgAAAAGEAYAAACulQO4AAAAFklEQVR4AWP8DwUMZAImBgoBE8MoAAAIRgf+MU4M4QAAAABJRU5ErkJggg==";

const fromBase64 = (text: string) =>
  Uint8Array.from(atob(text), (character) => character.charCodeAt(0));

export const tinyJpeg = () => fromBase64(TINY_JPEG);
export const tinyPng = () => fromBase64(TINY_PNG);
export const deepPng = () => fromBase64(DEEP_PNG);

export const jpegFile = (): SourceImage => ({
  mimeType: "image/jpeg",
  dataURL: `data:image/jpeg;base64,${TINY_JPEG}`,
});
export const pngFile = (): SourceImage => ({
  mimeType: "image/png",
  dataURL: `data:image/png;base64,${TINY_PNG}`,
});

/** Excalidraw's numbers for its font families, and how it names them in its drawings. */
export const FONT = {
  Virgil: 1,
  Helvetica: 2,
  Cascadia: 3,
  Excalifont: 5,
  Nunito: 6,
  "Lilita One": 7,
  "Comic Shanns": 8,
  "Liberation Sans": 9,
} as const;

const FAMILY_LISTS: Readonly<Record<number, string>> = {
  1: "Virgil, Segoe UI Emoji",
  2: "Helvetica, Segoe UI Emoji",
  3: "Cascadia, Segoe UI Emoji",
  5: "Excalifont, Xiaolai, Segoe UI Emoji",
  6: "Nunito, Segoe UI Emoji",
  7: "Lilita One, Segoe UI Emoji",
  8: "Comic Shanns, Segoe UI Emoji",
  9: "Liberation Sans, Segoe UI Emoji",
};

/** The families whose files the stand-in canvas has: all but the Chinese one, with its 209 files. */
const FAMILIES = [
  "Excalifont",
  "Nunito",
  "Cascadia",
  "Virgil",
  "Liberation Sans",
  "Lilita One",
  "Comic Shanns",
];

const opened = new Map<string, LoadedFont>();

/** A font file of the canvas, opened once for all tests. */
export function loadedFont(url: string): LoadedFont {
  let font = opened.get(url);
  if (!font) {
    font = { url, font: openFont(readFontFile(url)) };
    opened.set(url, font);
  }
  return font;
}

/** The first file of a family: for the bundled families it holds the Latin letters. */
export function latinFont(family: string): LoadedFont {
  const files = fontFiles(family);
  // The Latin piece is by far the largest file of a family that comes in pieces.
  const file = files.reduce((best, next) =>
    next.read().length > best.read().length ? next : best,
  );
  return loadedFont(file.url);
}

/**
 * Text tools that measure as a canvas does that shapes word by word: from the font files
 * themselves. `widen` stands in for a canvas that sets some text otherwise: it is given the
 * text and answers with the factor its width is off by. `wholePixels` stands in for a canvas
 * that sets each glyph on a whole pixel: it is given each glyph's step and answers with the
 * whole number of pixels the canvas moves on by.
 */
export function fakeTextTools(
  options: {
    widen?: (text: string) => number;
    drawnSize?: (size: number) => number;
    wholePixels?: (step: number) => number;
  } = {},
): TextTools & { readonly loaded: string[] } {
  const faces = faceSources(FAMILIES);
  const index = new FaceIndex(faces);
  const loaded: string[] = [];
  const styleOf = (fontFamily: number): TextStyle | undefined => {
    const fontFamilyList = FAMILY_LISTS[fontFamily];
    const first = fontFamilyList ? parseFontFamilies(fontFamilyList)[0] : undefined;
    const family = first === "Helvetica" ? "Liberation Sans" : first;
    if (!fontFamilyList || !family) return undefined;
    const { font } = latinFont(family);
    return {
      fontFamily: fontFamilyList,
      baseline: (font.ascent + font.descent) / font.unitsPerEm,
    };
  };
  return {
    faces,
    loaded,
    async prepare(elements) {
      const styles = new Map<number, TextStyle>();
      for (const element of elements) {
        const fontFamily = (element as Partial<TextElement>).fontFamily;
        const style = typeof fontFamily === "number" ? styleOf(fontFamily) : undefined;
        if (style && typeof fontFamily === "number") styles.set(fontFamily, style);
      }
      return styles;
    },
    measure(font, text) {
      const match = /^([\d.]+)px (.*)$/.exec(font);
      if (!match) throw new Error(`Not a font the stand-in canvas knows: ${font}`);
      const size = (options.drawnSize ?? ((value: number) => value))(Number(match[1]));
      const families = parseFontFamilies(match[2] ?? "");
      const shaped = shapeLine(
        text,
        (codePoint) => {
          for (const face of index.candidates(families, codePoint)) {
            const font = loadedFont(face.url);
            if (font.font.hasGlyphForCodePoint(codePoint)) return font;
          }
          return undefined;
        },
        "words",
      );
      // A character of no bundled font is drawn in some font of the device, at some width.
      const { wholePixels } = options;
      const width = !shaped.ok
        ? [...text].length * size * 0.6
        : wholePixels
          ? shaped.line.glyphs.reduce(
              (sum, glyph, index, glyphs) =>
                sum + wholePixels(((glyphs[index + 1]?.x ?? shaped.line.width) - glyph.x) * size),
              0,
            )
          : shaped.line.width * size;
      return width * (options.widen?.(text) ?? 1);
    },
    async loadFont(url) {
      loaded.push(url);
      return readFontFile(url);
    },
  };
}

export interface FakeCanvas {
  readonly tools: PrintTools;
  /** What the engine asked for pictures of. */
  readonly rasterised: SheetImageRequest[];
  /** What the engine asked for vector drawings of. */
  readonly vectorised: SheetSvgRequest[];
  /** Hand this to `buildPdf`: it "draws" the stand-in SVG as one small square. */
  readonly options: BuildOptions;
}

/** Everything the engine asks a canvas for, stood in for and recorded. */
export function fakeCanvas(
  options: { images?: Readonly<Record<string, SourceImage>>; text?: TextTools } = {},
): FakeCanvas {
  const rasterised: SheetImageRequest[] = [];
  const vectorised: SheetSvgRequest[] = [];
  return {
    rasterised,
    vectorised,
    tools: {
      rasterise: async (request) => {
        rasterised.push(request);
        return { bytes: tinyPng(), width: 8, height: 6 };
      },
      vectorise: async (request) => {
        vectorised.push(request);
        return { standsFor: request } as unknown as SVGSVGElement;
      },
      text: options.text ?? fakeTextTools(),
      image: (fileId) => options.images?.[fileId],
    },
    options: {
      drawSvg: async (doc: jsPDF) => {
        doc.rect(10, 10, 5, 5, "S");
      },
    },
  };
}

/** A sheet's frame. `scale` is the sheet scale k: the frame is that many times its paper. */
export function sheet(
  id: string,
  size: SheetSize,
  orientation: SheetOrientation,
  order: number,
  options: { x?: number; y?: number; scale?: number } = {},
): SceneElement {
  const paper = paperSize(size, orientation);
  const scale = options.scale ?? 1;
  return {
    id,
    type: "frame",
    x: options.x ?? 0,
    y: options.y ?? 0,
    width: paper.width * scale,
    height: paper.height * scale,
    customData: { triya: { v: 1, kind: "sheet", size, orientation, order } },
  };
}

export function shape(
  id: string,
  x: number,
  y: number,
  width = 50,
  height = 50,
  type = "rectangle",
): SceneElement {
  return { id, type, x, y, width, height };
}

/** A text element as Excalidraw lays it out: as wide as its widest line. */
export function text(
  id: string,
  x: number,
  y: number,
  content: string,
  options: Partial<
    Pick<TextElement, "fontSize" | "fontFamily" | "textAlign" | "strokeColor" | "opacity" | "angle">
  > & { measure?: TextTools["measure"]; containerId?: string } = {},
): TextElement {
  const fontSize = options.fontSize ?? 20;
  const fontFamily = options.fontFamily ?? FONT.Nunito;
  const measure = options.measure ?? fakeTextTools().measure;
  const lines = content.split("\n");
  const lineHeight = 1.25;
  const font = `${fontSize}px ${FAMILY_LISTS[fontFamily] ?? "Nunito"}`;
  return {
    id,
    type: "text",
    x,
    y,
    width: Math.max(...lines.map((line) => (line === "" ? 0 : measure(font, line)))),
    height: lines.length * fontSize * lineHeight,
    text: content,
    fontSize,
    fontFamily,
    lineHeight,
    textAlign: options.textAlign ?? "left",
    strokeColor: options.strokeColor ?? "#1e1e1e",
    ...(options.opacity === undefined ? {} : { opacity: options.opacity }),
    ...(options.angle === undefined ? {} : { angle: options.angle }),
    ...(options.containerId === undefined ? {} : { containerId: options.containerId }),
  } as TextElement;
}

/** An image element showing a file. */
export function image(
  id: string,
  fileId: string,
  x: number,
  y: number,
  more: Readonly<Record<string, unknown>> = {},
): SceneElement {
  const element = { id, type: "image", x, y, width: 80, height: 60, fileId, status: "saved" };
  return { ...element, ...more };
}
