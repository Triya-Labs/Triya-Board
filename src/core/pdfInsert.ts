import {
  INSERT_DPI,
  INSERT_MAX_PIXELS,
  INSERT_REFERENCE_VIEW_FILL,
  INSERT_ROW_GAP_SHARE,
  INSERT_SOFT_PAGE_MIN_AREA_MM2,
} from "./limits";
import type { Rect, Size } from "./sheets";
import { POINTS_PER_INCH, paperSizePt, SAME_PAPER_PT } from "./sheets";
import type { SheetOrientation, SheetSize } from "./triyaMeta";
import { SHEET_SIZES } from "./triyaMeta";

/**
 * PDF page insert (IN-1 … IN-7, ARCHITECTURE §9) as pure functions: how sharp a page or region
 * is drawn, when that sharpness is a compromise, and where the pictures go on the canvas.
 *
 * Sizes of the source PDF are in points (1/72 inch), as pdf.js gives them.
 */

const MM_PER_POINT = 25.4 / POINTS_PER_INCH;

/** What the user asked to insert: a whole page, or a region of one (IN-6). */
export interface PageRegion {
  /** Counted from 1. */
  readonly pageNumber: number;
  /** The page, in points. */
  readonly page: Size;
  /** The part of the page to insert, in points from its top-left corner. Absent: all of it. */
  readonly crop?: Rect;
}

/** How a page or region is drawn as a picture (IN-5, IN-7). */
export interface RenderPlan {
  /** Dots per inch of the source page. */
  readonly dpi: number;
  readonly pixelWidth: number;
  readonly pixelHeight: number;
  /** True when the pixel budget, not the 300 DPI, set the sharpness. */
  readonly capped: boolean;
  /** True for a whole page of A2 or larger: the dialog warns that small text may be soft. */
  readonly soft: boolean;
}

/** The size in points of what a region inserts. */
export function regionSize(region: PageRegion): Size {
  return region.crop
    ? { width: region.crop.width, height: region.crop.height }
    : { width: region.page.width, height: region.page.height };
}

/**
 * Whether a whole page is so large that it is inserted at reduced sharpness with a warning
 * (IN-7): A2 or larger, by area. The test is on the page's size, not on the sharpness it gets.
 */
export function isLargePage(page: Size): boolean {
  const areaMm2 = page.width * MM_PER_POINT * (page.height * MM_PER_POINT);
  return areaMm2 >= INSERT_SOFT_PAGE_MIN_AREA_MM2;
}

/**
 * The sharpness policy (IN-5, IN-6, IN-7): 300 DPI, limited so that the picture has no more than
 * the pixel budget. A region is drawn at the sharpness its own area allows, so a small crop of an
 * A0 page still gets the full 300 DPI.
 */
export function renderPlan(
  region: PageRegion,
  dpi: number = INSERT_DPI,
  maxPixels: number = INSERT_MAX_PIXELS,
): RenderPlan {
  const size = regionSize(region);
  const widthIn = size.width / POINTS_PER_INCH;
  const heightIn = size.height / POINTS_PER_INCH;
  const budgetDpi = Math.sqrt(maxPixels / (widthIn * heightIn));
  const used = Math.min(dpi, budgetDpi);
  // Rounded down, so that the picture never ends up a pixel over the budget.
  const pixelWidth = Math.max(1, Math.floor(widthIn * used));
  const pixelHeight = Math.max(1, Math.floor(heightIn * used));
  return {
    dpi: used,
    pixelWidth,
    pixelHeight,
    capped: budgetDpi < dpi,
    soft: region.crop === undefined && isLargePage(region.page),
  };
}

/**
 * Where reference images go (IN-2): side by side in a row, in the given order, the row centred
 * in the visible part of the canvas and scaled so that it fills `fill` of the view along its
 * tighter side. Each picture keeps its shape. `view` is the visible canvas in scene units.
 */
export function referenceLayout(
  sizes: readonly Size[],
  view: Rect,
  fill: number = INSERT_REFERENCE_VIEW_FILL,
  gapShare: number = INSERT_ROW_GAP_SHARE,
): Rect[] {
  if (sizes.length === 0) return [];
  const tallest = Math.max(...sizes.map((size) => size.height));
  const gap = tallest * gapShare;
  const rowWidth = sizes.reduce((sum, size) => sum + size.width, 0) + gap * (sizes.length - 1);
  const scale = Math.min((view.width * fill) / rowWidth, (view.height * fill) / tallest);
  const left = view.x + (view.width - rowWidth * scale) / 2;
  const middle = view.y + view.height / 2;
  let x = left;
  return sizes.map((size) => {
    const rect: Rect = {
      x,
      y: middle - (size.height * scale) / 2,
      width: size.width * scale,
      height: size.height * scale,
    };
    x += (size.width + gap) * scale;
    return rect;
  });
}

/**
 * The named paper a page is closest to, and its orientation, for a sheet made from the page
 * (IN-3). The sheet keeps the page's exact size in `paper`; the name is what the sheet list and
 * the frame's name say when the page is one of the named sizes, and what "change paper" starts
 * from otherwise.
 */
export function nearestPaper(page: Size): {
  readonly size: SheetSize;
  readonly orientation: SheetOrientation;
  /** True when the page is that paper, to within a point. */
  readonly exact: boolean;
} {
  const orientation: SheetOrientation = page.width > page.height ? "landscape" : "portrait";
  let best: { size: SheetSize; distance: number } | undefined;
  for (const size of SHEET_SIZES) {
    const paper = paperSizePt(size, orientation);
    const distance = Math.max(
      Math.abs(paper.width - page.width),
      Math.abs(paper.height - page.height),
    );
    if (!best || distance < best.distance) best = { size, distance };
  }
  if (!best) throw new Error("There is no paper size");
  return { size: best.size, orientation, exact: best.distance <= SAME_PAPER_PT };
}

/** How the insert dialog puts pages on the board (IN-2, IN-3). */
export type InsertMode = "reference" | "background";
export const DEFAULT_INSERT_MODE: InsertMode = "reference";

/** Reads a remembered insert mode (IN-4). Anything else is the default. */
export function parseInsertMode(value: unknown): InsertMode {
  return value === "background" || value === "reference" ? value : DEFAULT_INSERT_MODE;
}

/** "1.4 MB", "820 kB": the size of the stored pictures, for the message after an insert. */
export function formatBytes(bytes: number): string {
  if (bytes >= 1_000_000) return `${(bytes / 1_000_000).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1_000))} kB`;
}
