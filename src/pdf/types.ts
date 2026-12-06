import type { DocumentIdentity } from "@/core/fileName";
import type { SceneElement, SheetInfo } from "@/core/sheets";

/**
 * The PDF output engine as its callers see it (ARCHITECTURE §8). The engine itself (`document.ts`,
 * with jsPDF, svg2pdf.js and fontkit) is fetched on demand through `loadPdfEngine()`; these
 * types cost nothing.
 */

/**
 * Recorded with every stored revision: which engine made its PDF (ARCHITECTURE §8.3).
 * `raster-1` (Phase 5) put each sheet into the PDF as one picture. `vector-1` draws text as
 * text, shapes as vector shapes, and only what cannot be matched that way as a picture.
 */
export const PDF_ENGINE = "vector-1";

/** A picture of part of a board, ready to be put into a PDF. */
export interface SheetImage {
  /** JPEG or PNG bytes, as asked for. */
  readonly bytes: Uint8Array;
  readonly width: number;
  readonly height: number;
}

export interface SheetImageRequest {
  /** What to draw, in drawing order. */
  readonly elements: readonly SceneElement[];
  /**
   * The rectangle the picture shows, and nothing outside it: a sheet's frame, or a frame-like
   * element laid over part of one.
   */
  readonly frame: SceneElement;
  /** The size of the picture in pixels. */
  readonly width: number;
  readonly height: number;
  /** JPEG quality, 0 to 1. */
  readonly quality: number;
  /** JPEG unless said otherwise. */
  readonly format?: "jpeg" | "png";
  /** False leaves out the white paper: the picture is see-through where nothing is drawn. */
  readonly background?: boolean;
}

/**
 * Draws elements the way the canvas does, in the light theme on white, whatever the screen
 * shows (CAN-3). The Excalidraw adapter supplies it: only that folder can run Excalidraw.
 */
export type RasteriseSheet = (request: SheetImageRequest) => Promise<SheetImage>;

export interface SheetSvgRequest {
  /** What to draw, in drawing order. */
  readonly elements: readonly SceneElement[];
  /** The sheet's frame: the drawing's own lengths are measured from its corner. */
  readonly frame: SceneElement;
}

/**
 * Excalidraw's own SVG of some elements, as large as the frame in scene units, so that shape
 * geometry is exactly what the canvas draws, hand-drawn strokes included (ARCHITECTURE §8.1).
 */
export type VectoriseSheet = (request: SheetSvgRequest) => Promise<SVGSVGElement>;

/** One of the font files the canvas draws text with. */
export interface FontFaceSource {
  /** The family as the canvas names it: "Nunito". */
  readonly family: string;
  /** Where the file is, on the app's own origin. */
  readonly url: string;
  /** The characters this file is used for, as CSS writes it: "U+0-FF, U+131". Empty for all. */
  readonly unicodeRange: string;
}

/** How the canvas sets text of one of its font families. */
export interface TextStyle {
  /** The font families the canvas tries, in order, as CSS writes them: "Nunito, Segoe UI Emoji". */
  readonly fontFamily: string;
  /**
   * Where the baseline of a line lies, from the font's own measures as Excalidraw holds them:
   * (ascender + descender) ÷ units per em. The first baseline is at
   * (line height + font size × this) ÷ 2 below the top of the text.
   */
  readonly baseline: number;
}

/** What the text emitter needs from the canvas (ARCHITECTURE §8.1, §8.2). */
export interface TextTools {
  /** Every font file the canvas can draw text with. */
  readonly faces: readonly FontFaceSource[];
  /**
   * Gets the canvas ready to draw and measure the text of these elements (its fonts are
   * fetched as they are needed), and says how it sets each font family among them.
   */
  prepare(elements: readonly SceneElement[]): Promise<ReadonlyMap<number, TextStyle>>;
  /** The width of a line as the canvas draws it, in scene units. `font` is a CSS font. */
  measure(font: string, text: string): number;
  /** The bytes of a font file. */
  loadFont(url: string): Promise<Uint8Array>;
}

/** A picture on the board, as the canvas holds it. */
export interface SourceImage {
  readonly mimeType: string;
  readonly dataURL: string;
}

/** Everything the engine asks the canvas for. The Excalidraw adapter supplies all of it. */
export interface PrintTools {
  readonly rasterise: RasteriseSheet;
  readonly vectorise: VectoriseSheet;
  readonly text: TextTools;
  /** The picture an image element shows, or undefined while the canvas has no data for it. */
  image(fileId: string): SourceImage | undefined;
}

export interface PdfRequest {
  /** The whole board as it is to be shown: every element, not deleted, in drawing order. */
  readonly elements: readonly SceneElement[];
  /** Number, revision and title, for the file name and the PDF's properties (OUT-3). */
  readonly identity: DocumentIdentity;
  /** True for a board with unissued changes: every page is marked DRAFT (REV-9). */
  readonly draft: boolean;
  readonly tools: PrintTools;
  /** Called after each page: how many of how many are done. */
  readonly onProgress?: (done: number, total: number) => void;
}

/** Which emitter draws an element (ARCHITECTURE §8.1). */
export type EmitterKind = "text" | "vector" | "image" | "raster";

/** How one element got into the PDF, and why when it is not the first choice for its kind. */
export interface DrawnElement {
  readonly elementId: string;
  readonly type: string;
  readonly emitter: EmitterKind;
  /** Why the element is a picture and not text or vector shapes. */
  readonly reason?: string;
}

/** One page of a generated PDF: the sheet it shows and its size on paper. */
export interface PdfPage {
  readonly sheetId: string;
  /** The page's number, from 1: the sheet's place in the sheet list (OUT-2). */
  readonly number: number;
  readonly widthPt: number;
  readonly heightPt: number;
  /** What is on the page, in drawing order, with the emitter that drew each element. */
  readonly drawn: readonly DrawnElement[];
}

export interface BuiltPdf {
  readonly bytes: ArrayBuffer;
  /** Built from number, revision and title (OUT-3). */
  readonly fileName: string;
  readonly engine: string;
  readonly pages: readonly PdfPage[];
}

/** A board without a sheet has nothing to put on a page (REV-2). */
export class NoSheetsError extends Error {
  constructor() {
    super("A PDF needs at least one sheet");
    this.name = "NoSheetsError";
  }
}

/**
 * A run of one sheet's printing elements that are next to each other in drawing order and go
 * through the same emitter. Drawing the runs in order keeps the elements' order on the page.
 */
export interface ElementRun {
  readonly kind: EmitterKind;
  readonly sheet: SheetInfo;
  /** The sheet's frame on the canvas. */
  readonly frame: SceneElement;
  readonly elements: readonly SceneElement[];
}
