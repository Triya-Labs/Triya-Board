import "fake-indexeddb/auto";
import Dexie from "dexie";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TRASH_RETENTION_MS } from "@/core/limits";
import { onStoredChange } from "./changeSignal";
import { GENERATION_1, generationDatabaseName } from "./generations";
import type { TestStorage } from "./testSupport";
import { fileWithId, image, openTestStorage, rectangle, snapshot } from "./testSupport";
import type { NewThumbnail } from "./types";

/**
 * Board thumbnails in storage (UI-19, Phase 18, D-075): an additive table, a cache that is no
 * one's work, gone with its board when the Trash lets the board go.
 */

const opened: TestStorage[] = [];
const others: Dexie[] = [];
async function open(namePrefix?: string): Promise<TestStorage> {
  const result = await openTestStorage(namePrefix);
  opened.push(result);
  return result;
}
afterEach(() => {
  for (const { storage } of opened.splice(0)) storage.close();
  for (const db of others.splice(0)) db.close();
});

function picture(boardId: string, draftHash: string, size = 64): NewThumbnail {
  return {
    boardId,
    bytes: new Uint8Array(size).fill(7).buffer,
    mimeType: "image/webp",
    draftHash,
    width: 480,
    height: 270,
  };
}

/** The version-1 schema exactly as the build before Phase 18 declared it. */
function openAsVersion1(namePrefix: string): Dexie {
  const db = new Dexie(generationDatabaseName(namePrefix, 1));
  db.version(1).stores({ ...GENERATION_1.versions[0] });
  others.push(db);
  return db;
}

/** A board with some work on it: a project, a folder, a draft with a picture, a library item. */
async function someWork({ storage }: TestStorage) {
  const project = await storage.projects.create({ name: "Harbour", numberPrefix: "HW-" });
  const folder = await storage.folders.create({ projectId: project.id, name: "Quay" });
  const board = await storage.boards.create({
    projectId: project.id,
    folderId: folder.id,
    title: "Quay wall",
    number: "HW-001",
  });
  const saved = await storage.drafts.save({
    boardId: board.id,
    elements: [rectangle("r1"), image("i1", "file-1")],
    appState: {},
    files: [fileWithId("file-1", [1, 2, 3])],
  });
  await storage.library.add([{ id: "lib-1", name: "Bollard", elements: [rectangle("l1")] }]);
  return { project, folder, board, draftHash: saved.draftHash };
}

describe("the thumbnails table (STO-7 style)", () => {
  it("is added by a version step inside generation 1", async () => {
    const { db } = await open();
    expect(db.verno).toBe(2);
    expect(db.tables.map((table) => table.name)).toContain("thumbnails");
    expect(db.name.endsWith("triya-g1")).toBe(true);
  });

  it("opens data written by the build before it, and leaves every record exactly as it was", async () => {
    // Real records, as the storage layer writes them, captured table by table...
    const source = await open();
    await someWork(source);
    const captured = await snapshot(source.db);
    delete captured.thumbnails;

    // ...put into a database with the version-1 schema only, as the previous build left it.
    const prefix = `captured-${Date.now()}-`;
    const old = openAsVersion1(prefix);
    await old.open();
    await old.transaction("rw", old.tables, async () => {
      for (const [name, rows] of Object.entries(captured)) {
        await old.table(name).bulkAdd(rows as object[]);
      }
    });
    old.close();

    const upgraded = await open(prefix);
    expect(upgraded.db.verno).toBe(2);
    const after = await snapshot(upgraded.db);
    expect(after.thumbnails).toEqual([]);
    delete after.thumbnails;
    expect(after).toEqual(captured);
  });

  it("does not stop a build that does not know it from opening, reading and writing the data", async () => {
    const current = await open();
    const { board, draftHash } = await someWork(current);
    await current.storage.thumbnails.put(picture(board.id, draftHash));
    current.storage.close();

    const old = openAsVersion1(current.namePrefix);
    await old.open();
    expect((await old.table("boards").get(board.id))?.title).toBe("Quay wall");
    await old.table("boards").update(board.id, { title: "Quay wall, east" });
    old.close();

    const again = await open(current.namePrefix);
    expect((await again.storage.boards.get(board.id))?.title).toBe("Quay wall, east");
    expect((await again.storage.thumbnails.get(board.id))?.draftHash).toBe(draftHash);
  });
});

describe("thumbnails repository", () => {
  it("stores a picture with the draft hash it shows, and replaces it", async () => {
    const test = await open();
    const { board, draftHash } = await someWork(test);
    expect(await test.storage.thumbnails.put(picture(board.id, "older"))).toBe(true);
    expect(await test.storage.thumbnails.put(picture(board.id, draftHash, 99))).toBe(true);
    const stored = await test.storage.thumbnails.get(board.id);
    expect(stored).toMatchObject({ boardId: board.id, draftHash, mimeType: "image/webp" });
    expect(stored?.bytes.byteLength).toBe(99);
    expect(stored?.madeAt).toBeGreaterThan(0);
    expect(await test.storage.thumbnails.versions()).toEqual(new Map([[board.id, draftHash]]));
  });

  it("gives no picture to a board that is gone", async () => {
    const test = await open();
    expect(await test.storage.thumbnails.put(picture("no-such-board", "h"))).toBe(false);
    expect(await test.storage.thumbnails.versions()).toEqual(new Map());
  });

  it("drops a picture when asked", async () => {
    const test = await open();
    const { board, draftHash } = await someWork(test);
    await test.storage.thumbnails.put(picture(board.id, draftHash));
    await test.storage.thumbnails.forget(board.id);
    expect(await test.storage.thumbnails.get(board.id)).toBeUndefined();
  });
});

describe("a thumbnail is nobody's work", () => {
  it("changes nothing in the backup status and tells the mirror nothing", async () => {
    const test = await open();
    const { board, draftHash } = await someWork(test);
    await test.storage.backup.recordFullBackup(test.clock.time++);
    const before = await test.storage.backup.report();
    const heard = vi.fn();
    const stop = onStoredChange(heard);
    try {
      await test.storage.thumbnails.put(picture(board.id, draftHash));
      await test.storage.thumbnails.forget(board.id);
    } finally {
      stop();
    }
    expect(heard).not.toHaveBeenCalled();
    expect(before.status.kind).toBe("backed-up");
    expect(await test.storage.backup.report()).toEqual(before);
  });
});

describe("thumbnails and the Trash", () => {
  it("keeps a trashed board's picture, so a restored board has it, and removes it when the Trash is emptied", async () => {
    const test = await open();
    const { board, draftHash } = await someWork(test);
    await test.storage.thumbnails.put(picture(board.id, draftHash));

    const entry = await test.storage.trash.trashBoard(board.id);
    expect(await test.storage.thumbnails.get(board.id)).toBeDefined();
    await test.storage.trash.restore(entry.id);
    expect(await test.storage.thumbnails.get(board.id)).toBeDefined();

    await test.storage.trash.trashBoard(board.id);
    await test.storage.trash.empty();
    expect(await test.storage.thumbnails.get(board.id)).toBeUndefined();
  });

  it("removes it when the board's Trash entry expires", async () => {
    const test = await open();
    const { board, draftHash } = await someWork(test);
    const other = await test.storage.boards.create({ title: "Other" });
    await test.storage.thumbnails.put(picture(board.id, draftHash));
    await test.storage.thumbnails.put(picture(other.id, "h"));
    await test.storage.trash.trashBoard(board.id);
    test.clock.time += TRASH_RETENTION_MS + 1;
    await test.storage.trash.purgeExpired();
    expect(await test.storage.thumbnails.get(board.id)).toBeUndefined();
    expect(await test.storage.thumbnails.get(other.id)).toBeDefined();
  });

  it("removes a picture left behind by a build that emptied the Trash without knowing pictures", async () => {
    const test = await open();
    const { board, draftHash } = await someWork(test);
    await test.storage.thumbnails.put(picture(board.id, draftHash));
    // The board went for good without its picture, as an older build would do it.
    await test.db.boards.delete(board.id);
    await test.storage.trash.empty();
    expect(await test.storage.thumbnails.get(board.id)).toBeUndefined();
  });
});
