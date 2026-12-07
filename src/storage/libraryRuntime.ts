import type { LibraryFileImage } from "@/core/library";
import { isStarterItemId, itemsToAdd, libraryItemFileIds, normaliseItemName } from "@/core/library";
import type { BlobRecord, LibraryItemRecord } from "@/core/model";
import { bytesRecord } from "./blobRecords";
import { ItemNotFoundError } from "./errors";
import type { TriyaDatabase } from "./generations";
import type { LibraryAddResult, LibraryRepository, NewLibraryItem } from "./types";

/**
 * The personal library (LIB-2, ARCHITECTURE §10.5): one per device, shared by every board, in the
 * `library` table. An item is deleted through the Trash (`trash.trashLibraryItem`), never here.
 */

export interface LibraryContext {
  readonly db: TriyaDatabase;
  readonly now: () => number;
  readonly newId: () => string;
}

const arrayBuffer = (bytes: Uint8Array<ArrayBuffer>): ArrayBuffer =>
  bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength
    ? bytes.buffer
    : bytes.slice().buffer;

/** Puts what is newest first, so a new item is at the top of "My library". */
const newestFirst = (a: LibraryItemRecord, b: LibraryItemRecord) =>
  b.createdAt - a.createdAt || (a.id < b.id ? -1 : 1);

/**
 * Adds items, with the pictures they show, to the library. Must run inside a transaction over
 * `library` and `blobs`. Items are merged by id: an id that is there, in the Trash too, is
 * skipped. Starter items are never stored.
 */
export async function addLibraryItems(
  db: TriyaDatabase,
  records: readonly LibraryItemRecord[],
  binaries: ReadonlyMap<string, BlobRecord>,
): Promise<LibraryAddResult> {
  const candidates = records.filter((record) => !isStarterItemId(record.id));
  const present = await db.library.bulkGet(candidates.map((record) => record.id));
  const existing = candidates.flatMap((record, index) => (present[index] ? [record.id] : []));
  const { add } = itemsToAdd(existing, candidates);
  const used = new Set(add.flatMap((record) => record.fileIds));
  const keys = [...binaries.keys()].filter((key) => used.has(key));
  const stored = await db.blobs.bulkGet(keys);
  const missing = keys.flatMap((key, index) => {
    const record = binaries.get(key);
    return stored[index] || !record ? [] : [record];
  });
  // The pictures and the first records that refer to them go in together (D-024).
  if (missing.length > 0) await db.blobs.bulkAdd(missing);
  if (add.length > 0) await db.library.bulkAdd(add);
  return { added: add, skipped: records.length - add.length };
}

/** Library items as they are stored, made from what is to be added. */
export function libraryRecords(
  items: readonly NewLibraryItem[],
  time: number,
  newId: () => string,
): LibraryItemRecord[] {
  return items.map((item, index) => {
    const elements = item.elements.filter((element) => element.isDeleted !== true);
    return {
      id: item.id ?? newId(),
      name: normaliseItemName(item.name),
      elements,
      fileIds: libraryItemFileIds(elements),
      // Items added together keep their order, the first newest.
      createdAt: item.createdAt ?? time - index,
      updatedAt: time,
      trashedAt: null,
    };
  });
}

/** Pictures as blob records, keyed by their id. */
export function imageRecords(
  files: readonly LibraryFileImage[],
  time: number,
): Map<string, BlobRecord> {
  return new Map(
    files.map((file) => [
      file.id,
      bytesRecord(file.id, arrayBuffer(file.bytes), file.mimeType, time),
    ]),
  );
}

export function createLibraryRepository({ db, now, newId }: LibraryContext): LibraryRepository {
  return {
    async list() {
      const items = await db.library.toArray();
      return items.filter((item) => item.trashedAt === null).sort(newestFirst);
    },

    async add(items, files = []) {
      const time = now();
      const records = libraryRecords(items, time, newId);
      const binaries = imageRecords(files, time);
      return db.transaction("rw", db.library, db.blobs, async () =>
        addLibraryItems(db, records, binaries),
      );
    },

    async rename(id, name) {
      return db.transaction("rw", db.library, async () => {
        const item = await db.library.get(id);
        if (!item || item.trashedAt !== null) throw new ItemNotFoundError("library item", id);
        const renamed = { ...item, name: normaliseItemName(name), updatedAt: now() };
        await db.library.put(renamed);
        return renamed;
      });
    },
  };
}
