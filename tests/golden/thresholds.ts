/**
 * The limits of the PDF fidelity suite (docs/TESTING.md, "PDF fidelity"). They were set once, in
 * Phase 6, and are frozen: changing one, or taking a scene out of the corpus, needs a
 * DECISIONS.md entry that names the case.
 */

/** A PDF page is drawn at this many pixels per point: 144 dots per inch. */
export const PIXELS_PER_POINT = 2;

/** pixelmatch's own per-pixel threshold: how different two pixels must be to count. */
export const PIXEL_THRESHOLD = 0.1;

/** At most this share of a page's pixels may differ. */
export const MAX_DIFFERING_SHARE = 0.005;

/** The largest patch of differing pixels that touch may be this share of the page. */
export const MAX_REGION_SHARE = 0.0005;

/** A line of text starts within this many points of where the canvas draws it. */
export const MAX_TEXT_OFFSET_PT = 0.5;

/**
 * Where one element is, the canvas and the PDF have the same amount drawn, within this share
 * of the larger amount. It is this wide because pdf.js draws a line thinner than a pixel one
 * pixel wide, as PDF readers do, where the canvas draws it faint: the thin lines of a hatched
 * fill come out up to a quarter stronger. What this limit is for is larger: a stroke or a fill
 * that is missing, there twice, or solid where it should be dashed.
 */
export const MAX_INK_DIFFERENCE = 0.3;

/** Less than this much, in pixels' worth, on both sides counts as nothing drawn. */
export const MIN_INK = 20;
