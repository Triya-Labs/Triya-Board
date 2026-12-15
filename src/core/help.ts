/**
 * Triya Board's own help (HELP-1, DECISIONS D-100): a page of its own at `/help/`, built from
 * `help/index.html` next to the app and precached with it, so it works offline. The app opens it
 * in a new tab, at the top or at one of its sections. `src/ui/helpPage.test.ts` checks that every
 * section named here is on the page.
 */

/** Where the help page is served, on the app's own origin. */
export const HELP_PATH = "/help/";

/** The sections the app links to, by the id of their heading on the help page. */
export const HELP_SECTIONS = [
  "start",
  "editor",
  "home",
  "explorer",
  "drawing",
  "style",
  "grid-and-snap",
  "sheets",
  "title-strip",
  "identity",
  "revisions",
  "pdf",
  "insert-pdf",
  "annotations",
  "library",
  "backup",
  "trash",
  "search",
  "windows",
  "offline",
  "shortcuts",
  "excalidraw",
  "report-bugs",
] as const;

export type HelpSection = (typeof HELP_SECTIONS)[number];

/** The address of the help page, or of one of its sections. */
export function helpAddress(section?: HelpSection): string {
  return section === undefined ? HELP_PATH : `${HELP_PATH}#${section}`;
}

/**
 * Excalidraw's documentation, offered on the help page for reference only: the canvas is
 * Excalidraw, and its own help covers its drawing tools in depth. Opened by the user as a link;
 * the app never requests it (PRV-1).
 */
export const EXCALIDRAW_DOCS_URL = "https://docs.excalidraw.com";
