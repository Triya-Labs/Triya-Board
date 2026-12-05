import type {
  BoardRecord,
  FolderRecord,
  ProjectRecord,
  TrashKind,
  TrashMembers,
  TrashOrigin,
  TrashRecord,
} from "@/core/model";
import { UNFILED_PROJECT_ID } from "@/core/model";
import { createBlobSweep, isUnderstoodKind, restoreTarget, trashExpiry } from "@/core/trash";
import { boardDisplayName, folderSubtree, locationPath } from "@/core/tree";
import {
  BoardNotFoundError,
  BuiltInProjectError,
  ItemNotFoundError,
  UnsupportedTrashKindError,
} from "./errors";
import type { TriyaDatabase } from "./generations";
import type { PurgeResult, RestoreResult, TrashRepository } from "./types";

/**
 * The Trash (TRASH-1, TRASH-2, ARCHITECTURE §7.5).
 *
 * Deleting sets `trashedAt` on the records and adds one `trash` row that lists them, in one
 * transaction. Restoring clears `trashedAt` on exactly those records. Removing for good deletes
 * exactly those records, and happens nowhere but here: when the Trash is emptied or an entry's
 * 30 days are over.
 */

export interface TrashContext {
  readonly db: TriyaDatabase;
  readonly now: () => number;
  readonly newId: () => string;
}

const isLive = (record: { readonly trashedAt: number | null }) => record.trashedAt === null;

const NOTHING_PURGED: PurgeResult = { entries: 0, boards: 0, folders: 0, projects: 0, blobs: 0 };

export function createTrashRepository({ db, now, newId }: TrashContext): TrashRepository {
  const liveFoldersIn = async (projectId: string): Promise<FolderRecord[]> =>
    (await db.folders.where("projectId").equals(projectId).toArray()).filter(isLive);
  const liveBoardsIn = async (projectId: string): Promise<BoardRecord[]> =>
    (await db.boards.where("projectId").equals(projectId).toArray()).filter(isLive);

  /** Must run inside a transaction over projects, folders and trash. */
  const addEntry = async (
    kind: TrashKind,
    targetId: string,
    label: string,
    place: Pick<TrashOrigin, "projectId" | "parentId">,
    members: TrashMembers,
    time: number,
  ): Promise<TrashRecord> => {
    // The path names the place as it is now, for the Trash screen; folders that are themselves
    // in the Trash still have their names.
    const path = locationPath(
      await db.projects.toArray(),
      await db.folders.where("projectId").equals(place.projectId).toArray(),
      place.projectId,
      place.parentId,
    );
    const entry: TrashRecord = {
      id: newId(),
      kind,
      targetId,
      label,
      origin: { ...place, path },
      members,
      trashedAt: time,
      expiresAt: trashExpiry(time),
    };
    await db.trash.add(entry);
    return entry;
  };

  /**
   * Removes entries for good, then the binaries nothing refers to. One transaction: either all
   * of it happens or none. `collectGarbage` forces the sweep even when no entry was removed.
   */
  const purge = async (
    pick: (entries: TrashRecord[]) => TrashRecord[],
    collectGarbage: boolean,
  ): Promise<PurgeResult> => {
    const tables = [
      db.projects,
      db.folders,
      db.boards,
      db.drafts,
      db.revisions,
      db.library,
      db.trash,
      db.blobs,
    ];
    return db.transaction("rw", tables, async () => {
      // An entry of a kind this version does not know is left exactly as it is.
      const entries = pick(await db.trash.toArray()).filter((entry) =>
        isUnderstoodKind(entry.kind),
      );
      if (entries.length === 0 && !collectGarbage) return NOTHING_PURGED;

      let boards = 0;
      let folders = 0;
      let projects = 0;
      for (const entry of entries) {
        // Only records that really are in the Trash are deleted, whatever the entry lists.
        const boardIds = await trashedIds(db.boards, entry.members.boardIds);
        const folderIds = await trashedIds(db.folders, entry.members.folderIds);
        const projectIds = (await trashedIds(db.projects, entry.members.projectIds)).filter(
          (id) => id !== UNFILED_PROJECT_ID,
        );
        if (boardIds.length > 0) {
          await db.revisions.where("boardId").anyOf(boardIds).delete();
          await db.drafts.bulkDelete(boardIds);
          await db.boards.bulkDelete(boardIds);
        }
        await db.folders.bulkDelete(folderIds);
        await db.projects.bulkDelete(projectIds);
        await db.trash.delete(entry.id);
        boards += boardIds.length;
        folders += folderIds.length;
        projects += projectIds.length;
      }

      // Mark and sweep (ARCHITECTURE §5.2). It reads what the deletions above left behind, in
      // the same transaction, so nothing can gain or lose a reference in between.
      const sweep = createBlobSweep(await db.blobs.toCollection().primaryKeys());
      await db.drafts.each((draft) => sweep.keepFileIds(draft.fileIds));
      await db.revisions.each((revision) => sweep.keepReferencesIn(revision));
      await db.trash.each((entry) => sweep.keepReferencesIn(entry));
      await db.library.each((item) => sweep.keepReferencesIn(item));
      const unreferenced = sweep.unreferenced();
      await db.blobs.bulkDelete(unreferenced);

      return { entries: entries.length, boards, folders, projects, blobs: unreferenced.length };
    });
  };

  return {
    async list() {
      const entries = await db.trash.toArray();
      return entries.sort((a, b) => b.trashedAt - a.trashedAt);
    },

    async count() {
      return db.trash.count();
    },

    async trashBoard(id) {
      return db.transaction("rw", db.projects, db.folders, db.boards, db.trash, async () => {
        const board = await db.boards.get(id);
        if (!board || !isLive(board)) throw new BoardNotFoundError(id);
        const time = now();
        await db.boards.put({ ...board, trashedAt: time });
        return addEntry(
          "board",
          id,
          boardDisplayName(board),
          { projectId: board.projectId, parentId: board.folderId },
          { projectIds: [], folderIds: [], boardIds: [id] },
          time,
        );
      });
    },

    async trashFolder(id) {
      return db.transaction("rw", db.projects, db.folders, db.boards, db.trash, async () => {
        const folder = await db.folders.get(id);
        if (!folder || !isLive(folder)) throw new ItemNotFoundError("folder", id);
        // What goes with the folder is what is in it now. Something deleted from it earlier
        // has its own entry and stays apart.
        const subtree = folderSubtree(
          await liveFoldersIn(folder.projectId),
          await liveBoardsIn(folder.projectId),
          id,
        );
        const time = now();
        await db.folders.where("id").anyOf(subtree.folderIds).modify({ trashedAt: time });
        await db.boards.where("id").anyOf(subtree.boardIds).modify({ trashedAt: time });
        return addEntry(
          "folder",
          id,
          folder.name,
          { projectId: folder.projectId, parentId: folder.parentId },
          { projectIds: [], folderIds: subtree.folderIds, boardIds: subtree.boardIds },
          time,
        );
      });
    },

    async trashProject(id) {
      if (id === UNFILED_PROJECT_ID) throw new BuiltInProjectError();
      return db.transaction("rw", db.projects, db.folders, db.boards, db.trash, async () => {
        const project = await db.projects.get(id);
        if (!project || !isLive(project)) throw new ItemNotFoundError("project", id);
        const folderIds = (await liveFoldersIn(id)).map((folder) => folder.id);
        const boardIds = (await liveBoardsIn(id)).map((board) => board.id);
        const time = now();
        await db.projects.put({ ...project, trashedAt: time });
        await db.folders.where("id").anyOf(folderIds).modify({ trashedAt: time });
        await db.boards.where("id").anyOf(boardIds).modify({ trashedAt: time });
        return addEntry(
          "project",
          id,
          project.name,
          { projectId: id, parentId: null },
          { projectIds: [id], folderIds, boardIds },
          time,
        );
      });
    },

    async restore(entryId) {
      return db.transaction("rw", db.projects, db.folders, db.boards, db.trash, async () => {
        const entry = await db.trash.get(entryId);
        if (!entry) throw new ItemNotFoundError("Trash entry", entryId);
        if (!isUnderstoodKind(entry.kind)) throw new UnsupportedTrashKindError(entry.kind);
        const { members } = entry;
        let result: Omit<RestoreResult, "entry">;

        if (entry.kind === "project") {
          const project = await db.projects.get(entry.targetId);
          if (!project) throw new ItemNotFoundError("project", entry.targetId);
          await db.projects.put({ ...project, trashedAt: null });
          await db.folders.where("id").anyOf(members.folderIds).modify({ trashedAt: null });
          await db.boards.where("id").anyOf(members.boardIds).modify({ trashedAt: null });
          result = { projectId: project.id, parentId: null, movedToUnfiled: false };
        } else {
          const projects = (await db.projects.toArray()).filter(isLive);
          const folders = (await db.folders.toArray()).filter(isLive);
          const target = restoreTarget(entry.origin, {
            projects: new Set(projects.map((project) => project.id)),
            folders: new Map(folders.map((folder) => [folder.id, folder.projectId])),
          });
          const { projectId, parentId } = target;
          if (entry.kind === "board") {
            const board = await db.boards.get(entry.targetId);
            if (!board) throw new BoardNotFoundError(entry.targetId);
            await db.boards.put({ ...board, projectId, folderId: parentId, trashedAt: null });
          } else {
            const folder = await db.folders.get(entry.targetId);
            if (!folder) throw new ItemNotFoundError("folder", entry.targetId);
            // The folder goes to its place; what is inside keeps its place in the folder and
            // follows it into the project it is in now.
            await db.folders
              .where("id")
              .anyOf(members.folderIds)
              .modify({ projectId, trashedAt: null });
            await db.folders.put({ ...folder, projectId, parentId, trashedAt: null });
            await db.boards
              .where("id")
              .anyOf(members.boardIds)
              .modify({ projectId, trashedAt: null });
          }
          result = target;
        }

        await db.trash.delete(entry.id);
        return { entry, ...result };
      });
    },

    empty() {
      return purge((entries) => entries, true);
    },

    purgeExpired() {
      const time = now();
      return purge((entries) => entries.filter((entry) => entry.expiresAt <= time), false);
    },
  };
}

type Trashable = BoardRecord | FolderRecord | ProjectRecord;

/** Which of these ids belong to records that are in the Trash. */
async function trashedIds<T extends Trashable>(
  table: { bulkGet(keys: string[]): Promise<(T | undefined)[]> },
  ids: readonly string[],
): Promise<string[]> {
  if (ids.length === 0) return [];
  const records = await table.bulkGet([...ids]);
  return records.flatMap((record) => (record && record.trashedAt !== null ? [record.id] : []));
}
