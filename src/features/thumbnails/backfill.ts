import { THUMBNAIL_BACKFILL_PER_VISIT } from "@/core/limits";
import { boardsNeedingThumbnails, emptyDraftHash } from "@/core/thumbnails";
import { loadThumbnailPainter } from "@/excalidraw/loader";
import type { Storage } from "@/storage";
import { readStorage } from "@/storage";
import type { PaintDeps } from "./paint";
import { paintBoard } from "./paint";
import { quietWatch } from "./quiet";
import { recordJob } from "./trace";

export interface BackfillDeps extends PaintDeps {
  /** True once Home has left the screen: the job stops between pictures. */
  readonly cancelled: () => boolean;
  readonly limit?: number;
}

/**
 * Makes pictures for boards that have none, or an outdated one, while Home is on screen (UI-19,
 * D-075): boards opened most recently first, at most ten a visit, one at a time, each in a quiet
 * moment. Boards that were never changed on this device since pictures were made are the usual
 * case. Home starts this once it has been idle a moment; a start that goes straight to a board
 * never does. Returns how many boards it looked at.
 */
export async function backfillThumbnails(
  storage: Pick<Storage, "boards" | "drafts" | "blobs" | "thumbnails">,
  deps: BackfillDeps,
): Promise<number> {
  const limit = deps.limit ?? THUMBNAIL_BACKFILL_PER_VISIT;
  const [boards, pictures, blank] = await Promise.all([
    storage.boards.listRecent(),
    storage.thumbnails.versions(),
    emptyDraftHash(),
  ]);
  const wanted = boardsNeedingThumbnails(boards, pictures, blank, limit);
  let done = 0;
  for (const boardId of wanted) {
    await deps.watch.whenQuiet();
    if (deps.cancelled()) break;
    // The board as it is now: it may have changed, or gone to the Trash, since the list was read.
    const board = await storage.boards.get(boardId);
    if (!board) continue;
    done += 1;
    let files: Parameters<typeof storage.blobs.getFiles>[0] = [];
    await paintBoard(deps, storage, {
      boardId,
      draftHash: board.draftHash,
      pictureHash: pictures.get(boardId),
      by: "home",
      elements: async () => {
        const draft = await storage.drafts.get(boardId);
        files = draft?.fileIds ?? [];
        return draft?.elements;
      },
      draw: async (painter, elements) =>
        painter.renderStoredThumbnail(elements, await storage.blobs.getFiles(files)),
    });
  }
  return done;
}

/** Home's job, with the page's own quiet watch and painter. */
export function backfillOnHome(storage: Storage, cancelled: () => boolean): Promise<number> {
  return backfillThumbnails(storage, {
    watch: quietWatch(),
    painter: loadThumbnailPainter,
    storageCritical: async () => (await readStorage()).level === "critical",
    now: () => performance.now(),
    record: recordJob,
    cancelled,
  });
}
