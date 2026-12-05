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
 * How much slower than plain Excalidraw the editor may be to become interactive, as a ratio
 * (PERF-1, ARCHITECTURE §12). 1.1 means "at most 10 % slower". Checked by tests/e2e/perf.spec.ts.
 */
export const MAX_STARTUP_RATIO_VS_PLAIN_EXCALIDRAW = 1.1;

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

/** A suggested document number has at least this many digits: SK-001 (DOC-2). */
export const NUMBER_MIN_DIGITS = 3;

/** Longest name or title of a board, folder or project, and longest document number. */
export const NAME_MAX_LENGTH = 120;
export const NUMBER_MAX_LENGTH = 40;

/** The project tree indents this many levels; deeper folders stay at the last indent (ORG-1). */
export const TREE_MAX_INDENT_LEVELS = 8;

/** Search shows at most this many boards, and this much canvas text around a match (SRCH-1). */
export const SEARCH_MAX_RESULTS = 100;
export const SEARCH_SNIPPET_CHARS = 80;

/** The largest `.excalidraw` file the app will try to open (EXP-5). */
export const MAX_OPEN_FILE_BYTES = 200 * 1024 * 1024;

/** How long a message that reports success stays up before it goes away by itself. */
export const INFO_NOTICE_MS = 8_000;
