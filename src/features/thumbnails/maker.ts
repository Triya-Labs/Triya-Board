import { THUMBNAIL_MIN_INTERVAL_MS } from "@/core/limits";
import type { StoredElement } from "@/core/model";
import type { CanvasApi } from "@/excalidraw";
import { loadThumbnailPainter } from "@/excalidraw/loader";
import type { Storage } from "@/storage";
import { readStorage } from "@/storage";
import type { PaintDeps } from "./paint";
import { paintBoard } from "./paint";
import { quietWatch } from "./quiet";
import { recordJob } from "./trace";

/** A save the editor has just made: the board, its canvas and the stored draft's hash. */
export interface SavedDraft {
  readonly storage: Pick<Storage, "thumbnails">;
  readonly boardId: string;
  readonly canvas: Pick<CanvasApi, "getElements" | "getFiles" | "snapshotScene" | "getAppState">;
  readonly draftHash: string;
}

/** How soon to look again when the canvas says a pointer is down. */
const POINTER_RECHECK_MS = 250;

export interface MakerDeps extends PaintDeps {
  readonly wait: (ms: number) => Promise<void>;
  readonly intervalMs?: number;
}

export interface ThumbnailMaker {
  /** Called after every save. The picture follows when the page is quiet, at most every 10 s. */
  noteSaved(saved: SavedDraft): void;
  /** Resolves when no picture is waiting to be made. For tests. */
  settled(): Promise<void>;
}

/**
 * Makes a board's picture after the editor saves it (UI-19, D-075): only when the saved draft
 * differs from the picture's, never more than once in 10 s per board (the last save is always
 * pictured in the end), never while a pointer is down, and one picture at a time.
 */
export function createThumbnailMaker(deps: MakerDeps): ThumbnailMaker {
  const interval = deps.intervalMs ?? THUMBNAIL_MIN_INTERVAL_MS;
  /** The newest save per board that has not been pictured yet. */
  const waiting = new Map<string, SavedDraft>();
  /** When each board's last picture was made. */
  const madeAt = new Map<string, number>();
  /** The draft hash each board's stored picture was made from, once known. */
  const pictured = new Map<string, string>();
  const running = new Map<string, Promise<void>>();
  /** One picture at a time, whichever board it is of. */
  let painting: Promise<unknown> = Promise.resolve();

  const run = async (boardId: string) => {
    for (;;) {
      const since = deps.now() - (madeAt.get(boardId) ?? Number.NEGATIVE_INFINITY);
      if (since < interval) await deps.wait(interval - since);
      await deps.watch.whenQuiet();
      const saved = waiting.get(boardId);
      if (!saved) return;
      // The canvas itself knows best whether a stroke is under way, even one that began before
      // this window watched the pointer.
      if (
        saved.canvas.snapshotScene() !== undefined &&
        saved.canvas.getAppState().cursorButton === "down"
      ) {
        await deps.wait(POINTER_RECHECK_MS);
        continue;
      }
      waiting.delete(boardId);
      const turn = painting.then(() => picture(saved));
      painting = turn.catch(() => undefined);
      await turn;
      if (!waiting.has(boardId)) return;
    }
  };

  const picture = async (saved: SavedDraft) => {
    const { boardId, draftHash, canvas } = saved;
    const outcome = await paintBoard(deps, saved.storage, {
      boardId,
      draftHash,
      pictureHash: pictured.get(boardId),
      by: "editor",
      // The canvas as it is now: it may be newer than the save, never older. A later save
      // brings the hash up to date.
      elements: async () =>
        canvas.snapshotScene() === undefined
          ? undefined
          : (canvas.getElements() as unknown as readonly StoredElement[]),
      draw: (painter, elements) => painter.renderThumbnail(elements, canvas.getFiles()),
    });
    if (outcome === "made" || outcome === "too-large") madeAt.set(boardId, deps.now());
    if (outcome !== "skipped") pictured.set(boardId, draftHash);
    if (outcome === "blank") pictured.delete(boardId);
  };

  return {
    noteSaved(saved) {
      // A save that changed only the view (scroll, zoom) changes no picture.
      if (pictured.get(saved.boardId) === saved.draftHash && !waiting.has(saved.boardId)) return;
      waiting.set(saved.boardId, saved);
      if (running.has(saved.boardId)) return;
      const job = run(saved.boardId)
        .catch((error: unknown) => console.error("A board's picture could not be made", error))
        .finally(() => running.delete(saved.boardId));
      running.set(saved.boardId, job);
    },
    async settled() {
      while (running.size > 0) await Promise.all(running.values());
    },
  };
}

let maker: ThumbnailMaker | undefined;

/** The maker of this window. */
export function thumbnailMaker(): ThumbnailMaker {
  maker ??= createThumbnailMaker({
    watch: quietWatch(),
    painter: loadThumbnailPainter,
    storageCritical: async () => (await readStorage()).level === "critical",
    now: () => performance.now(),
    wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    record: recordJob,
  });
  return maker;
}
