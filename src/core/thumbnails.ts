import { canonicalDraftContent } from "./draftContent";
import { sha256Hex } from "./hash";
import { THUMBNAIL_MAX_ELEMENTS } from "./limits";
import type { BoardRecord } from "./model";

/**
 * Board thumbnails (UI-19, ARCHITECTURE §5.2, D-075): which boards need a picture. Pure; the
 * pictures themselves are drawn by the canvas adapter (where the drawing sits: `thumbnailFit`).
 */

/** What a board's picture is like, as Home shows it. */
export type ThumbnailState =
  /** The picture shows the board as it is stored. */
  | "fresh"
  /** There is a picture, of an older version of the board. It is shown until it is replaced. */
  | "stale"
  /** No picture yet: the board was not changed on this device since pictures were made. */
  | "missing"
  /** Nothing is drawn on the board: no picture is needed ("No drawing yet"). */
  | "blank";

let emptyHash: Promise<string> | undefined;

/** The `draftHash` of a board with nothing on it (ARCHITECTURE §5.3). */
export function emptyDraftHash(): Promise<string> {
  emptyHash ??= sha256Hex(canonicalDraftContent([]));
  return emptyHash;
}

/**
 * The state of a board's picture. `pictureHash` is the draft hash the stored picture was made
 * from, or undefined when there is none.
 */
export function thumbnailState(
  board: Pick<BoardRecord, "draftHash">,
  pictureHash: string | undefined,
  blankHash: string,
): ThumbnailState {
  if (board.draftHash === blankHash) return "blank";
  if (pictureHash === undefined) return "missing";
  return pictureHash === board.draftHash ? "fresh" : "stale";
}

/** Whether a drawing of this many elements gets a picture at all. */
export function canHaveThumbnail(elementCount: number): boolean {
  return elementCount > 0 && elementCount <= THUMBNAIL_MAX_ELEMENTS;
}

/**
 * The boards Home makes pictures for on one visit: those with none or an outdated one, never a
 * blank board, in the order given (the most recently opened first), at most `limit`.
 */
export function boardsNeedingThumbnails(
  boards: readonly Pick<BoardRecord, "id" | "draftHash">[],
  pictures: ReadonlyMap<string, string>,
  blankHash: string,
  limit: number,
): string[] {
  const wanted: string[] = [];
  for (const board of boards) {
    if (wanted.length >= limit) break;
    const state = thumbnailState(board, pictures.get(board.id), blankHash);
    if (state === "missing" || state === "stale") wanted.push(board.id);
  }
  return wanted;
}
