import type { SavedDraft } from "./maker";

/**
 * Called after each save of the editor: the board's picture follows when the page is quiet. The
 * maker is fetched on the first save.
 */
export function noteDraftSaved(saved: SavedDraft): void {
  // Pictures are drawn by a browser; there is none in unit tests of the editor's code.
  if (typeof window === "undefined") return;
  import("./maker").then(
    (maker) => maker.thumbnailMaker().noteSaved(saved),
    (error: unknown) => console.error("The picture maker could not be loaded", error),
  );
}
