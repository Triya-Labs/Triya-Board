import type { DocumentIdentity } from "@/core/fileName";
import type { SceneElement, SheetInfo } from "@/core/sheets";

/**
 * The PDF output engine as its callers see it (ARCHITECTURE §8). The engine itself (`document.ts`,
 * with jsPDF) is fetched on demand through `loadPdfEngine()`; these types cost nothing.
 */

/** Recorded with every stored revision: which engine made its PDF (ARCHITECTURE §8.3). */
export const PDF_ENGINE = "raster-1";

/** A picture of part of a board, ready to be put into a PDF. */
export interface SheetImage {
  /** JPEG bytes. */
  readonly bytes: Uint8Array;
  readonly width: number;
  readonly height: number;
}

export interface SheetImageRequest {
  /** What to draw, in drawing order. */
  readonly elements: readonly SceneElement[];
  /** The sheet's frame. The picture shows exactly its rectangle, and nothing outside it. */
  readonly frame: SceneElement;
  /** The size of the picture in pixels. */
  readonly width: number;
  readonly height: number;
  /** JPEG quality, 0 to 1. */
  readonly quality: number;
}

/**
 * Draws elements the way the canvas does, in the light theme on white, whatever the screen
 * shows (CAN-3). The Excalidraw adapter supplies it: only that folder can run Excalidraw.
 */
export type RasteriseSheet = (request: SheetImageRequest) => Promise<SheetImage>;

export interface PdfRequest {
  /** The whole board as it is to be shown: every element, not deleted, in drawing order. */
  readonly elements: readonly SceneElement[];
  /** Number, revision and title, for the file name and the PDF's properties (OUT-3). */
  readonly identity: DocumentIdentity;
  /** True for a board with unissued changes: every page is marked DRAFT (REV-9). */
  readonly draft: boolean;
  readonly rasterise: RasteriseSheet;
  /** Called after each page: how many of how many are done. */
  readonly onProgress?: (done: number, total: number) => void;
}

/** One page of a generated PDF: the sheet it shows and its size on paper. */
export interface PdfPage {
  readonly sheetId: string;
  /** The page's number, from 1: the sheet's place in the sheet list (OUT-2). */
  readonly number: number;
  readonly widthPt: number;
  readonly heightPt: number;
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

/** Which emitter draws an element (ARCHITECTURE §8.1). Phase 6 adds "vector" and "text". */
export type EmitterKind = "raster";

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

/** The page a run is drawn on. `x` and `y` of the paper's top-left corner are 0. */
export interface PageSurface {
  readonly widthPt: number;
  readonly heightPt: number;
  /** Puts a picture on the page. Lengths are in points. */
  addImage(image: SheetImage, x: number, y: number, width: number, height: number): void;
}

/**
 * One way of drawing elements into the PDF. The assembly gives each run to the emitter of its
 * kind and knows nothing of how the emitter works, so Phase 6 adds emitters without changing it.
 */
export interface Emitter {
  readonly kind: EmitterKind;
  emit(page: PageSurface, run: ElementRun): Promise<void>;
}
