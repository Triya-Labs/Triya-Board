import type { StoredElement } from "@/core/model";
import { canHaveThumbnail, emptyDraftHash } from "@/core/thumbnails";
import type { ThumbnailPainter, ThumbnailPicture } from "@/excalidraw";
import type { Storage } from "@/storage";
import type { QuietWatch } from "./quiet";
import { announceThumbnail } from "./signal";
import type { ThumbnailJob } from "./trace";

/** What draws pictures: the canvas adapter's painter, or a stand-in in tests. */
export type Painter = ThumbnailPainter;

/** What making pictures needs, replaceable in tests. */
export interface PaintDeps {
  readonly watch: QuietWatch;
  readonly painter: () => Promise<Painter>;
  /** True when storage is nearly full (STO-5): no cache grows then. */
  readonly storageCritical: () => Promise<boolean>;
  readonly now: () => number;
  readonly record: (job: ThumbnailJob) => void;
}

/** A picture for a board that gets none: too large to draw at a cost that is fair. */
const NO_PICTURE = { bytes: new ArrayBuffer(0), mimeType: "", width: 0, height: 0 } as const;

export type Outcome = ThumbnailJob["outcome"];

/**
 * Makes one board's picture from the elements `draw` hands over, unless it is not needed. The
 * caller has waited for a quiet moment. Says what happened.
 */
export async function paintBoard(
  deps: PaintDeps,
  storage: Pick<Storage, "thumbnails">,
  job: {
    readonly boardId: string;
    readonly draftHash: string;
    /** The stored picture's draft hash, when the caller knows it already. */
    readonly pictureHash?: string;
    readonly by: ThumbnailJob["by"];
    /** The elements to draw, or undefined when they are gone. */
    readonly elements: () => Promise<readonly StoredElement[] | undefined>;
    readonly draw: (
      painter: Painter,
      elements: readonly StoredElement[],
    ) => Promise<ThumbnailPicture | undefined>;
  },
): Promise<Outcome> {
  const startedAt = deps.now();
  const pressesAtStart = deps.watch.presses();
  const pointerDownAtStart = deps.watch.pointerDown();
  const outcome = await decide();
  deps.record({
    boardId: job.boardId,
    by: job.by,
    outcome,
    pointerDownAtStart,
    pressedDuring: deps.watch.presses() !== pressesAtStart,
    startedAt,
    endedAt: deps.now(),
  });
  return outcome;

  async function decide(): Promise<Outcome> {
    const { boardId, draftHash } = job;
    if (draftHash === (await emptyDraftHash())) {
      // Nothing on the board: Home says "No drawing yet", and no picture is kept.
      if (job.pictureHash !== undefined || (await storage.thumbnails.get(boardId))) {
        await storage.thumbnails.forget(boardId);
        announceThumbnail(boardId);
      }
      return "blank";
    }
    const pictureHash = job.pictureHash ?? (await storage.thumbnails.get(boardId))?.draftHash;
    if (pictureHash === draftHash) return "unchanged";
    if (await deps.storageCritical()) return "skipped";
    const elements = await job.elements();
    if (!elements) return "skipped";
    if (!canHaveThumbnail(elements.length)) {
      if (elements.length === 0) return "skipped";
      await storage.thumbnails.put({ boardId, draftHash, ...NO_PICTURE });
      announceThumbnail(boardId);
      return "too-large";
    }
    const picture = await job.draw(await deps.painter(), elements);
    if (!picture) return "skipped";
    if (!(await storage.thumbnails.put({ boardId, draftHash, ...picture }))) return "skipped";
    announceThumbnail(boardId);
    return "made";
  }
}
