import { announceStoredChange } from "./changeSignal";
import type { Storage } from "./types";

/**
 * Every write that changes what an export holds is followed by a note for the backup status
 * (STO-3). Kept in one place, so that no write can forget it.
 *
 * Not noted: opening a board, settings, binaries on their own, emptying the Trash and expired
 * items going for good (none of them is in an export), and the blank board of the very first
 * launch, which is nobody's work yet.
 *
 * Every one of these writes, and emptying the Trash too, is also announced to the folder mirror
 * (`changeSignal`), which keeps a copy of the Trash and must hear when it is emptied.
 */
export function trackChanges(storage: Storage, note: () => Promise<void>): Storage {
  const noting =
    <A extends unknown[], R>(write: (...args: A) => Promise<R>) =>
    async (...args: A): Promise<R> => {
      const result = await write(...args);
      announceStoredChange();
      // The write is done whatever happens to the note; a lost note is found again from the
      // records themselves.
      await note().catch((error: unknown) => {
        console.error("A change could not be noted for the backup status", error);
      });
      return result;
    };

  const announcing =
    <A extends unknown[], R>(write: (...args: A) => Promise<R>) =>
    async (...args: A): Promise<R> => {
      const result = await write(...args);
      announceStoredChange();
      return result;
    };

  const { projects, folders, boards, drafts, revisions, trash, imports } = storage;
  return {
    ...storage,
    projects: {
      ...projects,
      create: noting(projects.create),
      update: noting(projects.update),
    },
    folders: {
      ...folders,
      create: noting(folders.create),
      rename: noting(folders.rename),
      move: noting(folders.move),
    },
    boards: {
      ...boards,
      create: noting(boards.create),
      rename: noting(boards.rename),
      update: noting(boards.update),
      move: noting(boards.move),
      importScene: noting(boards.importScene),
    },
    drafts: { ...drafts, save: noting(drafts.save) },
    revisions: {
      ...revisions,
      issue: noting(revisions.issue),
      updateDescription: noting(revisions.updateDescription),
      withdraw: noting(revisions.withdraw),
      restoreIntoBoard: noting(revisions.restoreIntoBoard),
      openAsNewBoard: noting(revisions.openAsNewBoard),
    },
    trash: {
      ...trash,
      empty: announcing(trash.empty),
      purgeExpired: announcing(trash.purgeExpired),
      trashBoard: noting(trash.trashBoard),
      trashFolder: noting(trash.trashFolder),
      trashProject: noting(trash.trashProject),
      restore: noting(trash.restore),
    },
    imports: { importExport: noting(imports.importExport) },
  };
}
