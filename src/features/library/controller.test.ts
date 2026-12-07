import { describe, expect, it, vi } from "vitest";
import type { LibraryFileImage } from "@/core/library";
import { isStarterItemId, normaliseItemName, parseLibraryFile } from "@/core/library";
import type { LibraryItemRecord, StoredElement, StoredFile, TrashRecord } from "@/core/model";
import type { CanvasApi } from "@/excalidraw";
import type { NewLibraryItem } from "@/storage";
import type { LibraryStore } from "./controller";
import { createLibraryController, selectedShapes, suggestItemName } from "./controller";

const shape = (id: string, extra: Record<string, unknown> = {}): StoredElement =>
  ({ id, type: "rectangle", x: 0, y: 0, width: 10, height: 10, ...extra }) as StoredElement;
const text = (id: string, value: string, extra: Record<string, unknown> = {}): StoredElement =>
  ({ id, type: "text", x: 0, y: 0, width: 10, height: 10, text: value, ...extra }) as StoredElement;

const STARTER = JSON.stringify({
  type: "excalidrawlib",
  version: 2,
  source: "test",
  libraryItems: [
    {
      id: "triya-starter-a",
      status: "published",
      name: "North arrow",
      created: 1,
      elements: [shape("n")],
    },
    { id: "not-a-starter", status: "published", name: "Stray", created: 1, elements: [shape("s")] },
  ],
});

/** The personal library in memory, as the storage repositories keep it. */
function memoryStore() {
  let clock = 1_000;
  let next = 0;
  type Mutable<T> = { -readonly [K in keyof T]: T[K] };
  const records: Mutable<LibraryItemRecord>[] = [];
  const files = new Map<string, StoredFile>();
  const store: LibraryStore = {
    library: {
      list: async () =>
        records
          .filter((record) => record.trashedAt === null)
          .sort((a, b) => b.createdAt - a.createdAt),
      async add(items: readonly NewLibraryItem[], pictures: readonly LibraryFileImage[] = []) {
        const added: LibraryItemRecord[] = [];
        for (const item of items) {
          const id = item.id ?? `item-${++next}`;
          if (isStarterItemId(id) || records.some((record) => record.id === id)) continue;
          const time = item.createdAt ?? ++clock;
          const record: Mutable<LibraryItemRecord> = {
            id,
            name: normaliseItemName(item.name),
            elements: [...item.elements],
            fileIds: item.elements.flatMap((element) =>
              typeof element.fileId === "string" ? [element.fileId] : [],
            ),
            createdAt: time,
            updatedAt: time,
            trashedAt: null,
          };
          records.push(record);
          added.push(record);
        }
        for (const picture of pictures) {
          files.set(picture.id, {
            id: picture.id,
            mimeType: picture.mimeType,
            blob: new Blob([picture.bytes]),
          } as unknown as StoredFile);
        }
        return { added, skipped: items.length - added.length };
      },
      async rename(id, name) {
        const record = records.find((candidate) => candidate.id === id);
        if (!record) throw new Error("no such item");
        record.name = normaliseItemName(name);
        return record;
      },
    },
    trash: {
      async trashLibraryItem(id) {
        const record = records.find((candidate) => candidate.id === id);
        if (record) record.trashedAt = ++clock;
        return { id: `trash-${id}` } as TrashRecord;
      },
    },
    blobs: {
      getFiles: async (ids) =>
        ids.flatMap((id) => (files.has(id) ? [files.get(id) as StoredFile] : [])),
    },
  };
  return { store, records, files };
}

/** The canvas's part in the library: Excalidraw reads the file it is given. */
function fakeCanvas(elements: StoredElement[] = [], selected: string[] = []) {
  const placed: (readonly StoredElement[])[] = [];
  const given: string[] = [];
  const addedListeners = new Set<
    (items: { id: string; name: string; elements: StoredElement[] }[]) => void
  >();
  const canvas = {
    getElements: () => elements,
    getSelectedElementIds: () => selected,
    addFiles: (files: { id: string }[]) => given.push(...files.map((file) => file.id)),
    collectFiles: (ids: readonly string[]) =>
      ids.map((id) => ({ id, mimeType: "image/png", blob: new Blob([new Uint8Array([1, 2, 3])]) })),
    async setLibrary(fileText: string) {
      return parseLibraryFile(fileText).items.map((item) => ({
        id: item.id,
        name: item.name,
        // Excalidraw repairs what it reads: the panel shows its version.
        elements: item.elements.map((element) => ({ ...element, restored: true })),
      }));
    },
    onLibraryAdded(
      listener: (items: { id: string; name: string; elements: StoredElement[] }[]) => void,
    ) {
      addedListeners.add(listener);
      return () => void addedListeners.delete(listener);
    },
    placeElements: (shapes: readonly StoredElement[]) => {
      placed.push(shapes);
      return [];
    },
  } as unknown as CanvasApi;
  const excalidrawAdds = (items: { id: string; name: string; elements: StoredElement[] }[]) => {
    for (const listener of [...addedListeners]) listener(items);
  };
  return { canvas, placed, given, excalidrawAdds, listening: () => addedListeners.size };
}

async function ready(canvas: CanvasApi, store: LibraryStore) {
  const notify = vi.fn();
  const controller = createLibraryController({ canvas, store, starterText: STARTER, notify });
  await controller.load();
  return { controller, notify };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("names and selections for the library", () => {
  it("names an item after its first line of text, or Untitled item", () => {
    expect(suggestItemName([shape("a"), text("t", "\n  Pump P-101\nsecond line")])).toBe(
      "Pump P-101",
    );
    expect(suggestItemName([text("t", "x", { originalText: "Valve" })])).toBe("Valve");
    expect(suggestItemName([shape("a")])).toBe("Untitled item");
    expect(suggestItemName([text("t", "a".repeat(60))])).toBe(`${"a".repeat(40)}…`);
  });

  it("takes what is selected with its label and what lies in a selected frame", () => {
    const elements = [
      shape("box"),
      text("label", "Pump", { containerId: "box" }),
      shape("frame", { type: "frame" }),
      shape("inside", { frameId: "frame" }),
      shape("other"),
    ];
    expect(selectedShapes(elements, ["box"]).map((element) => element.id)).toEqual([
      "box",
      "label",
    ]);
    expect(selectedShapes(elements, ["frame"]).map((element) => element.id)).toEqual([
      "frame",
      "inside",
    ]);
  });
});

describe("the library controller (LIB-1, LIB-2)", () => {
  it("shows the starter items and the personal library as the canvas read them", async () => {
    const { store } = memoryStore();
    await store.library.add([{ name: "Pump", elements: [shape("p")] }]);
    const { canvas } = fakeCanvas();
    const { controller } = await ready(canvas, store);
    const state = controller.getState();
    expect(state.status).toBe("ready");
    // Only ids marked as starter items come from the starter file.
    expect(state.starter.map((item) => [item.name, item.starter])).toEqual([["North arrow", true]]);
    expect(state.mine.map((item) => [item.name, item.starter])).toEqual([["Pump", false]]);
    expect(state.mine[0]?.elements[0]).toMatchObject({ id: "p", restored: true });
  });

  it("places a copy of an item in the view", async () => {
    const { store } = memoryStore();
    const { canvas, placed } = fakeCanvas();
    const { controller } = await ready(canvas, store);
    controller.place("triya-starter-a");
    expect(placed).toHaveLength(1);
    expect(placed[0]?.[0]).toMatchObject({ id: "n" });
    controller.place("missing");
    expect(placed).toHaveLength(1);
  });

  it("adds the selection, with the pictures it shows, as a named item", async () => {
    const { store, files } = memoryStore();
    const elements = [
      shape("box"),
      text("t", "Tank T-1", { containerId: "box" }),
      shape("pic", { type: "image", fileId: "f1" }),
    ];
    const { canvas } = fakeCanvas(elements, ["box", "pic"]);
    const { controller, notify } = await ready(canvas, store);
    await controller.addSelection();
    expect(controller.getState().mine.map((item) => item.name)).toEqual(["Tank T-1"]);
    expect(controller.getState().mine[0]?.elements.map((element) => element.id)).toEqual([
      "box",
      "t",
      "pic",
    ]);
    expect([...files.keys()]).toEqual(["f1"]);
    expect(notify).toHaveBeenLastCalledWith("info", "“Tank T-1” was added to My library.");
  });

  it("says what to do when nothing is selected", async () => {
    const { store } = memoryStore();
    const { canvas } = fakeCanvas([shape("a")], []);
    const { controller, notify } = await ready(canvas, store);
    await controller.addSelection();
    expect(controller.getState().mine).toEqual([]);
    expect(notify).toHaveBeenCalledWith("info", expect.stringContaining("Select shapes"));
  });

  it("renames and deletes personal items, the deleted one to the Trash", async () => {
    const { store, records } = memoryStore();
    await store.library.add([{ id: "x", name: "Old", elements: [shape("a")] }]);
    const { canvas } = fakeCanvas();
    const { controller, notify } = await ready(canvas, store);
    await controller.rename("x", "  New name ");
    expect(controller.getState().mine.map((item) => item.name)).toEqual(["New name"]);
    await controller.remove("x");
    expect(controller.getState().mine).toEqual([]);
    expect(records[0]?.trashedAt).not.toBeNull();
    expect(notify).toHaveBeenLastCalledWith(
      "info",
      "“New name” was moved to the Trash. It can be restored for 30 days.",
    );
  });

  it("never changes or deletes a starter item, but copies it into My library", async () => {
    const { store, records } = memoryStore();
    const { canvas } = fakeCanvas();
    const { controller } = await ready(canvas, store);
    await controller.rename("triya-starter-a", "Mine now");
    await controller.remove("triya-starter-a");
    expect(controller.getState().starter.map((item) => item.name)).toEqual(["North arrow"]);
    expect(records).toEqual([]);

    await controller.copyToMine("triya-starter-a");
    const mine = controller.getState().mine;
    expect(mine.map((item) => [item.name, item.starter])).toEqual([["North arrow", false]]);
    expect(isStarterItemId(mine[0]?.id ?? "")).toBe(false);
  });

  it("exports My library without the starter items, and imports by merging", async () => {
    const { store } = memoryStore();
    await store.library.add([{ id: "x", name: "Pump", elements: [shape("a")] }]);
    const { canvas } = fakeCanvas();
    const { controller } = await ready(canvas, store);
    const exported = await controller.exportText();
    expect(parseLibraryFile(exported).items.map((item) => item.name)).toEqual(["Pump"]);

    const other = memoryStore();
    const second = await ready(fakeCanvas().canvas, other.store);
    expect(await second.controller.importText(exported)).toEqual({ added: 1, skipped: 0 });
    expect(await second.controller.importText(exported)).toEqual({ added: 0, skipped: 1 });
    expect(second.controller.getState().mine.map((item) => item.name)).toEqual(["Pump"]);
    await expect(
      second.controller.importText('{"type":"excalidraw","elements":[]}'),
    ).rejects.toThrow("not a library");
  });

  it("keeps what Excalidraw added to its library by itself", async () => {
    const { store } = memoryStore();
    const fake = fakeCanvas();
    const { controller, notify } = await ready(fake.canvas, store);
    fake.excalidrawAdds([{ id: "dropped", name: "", elements: [text("t", "Valve")] }]);
    await vi.waitFor(() =>
      expect(controller.getState().mine.map((item) => item.name)).toEqual(["Valve"]),
    );
    expect(notify).toHaveBeenCalledWith("info", "Added 1 item to My library.");

    controller.dispose();
    expect(fake.listening()).toBe(0);
    await settle();
  });
});
