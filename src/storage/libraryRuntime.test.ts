import "fake-indexeddb/auto";
import { afterEach, describe, expect, it } from "vitest";
import { onStoredChange } from "./changeSignal";
import type { TestStorage } from "./testSupport";
import { image, openTestStorage, rectangle } from "./testSupport";

const opened: TestStorage[] = [];
async function open(): Promise<TestStorage> {
  const test = await openTestStorage();
  opened.push(test);
  return test;
}
afterEach(() => {
  for (const test of opened.splice(0)) test.storage.close();
});

const DAY = 24 * 60 * 60 * 1_000;
const png = (bytes: number[]) => ({
  id: `file-${bytes.join("")}`,
  mimeType: "image/png",
  bytes: new Uint8Array(bytes),
});

describe("the personal library (LIB-2)", () => {
  it("adds items newest first, names them, and lists them on any board", async () => {
    const { storage } = await open();
    await storage.library.add([{ name: "Pump", elements: [rectangle("a")] }]);
    await storage.library.add([{ name: "  ", elements: [rectangle("b")] }]);
    const items = await storage.library.list();
    expect(items.map((item) => item.name)).toEqual(["Untitled item", "Pump"]);
    expect(items[1]?.elements).toEqual([rectangle("a")]);
  });

  it("merges by item id: an item it has, in the Trash too, is skipped", async () => {
    const { storage } = await open();
    const first = await storage.library.add([
      { id: "x", name: "X", elements: [rectangle("a")] },
      { id: "y", name: "Y", elements: [rectangle("b")] },
    ]);
    expect(first.added).toHaveLength(2);
    await storage.trash.trashLibraryItem("y");
    const again = await storage.library.add([
      { id: "x", name: "X again", elements: [rectangle("a")] },
      { id: "y", name: "Y again", elements: [rectangle("b")] },
      { id: "z", name: "Z", elements: [rectangle("c")] },
    ]);
    expect(again.added.map((item) => item.id)).toEqual(["z"]);
    expect(again.skipped).toBe(2);
  });

  it("never stores a starter item", async () => {
    const { storage } = await open();
    const result = await storage.library.add([
      { id: "triya-starter-north-arrow", name: "North arrow", elements: [rectangle("a")] },
    ]);
    expect(result.added).toEqual([]);
    expect(await storage.library.list()).toEqual([]);
  });

  it("stores the pictures an item shows with it, once", async () => {
    const { storage, db } = await open();
    const picture = png([1, 2, 3]);
    await storage.library.add(
      [{ name: "Logo", elements: [image("i", picture.id)] }],
      [picture, png([9])],
    );
    const [item] = await storage.library.list();
    expect(item?.fileIds).toEqual([picture.id]);
    // Only what an item shows is stored.
    expect(await db.blobs.toCollection().primaryKeys()).toEqual([picture.id]);
  });

  it("renames an item; a blank name becomes Untitled item", async () => {
    const { storage } = await open();
    const { added } = await storage.library.add([{ name: "Pump", elements: [rectangle("a")] }]);
    const id = added[0]?.id ?? "";
    expect((await storage.library.rename(id, " Valve  V-2 ")).name).toBe("Valve V-2");
    expect((await storage.library.rename(id, "")).name).toBe("Untitled item");
  });
});

describe("library items and the Trash (LIB-2, D-011)", () => {
  it("a deleted item is in the Trash and comes back when restored", async () => {
    const { storage } = await open();
    const { added } = await storage.library.add([{ name: "Pump", elements: [rectangle("a")] }]);
    const id = added[0]?.id ?? "";
    const entry = await storage.trash.trashLibraryItem(id);
    expect(entry).toMatchObject({ kind: "libraryItem", label: "Pump", targetId: id });
    expect(entry.origin.path).toBe("Library");
    expect(await storage.library.list()).toEqual([]);

    await storage.trash.restore(entry.id);
    expect((await storage.library.list()).map((item) => item.name)).toEqual(["Pump"]);
    expect(await storage.trash.count()).toBe(0);
  });

  it("emptying the Trash removes the item and the pictures only it showed", async () => {
    const { storage, db } = await open();
    const picture = png([4, 5]);
    const { added } = await storage.library.add(
      [{ name: "Logo", elements: [image("i", picture.id)] }],
      [picture],
    );
    await storage.trash.trashLibraryItem(added[0]?.id ?? "");
    // In the Trash it still keeps its picture.
    await storage.trash.purgeExpired();
    expect(await db.blobs.count()).toBe(1);

    const result = await storage.trash.empty();
    expect(result.entries).toBe(1);
    expect(await db.library.count()).toBe(0);
    expect(await db.blobs.count()).toBe(0);
  });

  it("an item goes for good when its 30 days are over", async () => {
    const { storage, db, clock } = await open();
    const { added } = await storage.library.add([{ name: "Pump", elements: [rectangle("a")] }]);
    await storage.trash.trashLibraryItem(added[0]?.id ?? "");
    clock.time += 31 * DAY;
    expect((await storage.trash.purgeExpired()).entries).toBe(1);
    expect(await db.library.count()).toBe(0);
  });
});

describe("the library and the backup status (STO-4)", () => {
  it("adding, renaming and deleting an item are changes; adding nothing new is not", async () => {
    const { storage } = await open();
    let heard = 0;
    const stop = onStoredChange(() => {
      heard += 1;
    });
    try {
      await storage.backup.recordFullBackup(Date.now());
      const { added } = await storage.library.add([
        { id: "x", name: "Pump", elements: [rectangle("a")] },
      ]);
      expect((await storage.backup.report()).status.kind).toBe("changes");
      expect(heard).toBe(1);

      await storage.backup.recordFullBackup(Number.MAX_SAFE_INTEGER);
      await storage.library.add([{ id: "x", name: "Pump", elements: [rectangle("a")] }]);
      expect(heard).toBe(1);
      expect((await storage.backup.report()).status.kind).toBe("backed-up");

      await storage.library.rename(added[0]?.id ?? "", "Valve");
      await storage.trash.trashLibraryItem(added[0]?.id ?? "");
      expect(heard).toBe(3);
    } finally {
      stop();
    }
  });
});
