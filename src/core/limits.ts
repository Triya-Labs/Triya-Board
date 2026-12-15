/**
 * Limits and thresholds. Every tunable number in the app lives here (CLAUDE.md).
 */

/**
 * A viewport whose shorter side is below this many CSS pixels is treated as a phone and gets the
 * notice instead of the app (PRD §2, ARCHITECTURE §11).
 */
export const PHONE_MAX_SHORT_SIDE_PX = 600;

/** Smallest touch target for Triya Board's own controls, in CSS pixels (PRD §2). */
export const MIN_TOUCH_TARGET_PX = 44;

/**
 * Height of Triya Board's own controls where the main pointer is a mouse or a trackpad, like
 * Excalidraw's own buttons, and of its text fields (UI-3, DECISIONS D-050). A finger or a pencil
 * always gets MIN_TOUCH_TARGET_PX. Mirrored by --tb-control-h and --tb-field-h in
 * src/ui/tokens.css.
 */
export const MIN_POINTER_TARGET_PX = 36;
export const FIELD_HEIGHT_PX = 40;

/** A press held this long without moving more than the slop counts as a long press. */
export const LONG_PRESS_MS = 500;
export const LONG_PRESS_SLOP_PX = 8;

/** A tooltip shows after the mouse has rested this long, and after a long press stays this long. */
export const TOOLTIP_DELAY_MS = 400;
export const TOOLTIP_TOUCH_SHOW_MS = 1_500;

/**
 * The document island (UI-5) shows its breadcrumb and its status word only when the top row
 * leaves it this much room; with less it shows Home, the number, as much of the title as fits,
 * and the status as a dot. The number is never shortened.
 */
export const ISLAND_FULL_ROOM_PX = 320;

/** A click on the board's name with a mouse waits this long for a second click (UI-5). */
export const DOUBLE_CLICK_WAIT_MS = 250;

/**
 * How much slower than plain Excalidraw the editor may be to become interactive, as a ratio
 * (PERF-1, ARCHITECTURE §12). 1.1 means "at most 10 % slower". Checked by tests/e2e/perf.spec.ts.
 */
export const MAX_STARTUP_RATIO_VS_PLAIN_EXCALIDRAW = 1.1;

/**
 * How much more main-thread work than plain Excalidraw a screen frame may take while drawing or
 * panning on a busy board, as a ratio (PERF-1: "drawing is never slower"). Checked by
 * tests/e2e/perf.spec.ts on a board of more than 1,000 elements.
 */
export const MAX_DRAWING_WORK_RATIO_VS_PLAIN_EXCALIDRAW = 1.1;

/**
 * How long after the first screen is ready the service worker is registered. Registering starts
 * the download of everything needed offline (about 20 MB on a first visit), which must not
 * compete with start-up (PERF-1).
 */
export const SERVICE_WORKER_DELAY_AFTER_STARTUP_MS = 1_000;

/**
 * If no screen reports that it is ready (for example on the phone notice), start-up counts as
 * finished this long after the app shell has mounted.
 */
export const STARTUP_SETTLE_FALLBACK_MS = 8_000;

/**
 * After "Reload to update", the new version normally takes over at once. Chrome can leave it
 * waiting when code is fetched at that moment (DECISIONS D-089), so the page asks it again every
 * UPDATE_NUDGE_MS, and after UPDATE_NUDGE_TRIES reloads anyway rather than look stuck.
 */
export const UPDATE_NUDGE_MS = 1_500;
export const UPDATE_NUDGE_TRIES = 4;

/** How long the canvas must be quiet before the draft is saved (ARCHITECTURE §5.3). */
export const AUTOSAVE_DEBOUNCE_MS = 500;

/**
 * How long "Take over editing here" waits for the window that is editing to save and let go,
 * before it takes the board anyway (STO-6). A window the browser has frozen in the background
 * cannot answer, and it saved when it was hidden.
 */
export const TAKE_OVER_WAIT_MS = 2_000;

/**
 * A window that finds its board locked looks once more after this long before it settles for
 * read-only: the lock of a window that is just closing takes a moment to clear.
 */
export const LOCK_RETRY_DELAY_MS = 60;

const DAY_MS = 24 * 60 * 60 * 1_000;

/** How long a deleted item stays in the Trash before it is removed for good (TRASH-1). */
export const TRASH_RETENTION_DAYS = 30;
export const TRASH_RETENTION_MS = TRASH_RETENTION_DAYS * DAY_MS;

/** How often an open app looks for expired Trash items, after the check at start-up (TRASH-2). */
export const TRASH_EXPIRY_CHECK_INTERVAL_MS = DAY_MS;

/** How many boards the home screen lists under "Recent" (HOME-1). */
export const RECENT_BOARDS_SHOWN = 8;

/**
 * Home's left pane (UI-18): its width can be dragged between these, and is remembered. Below
 * `HOME_DRAWER_BELOW_PX` of window width (an upright iPad) it is a drawer instead; the same
 * number is in HomeScreen.css's media query.
 */
export const HOME_PANE_MIN_PX = 240;
export const HOME_PANE_MAX_PX = 320;
export const HOME_PANE_DEFAULT_PX = 272;
export const HOME_PANE_KEY_STEP_PX = 16;
export const HOME_DRAWER_BELOW_PX = 960;

/** A suggested document number has at least this many digits: SK-001 (DOC-2). */
export const NUMBER_MIN_DIGITS = 3;

/** Longest name or title of a board, folder or project, and longest document number. */
export const NAME_MAX_LENGTH = 120;
export const NUMBER_MAX_LENGTH = 40;

/** The project tree indents this many levels; deeper folders stay at the last indent (ORG-1). */
export const TREE_MAX_INDENT_LEVELS = 8;

/** How many tree changes of this session Undo can take back (REDESIGN.md §6.3). */
export const TREE_UNDO_STEPS = 20;

/**
 * The Explorer draws every row up to this many; a longer tree draws only the rows in view and
 * this many around them (TREE-12).
 */
export const TREE_VIRTUAL_FROM_ROWS = 200;
export const TREE_OVERSCAN_ROWS = 30;

/**
 * Drag and drop in the Explorer (TREE-9, REDESIGN.md §6.2). A mouse drag starts after this many
 * pixels; a finger or pencil first holds still (LONG_PRESS_SLOP_PX) for TREE_DRAG_HOLD_MS. A
 * folded folder held under a drag opens after TREE_DRAG_OPEN_MS. Within TREE_DRAG_EDGE_PX of the
 * list's visible top or bottom it scrolls, up to TREE_DRAG_SCROLL_PX a frame.
 */
export const TREE_DRAG_MOUSE_PX = 6;
export const TREE_DRAG_HOLD_MS = 400;
export const TREE_DRAG_OPEN_MS = 600;
export const TREE_DRAG_EDGE_PX = 48;
export const TREE_DRAG_SCROLL_PX = 18;

/**
 * The Explorer beside the canvas (TREE-14, Phase 21): it is this wide, within the window, and
 * reads the tree again this long after the last stored change (a save, a rename, another
 * window), never once per save. Quick open lists at most this many boards.
 */
export const EDITOR_EXPLORER_MIN_PX = 280;
export const EDITOR_EXPLORER_MAX_PX = 360;
export const EDITOR_EXPLORER_REFRESH_MS = 800;
export const QUICK_OPEN_MAX_RESULTS = 50;

/** Search shows at most this many boards, and this much canvas text around a match (SRCH-1). */
export const SEARCH_MAX_RESULTS = 100;
export const SEARCH_SNIPPET_CHARS = 80;

/** The largest `.excalidraw` file the app will try to open (EXP-5). */
export const MAX_OPEN_FILE_BYTES = 200 * 1024 * 1024;

/** How long a toast that reports success stays up before it goes away by itself (UI-9). An error
 * stays until it is closed. */
export const INFO_NOTICE_MS = 6_000;

/**
 * How far an element may reach over a sheet's edge, in scene units, and still count as inside
 * the sheet; and how far it must reach into a sheet to count as on it (SHT-6). Half a screen
 * pixel at sheet scale 1: a shape drawn flush with the edge is not a crossing shape.
 */
export const SHEET_EDGE_TOLERANCE = 0.5;

/**
 * "Fit a sheet around my content" keeps this much paper free on every side, in millimetres on
 * the printed sheet (SHT-5).
 */
export const SHEET_FIT_MARGIN_MM = 10;

/** Text that would print smaller than this many points raises the small-text warning (SHT-5). */
export const MIN_PRINTED_TEXT_PT = 7;

/** A new sheet that would land on another one is put this many scene units beside it (SHT-1). */
export const SHEET_PLACEMENT_GAP = 80;

/** A sheet that is jumped to or newly placed fills this share of the view (SHT-4). */
export const SHEET_VIEW_FILL = 0.9;

/** How strongly the part of a crossing element outside its sheet is washed out (SHT-6). */
export const CROSSING_DIM_OPACITY = 0.65;

/**
 * The title strip (TTL-1, TTL-2). Sizes are on the printed sheet, in millimetres and points; on
 * the canvas they are multiplied by the sheet scale, so the strip always prints the same size.
 */
/** How far the strip stays from the sheet's left, right and bottom edges. */
export const TITLE_STRIP_INSET_MM = 5;
export const TITLE_STRIP_HEIGHT_MM = 15;
/** Space between a cell's edge and its text. */
export const TITLE_STRIP_CELL_PADDING_MM = 1.5;
/** The small word above each value ("TITLE", "REV"). Not under the small-text threshold. */
export const TITLE_STRIP_LABEL_PT = 7;
export const TITLE_STRIP_VALUE_PT = 9;
/** Title, project, number and author wrap to this many lines and are then cut short (TTL-2). */
export const TITLE_STRIP_MAX_LINES = 2;
/** The widths of the cells that do not stretch. Project and title share what is left. */
export const TITLE_STRIP_CELL_MM = {
  number: 30,
  revision: 12,
  date: 22,
  sheet: 16,
  author: 26,
  scale: 12,
} as const;
/** The share of the stretching space the project takes; the title has the rest. */
export const TITLE_STRIP_PROJECT_SHARE = 0.35;

/** The revision table on Sheet 1 (TTL-1): its widest, its columns and its rows. */
export const REVISION_TABLE_MAX_WIDTH_MM = 110;
export const REVISION_TABLE_ROW_MM = 6;
export const REVISION_TABLE_COLUMN_MM = { revision: 14, date: 24 } as const;
export const REVISION_TABLE_TEXT_PT = 8;
/** The table lists at most this many revisions, the latest ones, so it stays on the sheet. */
export const REVISION_TABLE_MAX_ROWS = 8;

/**
 * "Fit a sheet around my content" keeps this much paper free between the content and the title
 * strip (SHT-5, TTL-1).
 */
export const SHEET_FIT_STRIP_GAP_MM = 3;

/** Longest author name (TTL-3). */
export const AUTHOR_MAX_LENGTH = 60;

/** Longest revision label and longest revision description (REV-3, REV-4). */
export const REVISION_LABEL_MAX_LENGTH = 40;
export const REVISION_DESCRIPTION_MAX_LENGTH = 300;

/**
 * Sheets are put into a PDF as pictures at this many dots per inch on paper (ARCHITECTURE §8.1,
 * the raster emitter) …
 */
export const PDF_RASTER_DPI = 300;
/**
 * … but never as a picture of more than this many pixels: 4096 × 4096, the largest canvas an
 * iPad draws. A3 lands just under 300 DPI, A2 at about 208.
 */
export const PDF_RASTER_MAX_PIXELS = 4096 * 4096;
/** JPEG quality of those pictures, 0 to 1. */
export const PDF_RASTER_JPEG_QUALITY = 0.92;

/** The DRAFT mark on a PDF of unissued changes (REV-9): its size as a share of the page's shorter side. */
export const DRAFT_MARK_SIZE_SHARE = 0.22;
/** How strongly the DRAFT mark covers what is under it, 0 to 1. */
export const DRAFT_MARK_OPACITY = 0.28;

/** The issue preview draws a PDF page at most this many CSS pixels wide (REV-2). */
export const PDF_PREVIEW_MAX_WIDTH_PX = 1100;

/**
 * Making the PDF of a board with three sheets and 500 elements takes no longer than this, in
 * milliseconds, counted from a cold start of the PDF engine (phase 6 "done when"; checked in CI).
 */
export const PDF_BUILD_MAX_MS = 5000;

/**
 * How far the issue preview can be enlarged, as multiples of the page fitted to the dialog's
 * width (REV-2). The steps are what the zoom buttons move between.
 */
export const PDF_PREVIEW_ZOOMS: readonly number[] = [1, 1.5, 2, 3, 4];

/**
 * The preview never draws a page as a picture of more than this many pixels: 4096 × 4096, the
 * largest canvas an iPad is sure to give. Only the page being looked at is drawn enlarged; the
 * others stay at the fitted size, so a long document does not fill the tablet's memory.
 */
export const PDF_PREVIEW_MAX_PIXELS = 4096 * 4096;

/** "Show on canvas" brings a crossing element into view at this share of the view (SHT-6). */
export const CROSSING_VIEW_FILL = 0.5;

/**
 * How long issuing a revision waits for the font of a title strip's text before it gives up
 * (ARCHITECTURE §7.3, step 3). The fonts are bundled, so this only passes on a broken install.
 */
export const STRIP_TEXT_WAIT_MS = 5_000;

/**
 * How far the width of a line of text as the font's own tables give it may be from the width
 * the canvas measures, in scene units, for the PDF to draw the line as text glyph by glyph
 * (ARCHITECTURE §8.1). They agree to a thousandth when the canvas drew with the bundled font;
 * a line that is further off was drawn in some other way, and is put into the PDF as a picture
 * with its text laid under it.
 */
export const PDF_TEXT_WIDTH_TOLERANCE = 0.05;

/**
 * On a canvas that sets every glyph on a whole pixel, how far the step from one glyph to the
 * next may be from the step the font's own tables give, for the PDF to put the glyph where the
 * canvas has it (ARCHITECTURE §8.1): this many scene units for the rounding, plus
 * `PDF_TEXT_PIXEL_ADVANCE_EM` of the font size for the hinting, which moves the steps of some
 * fonts at small sizes by up to 0.15 em (Lilita One at 12 to 20 px in Chromium 159's headless
 * shell). A canvas that drew a monospaced font for a proportional one is further off.
 */
export const PDF_TEXT_PIXEL_ADVANCE_TOLERANCE = 1;
export const PDF_TEXT_PIXEL_ADVANCE_EM = 0.15;

/**
 * How far the PDF may move a glyph from where the font's own step puts it, in em, to follow a
 * canvas that sets type on whole pixels (ARCHITECTURE §8.1). Kept under the 0.102 em gap that
 * pdf.js, like other readers, takes for a space between words, so the text reads back as typed.
 */
export const PDF_TEXT_MAX_SPACING_EM = 0.08;

/**
 * The picture of a single element that cannot be matched as vector shapes reaches this many
 * scene units beyond the element's own box, for what is drawn outside it: the width of a
 * stroke, an arrowhead, the wobble of a hand-drawn line.
 */
export const PDF_RASTER_ELEMENT_MARGIN = 24;

/**
 * PDF page insert (IN-5, IN-6, IN-7, ARCHITECTURE §9). A page, or a region of one, is drawn
 * as a picture at this many dots per inch of the source page …
 */
export const INSERT_DPI = 300;
/**
 * … but never as a picture of more than this many pixels: 4096 × 4096, the largest canvas an
 * iPad is sure to draw (it returns a blank picture, without an error, for a larger one). A3
 * lands at about 294 DPI, A2 at 208, A1 at 147, A0 at 104.
 */
export const INSERT_MAX_PIXELS = 4096 * 4096;
/**
 * A whole page this large or larger (A2: 420 × 594 mm, by area, with 1 % to spare for pages
 * that are a little smaller than they say) is inserted with the warning that small text may be
 * soft (IN-7).
 */
export const INSERT_SOFT_PAGE_MIN_AREA_MM2 = 420 * 594 * 0.99;
/** Reference images fill this share of the visible canvas, along its tighter side (IN-2). */
export const INSERT_REFERENCE_VIEW_FILL = 0.65;
/** The space between pages laid out in a row, as a share of the tallest page's height. */
export const INSERT_ROW_GAP_SHARE = 0.05;
/** How wide the insert dialog draws a page's thumbnail, in CSS pixels. */
export const INSERT_THUMBNAIL_WIDTH_PX = 150;

/**
 * The stamp on a sheet made from a PDF page (TTL-4, ARCHITECTURE §6.3). Sizes are on the printed
 * sheet, like the title strip's, and are multiplied by the sheet scale on the canvas.
 */
export const STAMP_INSET_MM = 5;
export const STAMP_HEIGHT_MM = 11;
export const STAMP_CELL_MM = { number: 30, revision: 12, date: 22, mark: 24 } as const;

/**
 * The storage meter (STO-5, ARCHITECTURE §5.6): the share of the browser's quota at which it
 * warns, and at which new PDF inserts and new revisions are refused. Draft edits, exports and
 * backups are never refused.
 */
export const STORAGE_WARNING_SHARE = 0.7;
export const STORAGE_CRITICAL_SHARE = 0.9;
/** How often an open screen reads the storage estimate and the backup status again. */
export const STORAGE_STATUS_REFRESH_MS = 60_000;

/**
 * The backup reminder (STO-3, ARCHITECTURE §10.4): it appears once changes have gone this long
 * without a backup, and comes back this long after it was put off, until a backup is made.
 */
export const BACKUP_REMINDER_AFTER_MS = 7 * DAY_MS;
export const BACKUP_REMINDER_REPEAT_MS = DAY_MS;

/**
 * Export streams its zip (EXP-2): a file's bytes go to the zip in pieces of this size, and a
 * download that cannot be written to disk as it goes is gathered into a browser Blob each time
 * this much has been written, so the page itself never holds more than about that much.
 */
export const EXPORT_FEED_BYTES = 1024 * 1024;
export const EXPORT_DOWNLOAD_GATHER_BYTES = 16 * 1024 * 1024;

/** The largest zip the app will try to import (EXP-3). It is read into memory whole. */
export const MAX_IMPORT_FILE_BYTES = 1024 * 1024 * 1024;

/**
 * The folder mirror (STO-2, ARCHITECTURE §10.3). A change is written to the mirror this long after
 * the last save that came in, so a burst of saves is one write.
 */
export const MIRROR_DEBOUNCE_MS = 2_000;
/**
 * The window that runs the mirror also looks for changes this often, in case a change was made
 * where it could not hear of it (another window whose message was lost).
 */
export const MIRROR_SAFETY_INTERVAL_MS = 60_000;
/** While the mirror is written, its bookkeeping file is saved at least this often. */
export const MIRROR_MANIFEST_SAVE_MS = 2_000;
/**
 * Changes no older than this, with a mirror linked and working, are shown as "being mirrored"
 * rather than "not backed up": the mirror is on its way.
 */
export const MIRROR_CATCH_UP_MS = 2 * 60_000;

/**
 * Annotation tools (ANN-1, ARCHITECTURE §6.5). Lengths are scene units: 96 to the inch on paper
 * at sheet scale 1.
 *
 * A revision cloud's scallops are about this long along its edge, whatever the size of the cloud;
 * each edge gets a whole number of them.
 */
export const REVCLOUD_SCALLOP_UNITS = 40;
/** How far a scallop bulges out from the cloud's rectangle, as a share of the scallop length. */
export const REVCLOUD_BULGE_SHARE = 0.3;
/** How close a cloud must come to the shape its scallops call for to be left alone, in units. */
export const REVCLOUD_TOLERANCE_UNITS = 0.01;
/** The size of the text on a dimension, a leader and a balloon: 12 pt on paper at scale 1. */
export const ANNOTATION_TEXT_SIZE = 16;
/** The smallest diameter of a numbered balloon. It grows when its number needs more room. */
export const BALLOON_DIAMETER_UNITS = 40;
/** The gap between a leader's tail and its note. */
export const LEADER_TEXT_GAP_UNITS = 6;
/**
 * A drag with an annotation tool shorter than this on the screen, in CSS pixels, is a tap: the
 * dimension, leader and cloud tools make nothing of it.
 */
export const ANNOTATION_MIN_DRAG_PX = 8;

/**
 * How often an annotation's label is asked again to open for typing when Excalidraw did not take
 * the first Enter (ARCHITECTURE §6.5), and how long to wait in between.
 */
export const EDIT_TEXT_RETRIES = 3;
export const EDIT_TEXT_RETRY_MS = 150;

/**
 * Board thumbnails (UI-19, Phase 18, D-075). The picture is this many pixels, the drawing fitted
 * inside with a margin and never enlarged past its own size, on white.
 */
export const THUMBNAIL_WIDTH_PX = 480;
export const THUMBNAIL_HEIGHT_PX = 270;
export const THUMBNAIL_MARGIN_PX = 12;
export const THUMBNAIL_MAX_SCALE = 1;
/** WebP quality of a thumbnail. */
export const THUMBNAIL_QUALITY = 0.85;
/** A board's picture is made at most once in this long. */
export const THUMBNAIL_MIN_INTERVAL_MS = 10_000;
/**
 * No picture is made while a pointer is down, nor this soon after the last one went up: the next
 * stroke usually follows, and a picture of a large board is a long task.
 */
export const THUMBNAIL_QUIET_AFTER_POINTER_MS = 2_000;
/** How long a picture waits for the browser to be idle before it is made anyway. */
export const THUMBNAIL_IDLE_TIMEOUT_MS = 3_000;
/** Boards with more elements than this get no picture: it could cost more than the drawing. */
export const THUMBNAIL_MAX_ELEMENTS = 3_000;
/** Pictures Home makes, at most, for boards that have none, each time it is shown. */
export const THUMBNAIL_BACKFILL_PER_VISIT = 10;
/** How long Home must have been on screen before it starts making missing pictures. */
export const THUMBNAIL_BACKFILL_DELAY_MS = 1_500;

/**
 * The dock (UI-11, Phase 15, D-060). Pinned, it is kept open beside the canvas only while the
 * canvas is wider than this, in CSS pixels; narrower, it lies over the canvas. It is Excalidraw's
 * own rule for its sidebar (`dockedSidebarBreakpoint`), set here so that both agree.
 */
export const DOCK_MIN_CANVAS_WIDTH_PX = 1229;

/**
 * With Snap on, the end of a line, an arrow or an annotation catches on a key point of another
 * shape (a corner, the middle of a side, a centre, a line's end) this near to the pointer, in CSS
 * pixels on the screen (ANN-2, DECISIONS D-110).
 */
export const SNAP_RADIUS_PX = 10;
