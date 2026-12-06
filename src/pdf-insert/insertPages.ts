import type { InsertMode, PageRegion } from "@/core/pdfInsert";
import { referenceLayout, regionSize } from "@/core/pdfInsert";
import type { Rect, SceneElement } from "@/core/sheets";
import { ptToUnits } from "@/core/sheets";
import type { CanvasApi } from "@/excalidraw";
import type { SheetsController } from "@/features/sheets";
import type { OpenedPdf } from "@/pdf";
import type { PagePicture } from "./pagePicture";
import { drawPagePicture } from "./pagePicture";

/**
 * Putting PDF pages on the board (IN-1 … IN-7, ARCHITECTURE §9). Each page, or region of one, is
 * drawn by pdf.js at the sharpness the policy gives it, encoded as PNG and handed to the canvas
 * under the SHA-256 of its bytes. The same page at the same settings gives the same bytes, so it
 * is stored once however often it is inserted (IN-5). Then the pictures go on the board, as
 * reference images or as the backgrounds of new sheets.
 *
 * Pages are drawn one at a time and each canvas is let go before the next, so a long document
 * never holds more than one full-size picture in memory.
 */

/** What an insert did, for the message afterwards. */
export interface InsertResult {
  readonly count: number;
  readonly mode: InsertMode;
  /** Bytes of PNG data the inserted pictures hold, each distinct picture counted once. */
  readonly bytes: number;
  /** The pages that went in at reduced sharpness (IN-7). */
  readonly softPages: readonly number[];
  /** Ids of what was added: the pictures, or the new sheets. */
  readonly ids: readonly string[];
}

export interface InsertRequest {
  readonly pdf: OpenedPdf;
  readonly regions: readonly PageRegion[];
  readonly mode: InsertMode;
  readonly canvas: CanvasApi;
  readonly sheets: SheetsController;
  /** Told before each page is drawn, counting from 1. */
  readonly onProgress?: (done: number, total: number) => void;
  /** Makes the id of a new element. */
  readonly newId?: () => string;
}

/** The part of the board that is on screen, in scene units. */
export function visibleArea(canvas: CanvasApi): Rect {
  const view = canvas.getAppState();
  const zoom = view.zoom.value;
  return {
    x: -view.scrollX,
    y: -view.scrollY,
    width: view.width / zoom,
    height: view.height / zoom,
  };
}

function pictureAt(pictures: readonly PagePicture[], index: number): PagePicture {
  const picture = pictures[index];
  if (!picture) throw new Error("A page has no picture");
  return picture;
}

/** Reference images (IN-2): ordinary pictures in a row in the middle of the view. */
function placeReferences(
  canvas: CanvasApi,
  pictures: readonly PagePicture[],
  regions: readonly PageRegion[],
  newId: () => string,
): string[] {
  const sizes = regions.map((region) => {
    const size = regionSize(region);
    return { width: ptToUnits(size.width), height: ptToUnits(size.height) };
  });
  const rects = referenceLayout(sizes, visibleArea(canvas));
  const images: SceneElement[] = rects.map((rect, index) => {
    const picture = pictureAt(pictures, index);
    const image: SceneElement & Readonly<Record<string, unknown>> = {
      id: newId(),
      type: "image",
      ...rect,
      angle: 0,
      fileId: picture.file.id,
      status: "saved",
      scale: [1, 1],
      crop: null,
      locked: false,
      frameId: null,
      groupIds: [],
    };
    return image;
  });
  canvas.applyElements([...canvas.getElements(), ...images], { undoable: true });
  const ids = images.map((image) => image.id);
  canvas.selectElements(ids);
  return ids;
}

export async function insertPages(request: InsertRequest): Promise<InsertResult> {
  const { pdf, regions, mode, canvas, sheets } = request;
  const newId = request.newId ?? (() => crypto.randomUUID());
  const pictures: PagePicture[] = [];
  for (const [index, region] of regions.entries()) {
    request.onProgress?.(index + 1, regions.length);
    pictures.push(await drawPagePicture(pdf, region));
  }
  // The same picture twice is one file.
  const files = new Map(pictures.map((picture) => [picture.file.id, picture]));
  canvas.addFiles([...files.values()].map((picture) => picture.file));
  const bytes = [...files.values()].reduce((sum, picture) => sum + picture.bytes, 0);

  const ids =
    mode === "reference"
      ? placeReferences(canvas, pictures, regions, newId)
      : sheets.addPdfPages(
          regions.map((region, index) => ({
            fileId: pictureAt(pictures, index).file.id,
            paper: regionSize(region),
          })),
        );
  return {
    count: regions.length,
    mode,
    bytes,
    softPages: regions
      .filter((_, index) => pictures[index]?.plan.soft === true)
      .map((region) => region.pageNumber),
    ids,
  };
}
