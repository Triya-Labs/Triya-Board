import type { SavedDraft } from "./maker";
import { browserIdle } from "./quiet";

type Maker = typeof import("./maker");

let maker: Promise<Maker> | undefined;

function loadMaker(): Promise<Maker> {
  maker ??= import("./maker");
  return maker;
}

/**
 * Fetches the picture maker once the open board's page is idle, so that a save never has to
 * fetch code. Code fetched in the moment after "Reload to update" leaves Chrome's new service
 * worker waiting for good (D-075), and a save is exactly what that button starts with.
 */
export function preloadThumbnailMaker(): void {
  if (typeof window === "undefined") return;
  void browserIdle().then(() =>
    loadMaker().catch((error: unknown) => {
      maker = undefined;
      console.error("The picture maker could not be loaded", error);
    }),
  );
}

/** Called after each save of the editor: the board's picture follows when the page is quiet. */
export function noteDraftSaved(saved: SavedDraft): void {
  // Pictures are drawn by a browser; there is none in unit tests of the editor's code.
  if (typeof window === "undefined") return;
  loadMaker().then(
    (loaded) => loaded.thumbnailMaker().noteSaved(saved),
    (error: unknown) => {
      maker = undefined;
      console.error("The picture maker could not be loaded", error);
    },
  );
}
