import type {
  BoardRecord,
  FolderRecord,
  ProjectRecord,
  TrashedDraft,
  TrashKind,
  TrashMembers,
  TrashOrigin,
  TrashRecord,
} from "@/core/model";
import { UNFILED_PROJECT_ID } from "@/core/model";
import { inIssueOrder, withdrawnRestoreProblem } from "@/core/revisions";
import { createBlobSweep, isUnderstoodKind, restoreTarget, trashExpiry } from "@/core/trash";
import { boardDisplayName, folderSubtree, locationPath } from "@/core/tree";
import {
  BoardNotFoundError,
  BuiltInProjectError,
  ItemNotFoundError,
  UnsupportedTrashKindError,
} from "./errors";
import type { TriyaDatabase } from "./generations";
import { RestoreBlockedError } from "./revisionErrors";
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

/**
 * Writes the Trash row of one deletion. Must run inside a transaction over projects, folders
 * and trash, the same one that takes the item away.
 */
export type TrashEntryWriter = (
  kind: TrashKind,
  targetId: string,
  label: string,
  place: Pick<TrashOrigin, "projectId" | "parentId">,
  members: TrashMembers,
  time: number,
  extra?: Pick<TrashRecord, "draft">,
) => Promise<TrashRecord>;

export function createTrashEntryWriter({
  db,
  newId,
}: Pick<TrashContext, "db" | "newId">): TrashEntryWriter {
  return async (kind, targetId, label, place, members, time, extra) => {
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
      ...extra,
    };
    await db.trash.add(entry);
    return entry;
  };
}

const isLive = (record: { readonly trashedAt: number | null }) => record.trashedAt === null;

/** Where a library item was, as the Trash screen says it (LIB-2). */
export const LIBRARY_PLACE = "Library";

const NOTHING_PURGED: PurgeResult = { entries: 0, boards: 0, folders: 0, projects: 0, blobs: 0 };

export function createTrashRepository({ db, now, newId }: TrashContext): TrashRepository {
  const liveFoldersIn = async (projectId: string): Promise<FolderRecord[]> =>
    (await db.folders.where("projectId").equals(projectId).toArray()).filter(isLive);
  const liveBoardsIn = async (projectId: string): Promise<BoardRecord[]> =>
    (await db.boards.where("projectId").equals(projectId).toArray()).filter(isLive);

  const addEntry = createTrashEntryWriter({ db, newId });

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
      db.thumbnails,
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
          // A board takes its history with it, and whatever of it was in the Trash already: a
          // withdrawn revision or a replaced draft has no board to go back to after this.
          const gone = new Set(boardIds);
          const revisionIds = new Set(
            await db.revisions.where("boardId").anyOf(boardIds).primaryKeys(),
          );
          const orphaned = (await db.trash.toArray()).filter(
            (other) =>
              (other.kind === "draft" && gone.has(other.targetId)) ||
              (other.kind === "revision" && revisionIds.has(other.targetId)),
          );
          await db.trash.bulkDelete(orphaned.map((other) => other.id));
          await db.revisions.bulkDelete([...revisionIds]);
          await db.drafts.bulkDelete(boardIds);
          await db.thumbnails.bulkDelete(boardIds);
          await db.boards.bulkDelete(boardIds);
        }
        // A deleted library item goes for good with its entry, if it really is in the Trash.
        const libraryItems = await db.library.bulkGet([...(entry.members.libraryItemIds ?? [])]);
        await db.library.bulkDelete(
          libraryItems.flatMap((item) => (item && item.trashedAt !== null ? [item.id] : [])),
        );
        // A withdrawn revision goes for good with its entry. Only one that really is in the
        // Trash: a stale entry never takes a live revision with it. (A replaced draft is kept
        // in its entry and goes with it.)
        const withdrawn = await db.revisions.bulkGet([...(entry.members.revisionIds ?? [])]);
        await db.revisions.bulkDelete(
          withdrawn.flatMap((revision) =>
            revision && revision.trashedAt !== null ? [revision.id] : [],
          ),
        );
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
      // A picture whose board is gone, as when an older version of the app emptied the Trash.
      const boardIds = new Set(await db.boards.toCollection().primaryKeys());
      const pictures = await db.thumbnails.toCollection().primaryKeys();
      await db.thumbnails.bulkDelete(pictures.filter((boardId) => !boardIds.has(boardId)));

      return { entries: entries.length, boards, folders, projects, blobs: unreferenced.length };
    });
  };

  /**
   * The board a withdrawn revision or a replaced draft goes back to. It must be there and not
   * in the Trash itself.
   */
  const boardToRestoreInto = async (boardId: string, what: string): Promise<BoardRecord> => {
    const board = await db.boards.get(boardId);
    if (!board) {
      throw new RestoreBlockedError(`The board this ${what} belongs to no longer exists.`);
    }
    if (!isLive(board)) {
      throw new RestoreBlockedError(
        `The board this ${what} belongs to, “${boardDisplayName(board)}”, is in the Trash. Restore the board first.`,
      );
    }
    return board;
  };

  /**
   * Puts a withdrawn revision back as its board's latest (REV-6). Must run inside the restore
   * transaction.
   */
  const restoreRevision = async (entry: TrashRecord): Promise<Omit<RestoreResult, "entry">> => {
    const revision = await db.revisions.get(entry.targetId);
    if (!revision) throw new ItemNotFoundError("revision", entry.targetId);
    const board = await boardToRestoreInto(revision.boardId, "revision");
    const others = await db.revisions.where("boardId").equals(board.id).toArray();
    const live = inIssueOrder(others.filter((other) => isLive(other) && other.id !== revision.id));
    const problem = withdrawnRestoreProblem(revision, live);
    if (problem) throw new RestoreBlockedError(problem);
    const time = now();
    await db.revisions.put({ ...revision, trashedAt: null });
    // It is the latest again, so "changes since" counts from it (REV-9).
    await db.boards.put({ ...board, issuedHash: revision.contentHash, updatedAt: time });
    return { projectId: board.projectId, parentId: board.folderId, movedToUnfiled: false };
  };

  /**
   * Makes a replaced draft its board's draft again. The draft it replaces takes its place in
   * the Trash: nothing is destroyed outside the Trash (TRASH-1). Must run inside the restore
   * transaction.
   */
  const restoreDraft = async (entry: TrashRecord): Promise<Omit<RestoreResult, "entry">> => {
    const board = await boardToRestoreInto(entry.targetId, "draft");
    const returning = entry.draft;
    if (!returning) throw new ItemNotFoundError("draft", entry.targetId);
    const time = now();
    const current = await db.drafts.get(board.id);
    const replaced: TrashedDraft = {
      boardId: board.id,
      elements: current?.elements ?? [],
      appState: current?.appState ?? {},
      fileIds: current?.fileIds ?? [],
      savedAt: current?.savedAt ?? time,
      draftHash: board.draftHash,
      searchText: board.searchText,
    };
    await addEntry(
      "draft",
      board.id,
      `Draft of ${boardDisplayName(board)}`,
      { projectId: board.projectId, parentId: board.folderId },
      { projectIds: [], folderIds: [], boardIds: [] },
      time,
      { draft: replaced },
    );
    const { draftHash, searchText, ...draft } = returning;
    await db.drafts.put({ ...draft, boardId: board.id, savedAt: time });
    await db.boards.put({ ...board, draftHash, searchText, updatedAt: time });
    return { projectId: board.projectId, parentId: board.folderId, movedToUnfiled: false };
  };

  const repository: TrashRepository = {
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

    async trashLibraryItem(id) {
      return db.transaction("rw", db.library, db.trash, async () => {
        const item = await db.library.get(id);
        if (!item || !isLive(item)) throw new ItemNotFoundError("library item", id);
        const time = now();
        await db.library.put({ ...item, trashedAt: time });
        const entry: TrashRecord = {
          id: newId(),
          kind: "libraryItem",
          targetId: id,
          label: item.name,
          // The library belongs to no project; the Trash screen shows where it was in words.
          origin: { projectId: "", parentId: null, path: LIBRARY_PLACE },
          members: { projectIds: [], folderIds: [], boardIds: [], libraryItemIds: [id] },
          trashedAt: time,
          expiresAt: trashExpiry(time),
        };
        await db.trash.add(entry);
        return entry;
      });
    },

    async restore(entryId) {
      const tables = [
        db.projects,
        db.folders,
        db.boards,
        db.drafts,
        db.revisions,
        db.library,
        db.trash,
      ];
      return db.transaction("rw", tables, async () => {
        const entry = await db.trash.get(entryId);
        if (!entry) throw new ItemNotFoundError("Trash entry", entryId);
        if (!isUnderstoodKind(entry.kind)) throw new UnsupportedTrashKindError(entry.kind);
        const { members } = entry;
        let result: Omit<RestoreResult, "entry">;

        if (entry.kind === "libraryItem") {
          const item = await db.library.get(entry.targetId);
          if (!item) throw new ItemNotFoundError("library item", entry.targetId);
          await db.library.put({ ...item, trashedAt: null });
          result = { projectId: "", parentId: null, movedToUnfiled: false };
        } else if (entry.kind === "revision") {
          result = await restoreRevision(entry);
        } else if (entry.kind === "draft") {
          result = await restoreDraft(entry);
        } else if (entry.kind === "project") {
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

    async trashMany(items) {
      // Each deletion runs inside this one transaction: a failure in any of them undoes all.
      return db.transaction("rw", db.projects, db.folders, db.boards, db.trash, async () => {
        const entries: TrashRecord[] = [];
        for (const item of items) {
          if (item.kind === "board") entries.push(await repository.trashBoard(item.id));
          else if (item.kind === "folder") entries.push(await repository.trashFolder(item.id));
          else entries.push(await repository.trashProject(item.id));
        }
        return entries;
      });
    },

    async restoreMany(entryIds) {
      const tables = [
        db.projects,
        db.folders,
        db.boards,
        db.drafts,
        db.revisions,
        db.library,
        db.trash,
      ];
      return db.transaction("rw", tables, async () => {
        const results: RestoreResult[] = [];
        for (const id of entryIds) results.push(await repository.restore(id));
        return results;
      });
    },
  };
  return repository;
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
