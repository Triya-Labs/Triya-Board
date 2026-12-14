/**
 * The storage layer (ARCHITECTURE §5): the only code that talks to IndexedDB. The rest of the
 * app calls `openStorage()` and uses the repositories it returns.
 *
 * This entry point is deliberately light. The database library lives in `storageRuntime`, which
 * is fetched on demand, in parallel with the canvas, so it is not part of the app shell (PERF-1).
 */
import type { Storage } from "./types";

export type { BoardLock, BoardRole } from "./boardLock";
export { openBoardLock } from "./boardLock";
export {
  BoardNotFoundError,
  BuiltInProjectError,
  InvalidMoveError,
  ItemNotFoundError,
  NameTakenError,
  StorageUpgradeError,
  UnsupportedTrashKindError,
} from "./errors";
export { onStoredChange } from "./changeSignal";
export { hasLaunchedBefore, rememberLaunch } from "./launchHint";
export { requestPersistentStorage } from "./persist";
export {
  DuplicateRevisionLabelError,
  InvalidRevisionError,
  NotLatestRevisionError,
  RestoreBlockedError,
  RevisionNotFoundError,
} from "./revisionErrors";
export type { GateAnswer, GatedWrite } from "./storageGate";
export { readStorage, storageGate } from "./storageGate";
export type * from "./types";

let opening: Promise<Storage> | undefined;

/**
 * Opens browser storage, once, and returns the repositories. Rejects with `StorageUpgradeError`
 * if stored data could not be brought to the current format; the old data is then untouched.
 */
export function openStorage(): Promise<Storage> {
  if (!opening) {
    const attempt = import("./storageRuntime")
      .then((runtime) => runtime.openStorageRuntime())
      .then((opened) => opened.storage);
    opening = attempt;
    // A failed open is retried by the next caller, not remembered for ever.
    attempt.catch(() => {
      if (opening === attempt) opening = undefined;
    });
  }
  return opening;
}
