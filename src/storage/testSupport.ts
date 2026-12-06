import type { RevisionRecord, StoredElement, StoredFile } from "@/core/model";
import type { OpenedStorage } from "./storageRuntime";
import { openStorageRuntime } from "./storageRuntime";

/**
 * Helpers for the unit tests of the storage layer. Each test gets its own databases in
 * fake-indexeddb, a clock it controls and ids it can read.
 */

let counter = 0;

export interface TestStorage extends OpenedStorage {
  readonly namePrefix: string;
  /** The clock the storage layer reads. Every reading moves it on by one millisecond. */
  readonly clock: { time: number };
}

/** Opens a fresh, empty set of databases, or the databases of an earlier `open` again. */
export async function openTestStorage(
  namePrefix = `unit-${counter++}-`,
  start = 1_000,
): Promise<TestStorage> {
  const clock = { time: start };
  let id = 0;
  const opened = await openStorageRuntime({
    namePrefix,
    now: () => clock.time++,
    newId: () => `id-${id++}`,
  });
  return { ...opened, namePrefix, clock };
}

export const rectangle = (id: string): StoredElement => ({
  id,
  type: "rectangle",
  x: 0,
  y: 0,
  width: 10,
  height: 10,
});
export const image = (id: string, fileId: string): StoredElement => ({ id, type: "image", fileId });
export const label = (id: string, text: string): StoredElement => ({ id, type: "text", text });

/** A file as the canvas hands it over, under an id of the test's choosing. */
export function fileWithId(id: string, bytes: number[]): StoredFile {
  return {
    id,
    blob: new Blob([new Uint8Array(bytes)], { type: "image/png" }),
    mimeType: "image/png",
  };
}

/** Everything in the database, table by table, to prove that a failed write changed nothing. */
export async function snapshot(db: OpenedStorage["db"]): Promise<Record<string, unknown[]>> {
  const tables: Record<string, unknown[]> = {};
  for (const table of db.tables) {
    tables[table.name] = await table.toArray();
  }
  return tables;
}

/** Makes the next write to a table fail, the way a full disk or a crash would. */
export function failWritesTo(
  table:
    | OpenedStorage["db"]["boards"]
    | OpenedStorage["db"]["folders"]
    | OpenedStorage["db"]["trash"]
    | OpenedStorage["db"]["blobs"]
    | OpenedStorage["db"]["drafts"]
    | OpenedStorage["db"]["revisions"],
  kind: "creating" | "updating" | "deleting",
): () => void {
  const fail = () => {
    throw new Error("forced failure");
  };
  // Dexie types each hook separately; the tests only need "throw on any write of this kind".
  const hooks = table.hook as unknown as {
    (name: string, subscriber: () => void): void;
    (name: string): { unsubscribe(subscriber: () => void): void };
  };
  hooks(kind, fail);
  return () => hooks(kind).unsubscribe(fail);
}

/** A revision row with nothing in it but what the test gives it. */
export function revisionRow(
  fields: Partial<RevisionRecord> & Pick<RevisionRecord, "id" | "boardId">,
): RevisionRecord {
  return {
    seq: 1,
    label: "A",
    date: "2026-12-05",
    description: "",
    sceneBlob: `scene-of-${fields.id}`,
    pdfBlob: `pdf-of-${fields.id}`,
    fileIds: [],
    pdfEngine: "raster-1",
    pdfFileName: "Rev A.pdf",
    contentHash: `content-of-${fields.id}`,
    issuedAt: 0,
    trashedAt: null,
    ...fields,
  };
}
