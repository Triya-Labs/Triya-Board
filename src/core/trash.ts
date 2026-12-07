import { TRASH_RETENTION_MS } from "./limits";
import type { TrashOrigin, TrashRecord } from "./model";
import { UNFILED_PROJECT_ID } from "./model";

/**
 * The rules of the Trash (TRASH-1, TRASH-2, ARCHITECTURE §7.5), as pure functions: when an entry
 * expires, where a restored item goes, and which stored binaries nothing refers to any more.
 */

/** When an item deleted at `trashedAt` is removed for good. */
export function trashExpiry(trashedAt: number): number {
  return trashedAt + TRASH_RETENTION_MS;
}

/** True once an entry has been in the Trash for the full 30 days. */
export function isExpired(entry: Pick<TrashRecord, "expiresAt">, now: number): boolean {
  return entry.expiresAt <= now;
}

/** The entries that have run out of time and nothing else. */
export function expiredEntries<T extends Pick<TrashRecord, "expiresAt">>(
  entries: readonly T[],
  now: number,
): T[] {
  return entries.filter((entry) => isExpired(entry, now));
}

const DAY_MS = 24 * 60 * 60 * 1_000;

/** Whole days an entry still has, rounded up; 0 when it has expired. */
export function daysLeft(entry: Pick<TrashRecord, "expiresAt">, now: number): number {
  return Math.max(0, Math.ceil((entry.expiresAt - now) / DAY_MS));
}

/** The kinds of entry this version of the app can restore and can remove for good. */
const UNDERSTOOD_KINDS: ReadonlySet<string> = new Set([
  "project",
  "folder",
  "board",
  "draft",
  "revision",
  "libraryItem",
]);

/**
 * True for an entry this version knows how to handle. Any other entry (one written by a newer
 * version) is listed and otherwise left alone: it is neither restored nor destroyed.
 */
export function isUnderstoodKind(kind: string): boolean {
  return UNDERSTOOD_KINDS.has(kind);
}

/** What a kind is called on the Trash screen. An unknown kind is shown as it is stored. */
export function kindName(kind: string): string {
  switch (kind) {
    case "project":
      return "Project";
    case "folder":
      return "Folder";
    case "board":
      return "Board";
    case "draft":
      return "Replaced draft";
    case "revision":
      return "Withdrawn revision";
    case "libraryItem":
      return "Library item";
    default:
      return kind === "" ? "Item" : kind;
  }
}

/** What is still there to restore into. */
export interface LivePlaces {
  /** Ids of the projects that are not in the Trash. */
  readonly projects: ReadonlySet<string>;
  /** The folders that are not in the Trash, each with the project it is in now. */
  readonly folders: ReadonlyMap<string, string>;
}

export interface RestoreTarget {
  readonly projectId: string;
  /** The folder to put the item in, or null for the root of the project. */
  readonly parentId: string | null;
  /** True when the original place is gone and the item goes to Unfiled instead. */
  readonly movedToUnfiled: boolean;
}

/**
 * Where a restored board or folder goes: back where it was, or to Unfiled if its parent no
 * longer exists (TRASH-1). A parent that has moved in the meantime is followed to where it is
 * now.
 */
export function restoreTarget(origin: TrashOrigin, live: LivePlaces): RestoreTarget {
  if (origin.parentId !== null) {
    const projectId = live.folders.get(origin.parentId);
    if (projectId !== undefined) {
      return { projectId, parentId: origin.parentId, movedToUnfiled: false };
    }
  } else if (live.projects.has(origin.projectId)) {
    return { projectId: origin.projectId, parentId: null, movedToUnfiled: false };
  }
  return { projectId: UNFILED_PROJECT_ID, parentId: null, movedToUnfiled: true };
}

/**
 * Blob garbage collection, mark and sweep (ARCHITECTURE §5.2). Start with the key of every
 * stored binary, show the sweep everything that can keep one alive, and what is left over is
 * what nothing refers to: not a draft, not a revision, not an item in the Trash, not a library
 * item. Only that may be deleted, and only after the Trash was emptied or entries expired.
 */
export interface BlobSweep {
  /** Keeps the files of a draft. Drafts of boards in the Trash count like any other. */
  keepFileIds(fileIds: readonly string[]): void;
  /**
   * Keeps whatever a revision, Trash entry or library item refers to. The record is searched
   * whole: any text anywhere in it that is the key of a binary keeps that binary. That errs on
   * the side of keeping, and it stays correct when later phases add fields this code has never
   * heard of.
   */
  keepReferencesIn(record: unknown): void;
  /** The keys nothing has kept, in the order they were given. */
  unreferenced(): string[];
}

export function createBlobSweep(blobKeys: readonly string[]): BlobSweep {
  const candidates = new Set(blobKeys);
  return {
    keepFileIds(fileIds) {
      for (const id of fileIds) candidates.delete(id);
    },
    keepReferencesIn(record) {
      if (candidates.size > 0) forEachString(record, (text) => candidates.delete(text));
    },
    unreferenced: () => blobKeys.filter((key) => candidates.has(key)),
  };
}

/** Everything that can keep a stored binary alive. */
export interface BlobReferences {
  /** The file ids of every draft, including the drafts of boards in the Trash. */
  readonly draftFileIds: Iterable<readonly string[]>;
  /** Every revision, Trash entry and library item, as stored. */
  readonly records: Iterable<unknown>;
}

/** The keys of stored binaries that none of `references` refers to. */
export function unreferencedBlobs(
  blobKeys: readonly string[],
  references: BlobReferences,
): string[] {
  const sweep = createBlobSweep(blobKeys);
  for (const fileIds of references.draftFileIds) sweep.keepFileIds(fileIds);
  for (const record of references.records) sweep.keepReferencesIn(record);
  return sweep.unreferenced();
}

/** Calls `visit` for every string anywhere inside a value, object keys included. */
function forEachString(root: unknown, visit: (text: string) => void): void {
  const pending: unknown[] = [root];
  const seen = new Set<object>();
  while (pending.length > 0) {
    const value = pending.pop();
    if (typeof value === "string") {
      visit(value);
    } else if (typeof value === "object" && value !== null && !seen.has(value)) {
      seen.add(value);
      // Raw bytes hold no keys.
      if (value instanceof ArrayBuffer || ArrayBuffer.isView(value)) continue;
      if (Array.isArray(value) || value instanceof Set) {
        for (const entry of value) pending.push(entry);
      } else if (value instanceof Map) {
        for (const [key, entry] of value) pending.push(key, entry);
      } else {
        for (const [key, entry] of Object.entries(value)) {
          visit(key);
          pending.push(entry);
        }
      }
    }
  }
}
