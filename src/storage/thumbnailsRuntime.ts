import type { ThumbnailRecord } from "@/core/model";
import type { TriyaDatabase } from "./generations";
import type { NewThumbnail, ThumbnailsRepository } from "./types";

/**
 * Board thumbnails (UI-19, ARCHITECTURE §5.2, D-075): a cache of pictures made on this device.
 *
 * Deliberately outside everything that follows the user's work: no write here is noted for the
 * backup status or announced to the folder mirror (`changeTracking`), exports and the mirror never
 * read this table, and search does not look at it. A picture goes when its board leaves the Trash
 * for good (`trashRuntime`).
 */
export function createThumbnailsRepository({
  db,
  now,
}: {
  readonly db: TriyaDatabase;
  readonly now: () => number;
}): ThumbnailsRepository {
  return {
    async get(boardId) {
      return db.thumbnails.get(boardId);
    },

    async versions() {
      // Keys of the compound index only: no picture's bytes are read.
      const keys = (await db.thumbnails.orderBy("[boardId+draftHash]").keys()) as unknown as [
        string,
        string,
      ][];
      return new Map(keys.map(([boardId, draftHash]) => [boardId, draftHash]));
    },

    async put(picture: NewThumbnail) {
      return db.transaction("rw", db.boards, db.thumbnails, async () => {
        // A board that has left the Trash for good meanwhile gets no picture: it would never be
        // removed again.
        if (!(await db.boards.get(picture.boardId))) return false;
        const record: ThumbnailRecord = { ...picture, madeAt: now() };
        await db.thumbnails.put(record);
        return true;
      });
    },

    async forget(boardId) {
      await db.thumbnails.delete(boardId);
    },
  };
}
