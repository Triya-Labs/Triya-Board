import { announceStoredChange } from "./changeSignal";
import type { Storage } from "./types";

/**
 * Every write that changes what an export holds is followed by a note for the backup status
 * (STO-3). Kept in one place, so that no write can forget it.
 *
 * Not noted: opening a board, settings, binaries on their own, emptying the Trash and expired
 * items going for good (none of them is in an export), and the blank board of the very first
 * launch, which is nobody's work yet. Board thumbnails are a cache and are neither noted nor
 * announced.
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

  const { projects, folders, boards, drafts, revisions, trash, imports, library, organise } =
    storage;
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
      duplicate: noting(boards.duplicate),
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
      trashLibraryItem: noting(trash.trashLibraryItem),
      restore: noting(trash.restore),
      trashMany: noting(trash.trashMany),
      restoreMany: noting(trash.restoreMany),
    },
    organise: { move: noting(organise.move), putBack: noting(organise.putBack) },
    imports: { importExport: noting(imports.importExport) },
    // The personal library is in every full export and in the mirror (STO-4).
    library: {
      ...library,
      // An import that brought nothing new changed nothing.
      add: async (...args) => {
        const result = await library.add(...args);
        if (result.added.length > 0) await noting(async () => undefined)();
        return result;
      },
      rename: noting(library.rename),
    },
  };
}
