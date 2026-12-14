import { useEffect } from "react";
import { noteDraftSaved, preloadThumbnailMaker } from "./afterSave";
import type { SavedDraft } from "./maker";
import { quietWatch } from "./quiet";

/**
 * The editor's part of board thumbnails (UI-19): from the moment the board's tools are up it
 * watches the pointer, so that the first picture already knows whether a stroke is under way, and
 * after each save it asks for the board's picture, which is made once the page is quiet. The maker's
 * code is fetched when the page is first idle, never by a save.
 */
export function useBoardThumbnail({
  storage,
  boardId,
  canvas,
  savedHash,
  saveCount,
}: {
  readonly storage: SavedDraft["storage"] | undefined;
  readonly boardId: string;
  readonly canvas: SavedDraft["canvas"];
  /** The hash of the draft as the editor last stored it. */
  readonly savedHash: string | undefined;
  /** How many saves the editor has made; each one may call for a new picture. */
  readonly saveCount: number;
}): void {
  useEffect(() => {
    quietWatch();
    preloadThumbnailMaker();
  }, []);

  useEffect(() => {
    if (storage && savedHash !== undefined && saveCount > 0) {
      noteDraftSaved({ storage, boardId, canvas, draftHash: savedHash });
    }
  }, [storage, boardId, canvas, savedHash, saveCount]);
}
