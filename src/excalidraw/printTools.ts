import type { SceneElement } from "@/core/sheets";
import type { FontFaceSource, PrintTools, SheetSvgRequest, TextStyle } from "@/pdf";
import type { SheetPicture, SheetPictureResult } from "./canvasApi";
import type { DeclaredFontFace } from "./fontSources";

/**
 * What the PDF engine asks the canvas for (ARCHITECTURE §8.1): pictures and Excalidraw's own
 * SVG of elements, the font files the canvas draws text with, how it sets and measures that
 * text, and the pictures on the board. Everything comes from Excalidraw and the browser as
 * they are; nothing here decides how anything looks.
 */

/** The parts of Excalidraw and the browser the tools are made of. Replaceable in tests. */
export interface PrintRuntime {
  /** Excalidraw's SVG export of elements inside a frame, light, without a background. */
  readonly exportSvg: (request: SheetSvgRequest) => Promise<SVGSVGElement>;
  /** One line of text in a font family, at this size, laid out by Excalidraw. */
  readonly sampleText: (fontFamily: number, fontSize: number) => SceneElement;
  /** The browser's font faces: `document.fonts`. */
  readonly fonts: {
    forEach(visit: (face: FontFace) => void): void;
    load(font: string, text?: string): Promise<unknown>;
  };
  /** The width of text in a CSS font, as a 2D canvas measures it. */
  readonly measure: (font: string, text: string) => number;
  /** Reads a file from the app's own origin. */
  readonly read: (url: string) => Promise<Uint8Array>;
  /** The address of the page: font files are read from its origin and nowhere else (PRV-1). */
  readonly origin: string;
}

/** What the canvas itself supplies. */
export interface PrintCanvas {
  readonly renderSheetImage: (request: SheetPicture) => Promise<SheetPictureResult>;
  readonly file: (fileId: string) => { mimeType: string; dataURL: string } | undefined;
}

/** The address of the first file in a CSS `src` list, or undefined when it names none. */
export function firstSourceUrl(source: string): string | undefined {
  const match = /url\(\s*(['"]?)(.*?)\1\s*\)/i.exec(source);
  return match?.[2] === undefined || match[2] === "" ? undefined : match[2];
}

/** The font files the browser was given for the canvas, on the app's own origin. */
export function declaredFaces(fonts: PrintRuntime["fonts"], origin: string): FontFaceSource[] {
  const faces: FontFaceSource[] = [];
  fonts.forEach((face) => {
    const source = (face as FontFace & Partial<DeclaredFontFace>).ownSource;
    const address = source === undefined ? undefined : firstSourceUrl(source);
    if (address === undefined || /^(data|blob):/i.test(address)) return;
    let url: URL;
    try {
      url = new URL(address, `${origin}/`);
    } catch {
      return;
    }
    if (url.origin !== origin) return;
    faces.push({
      family: face.family.replace(/^(['"])(.*)\1$/, "$2"),
      url: url.href,
      // A face for every character says so in one of two ways.
      unicodeRange: /^U\+0-10FFFF$/i.test(face.unicodeRange.trim()) ? "" : face.unicodeRange,
    });
  });
  return faces;
}

/** The size the sample line is set at: large, so that its numbers are exact. */
const SAMPLE_SIZE = 100;

/**
 * How Excalidraw sets text of a font family, read from its own SVG of a sample line: the list
 * of families it names, and where it puts the first baseline.
 */
export async function readTextStyle(
  fontFamily: number,
  runtime: Pick<PrintRuntime, "exportSvg" | "sampleText">,
): Promise<TextStyle | undefined> {
  const sample = runtime.sampleText(fontFamily, SAMPLE_SIZE);
  const lineHeight = (sample as { lineHeight?: number }).lineHeight;
  if (typeof lineHeight !== "number") return undefined;
  const svg = await runtime.exportSvg({
    elements: [sample],
    frame: { ...sample, id: `${sample.id}:frame`, type: "frame" },
  });
  const text = svg.querySelector("text");
  const families = text?.getAttribute("font-family");
  const y = Number(text?.getAttribute("y"));
  if (!families || !Number.isFinite(y)) return undefined;
  // The first baseline is at (line height + font size × baseline) ÷ 2 below the top.
  return { fontFamily: families, baseline: (2 * y) / SAMPLE_SIZE - lineHeight };
}

export function createPrintTools(runtime: PrintRuntime, canvas: PrintCanvas): PrintTools {
  const styles = new Map<number, Promise<TextStyle | undefined>>();
  const styleOf = (fontFamily: number) => {
    let style = styles.get(fontFamily);
    if (!style) {
      style = readTextStyle(fontFamily, runtime).catch((error: unknown) => {
        console.error("Excalidraw did not say how it sets a font", fontFamily, error);
        return undefined;
      });
      styles.set(fontFamily, style);
    }
    return style;
  };

  return {
    rasterise: (request) => canvas.renderSheetImage(request),
    vectorise: (request) => runtime.exportSvg(request),
    image: (fileId) => canvas.file(fileId),
    text: {
      get faces() {
        return declaredFaces(runtime.fonts, runtime.origin);
      },

      async prepare(elements) {
        const found = new Map<number, TextStyle>();
        const wanted = new Map<string, Set<string>>();
        for (const element of elements) {
          const { fontFamily, text } = element as { fontFamily?: unknown; text?: unknown };
          if (typeof fontFamily !== "number" || typeof text !== "string") continue;
          const style = await styleOf(fontFamily);
          if (!style) continue;
          found.set(fontFamily, style);
          let characters = wanted.get(style.fontFamily);
          if (!characters) {
            characters = new Set();
            wanted.set(style.fontFamily, characters);
          }
          for (const character of text) characters.add(character);
        }
        // The canvas fetches its fonts piece by piece, as characters are used. Before text is
        // measured, the pieces for these characters must be there, as they are when it is drawn.
        await Promise.all(
          [...wanted].map(([families, characters]) =>
            runtime.fonts.load(`16px ${families}`, [...characters].join("")).catch(() => undefined),
          ),
        );
        return found;
      },

      measure: (font, text) => runtime.measure(font, text),

      loadFont(url) {
        if (new URL(url, `${runtime.origin}/`).origin !== runtime.origin) {
          return Promise.reject(new Error("Font files are only read from the app itself"));
        }
        return runtime.read(url);
      },
    },
  };
}
