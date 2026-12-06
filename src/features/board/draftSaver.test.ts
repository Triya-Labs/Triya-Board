import "fake-indexeddb/auto";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PersistedAppState, StoredElement } from "@/core/model";
import type { CanvasApi } from "@/excalidraw";
import type { OpenedStorage } from "@/storage/storageRuntime";
import { openStorageRuntime } from "@/storage/storageRuntime";
import { createDraftSaver, loadScene, takeDraftBaseline } from "./draftSaver";

let counter = 0;
const opened: OpenedStorage[] = [];
async function open(): Promise<OpenedStorage> {
  const result = await openStorageRuntime({ namePrefix: `saver-${counter++}-` });
  opened.push(result);
  return result;
}
afterEach(() => {
  for (const { storage } of opened.splice(0)) storage.close();
});

/** A canvas whose content the test controls. */
function fakeCanvas() {
  const state = {
    elements: [] as StoredElement[],
    appState: { currentItemRoughness: 0 } as PersistedAppState,
    files: {} as Record<string, string>,
    gone: false,
  };
  const canvas = {
    snapshotScene() {
      if (state.gone) return undefined;
      return {
        elements: state.elements,
        appState: state.appState,
        fingerprint: JSON.stringify([state.elements, state.appState]),
      };
    },
    availableFileIds: (ids: readonly string[]) => ids.filter((id) => id in state.files),
    collectFiles: (ids: readonly string[]) =>
      ids
        .filter((id) => id in state.files)
        .map((id) => ({
          id,
          blob: new Blob([state.files[id] ?? ""]),
          mimeType: "image/png",
        })),
  } as unknown as CanvasApi;
  return { canvas, state };
}

const rectangle = (id: string): StoredElement => ({ id, type: "rectangle", versionNonce: 1 });
const image = (id: string, fileId: string): StoredElement => ({ id, type: "image", fileId });

describe("createDraftSaver", () => {
  it("writes only when something stored has changed", async () => {
    const { storage } = await open();
    const board = await storage.boards.create();
    const { canvas, state } = fakeCanvas();
    const onWriting = vi.fn();
    const save = createDraftSaver({ storage, boardId: board.id, canvas, onWriting });

    // Opening a board and looking at it is not a change.
    expect(await save()).toEqual({ kind: "unchanged" });
    expect(onWriting).not.toHaveBeenCalled();
    expect((await storage.boards.get(board.id))?.updatedAt).toBe(board.updatedAt);

    state.elements = [rectangle("r")];
    expect(await save()).toEqual({
      kind: "saved",
      appState: { currentItemRoughness: 0 },
      // The hash of what is stored now, for the draft banner (REV-9).
      draftHash: expect.stringMatching(/^[0-9a-f]{64}$/),
    });
    expect(onWriting).toHaveBeenCalledTimes(1);
    expect((await storage.drafts.get(board.id))?.elements).toEqual([rectangle("r")]);

    expect(await save()).toEqual({ kind: "unchanged" });
    expect(onWriting).toHaveBeenCalledTimes(1);

    state.appState = { currentItemRoughness: 1 };
    expect((await save()).kind).toBe("saved");
    expect((await storage.drafts.get(board.id))?.appState).toEqual({ currentItemRoughness: 1 });
  });

  it("stores an image once its data arrives, and not again afterwards", async () => {
    const { storage, db } = await open();
    const board = await storage.boards.create();
    const { canvas, state } = fakeCanvas();
    const save = createDraftSaver({ storage, boardId: board.id, canvas });

    // The element is on the canvas before its data has loaded.
    state.elements = [image("i", "file-1")];
    expect((await save()).kind).toBe("saved");
    expect(await db.blobs.count()).toBe(0);

    // The data arrives without the elements changing.
    state.files["file-1"] = "png bytes";
    expect((await save()).kind).toBe("saved");
    expect(await db.blobs.count()).toBe(1);

    expect(await save()).toEqual({ kind: "unchanged" });
  });

  it("does not treat the images of the opened draft as new", async () => {
    const { storage, db } = await open();
    const board = await storage.boards.create();
    const first = fakeCanvas();
    first.state.elements = [image("i", "file-1")];
    first.state.files["file-1"] = "png bytes";
    await storage.drafts.save({
      boardId: board.id,
      elements: first.state.elements,
      appState: {},
      files: first.canvas.collectFiles(["file-1"]),
    });
    const savedAt = (await db.drafts.get(board.id))?.savedAt;

    // Reopen: the canvas shows the stored draft, image included.
    const scene = await loadScene(storage, board.id);
    expect(scene.files.map((file) => file.id)).toEqual(["file-1"]);
    const reopened = fakeCanvas();
    reopened.state.elements = [...scene.elements];
    reopened.state.files["file-1"] = "png bytes";
    const save = createDraftSaver({ storage, boardId: board.id, canvas: reopened.canvas });
    expect(await save()).toEqual({ kind: "unchanged" });
    expect((await db.drafts.get(board.id))?.savedAt).toBe(savedAt);
  });

  it("saves a change that was made while the save before it was being written", async () => {
    const { storage } = await open();
    const board = await storage.boards.create();
    const { canvas, state } = fakeCanvas();
    // `onWriting` is called when a save has taken its picture of the canvas and starts to write.
    let whileWriting: (() => void) | undefined;
    const save = createDraftSaver({
      storage,
      boardId: board.id,
      canvas,
      onWriting: () => {
        whileWriting?.();
        whileWriting = undefined;
      },
    });

    state.elements = [rectangle("r")];
    // A second shape is finished while the first is on its way into storage.
    whileWriting = () => {
      state.elements = [rectangle("r"), rectangle("s")];
    };
    expect((await save()).kind).toBe("saved");
    expect((await storage.drafts.get(board.id))?.elements).toEqual([rectangle("r")]);

    // The next save must write it: it has never been stored.
    expect((await save()).kind).toBe("saved");
    expect((await storage.drafts.get(board.id))?.elements).toEqual([
      rectangle("r"),
      rectangle("s"),
    ]);
    expect(await save()).toEqual({ kind: "unchanged" });
  });

  it("stores an image whose data arrived while a save was being written", async () => {
    const { storage, db } = await open();
    const board = await storage.boards.create();
    const { canvas, state } = fakeCanvas();
    let whileWriting: (() => void) | undefined;
    const save = createDraftSaver({
      storage,
      boardId: board.id,
      canvas,
      onWriting: () => {
        whileWriting?.();
        whileWriting = undefined;
      },
    });

    state.elements = [image("i", "file-1")];
    whileWriting = () => {
      state.files["file-1"] = "picture";
    };
    expect((await save()).kind).toBe("saved");
    expect(await db.blobs.count()).toBe(0);

    expect((await save()).kind).toBe("saved");
    expect(await db.blobs.count()).toBe(1);
    expect(await save()).toEqual({ kind: "unchanged" });
  });

  it("never saves a canvas that has left the screen", async () => {
    const { storage } = await open();
    const board = await storage.boards.create();
    const { canvas, state } = fakeCanvas();
    const save = createDraftSaver({ storage, boardId: board.id, canvas });
    state.elements = [rectangle("r")];
    await save();

    // Excalidraw has unmounted: its scene reads as empty, which must not reach storage.
    state.gone = true;
    state.elements = [];
    expect(await save()).toEqual({ kind: "gone" });
    expect((await storage.drafts.get(board.id))?.elements).toEqual([rectangle("r")]);
  });
});

describe("loadScene", () => {
  it("gives an empty scene for a board without a draft", async () => {
    const { storage } = await open();
    expect(await loadScene(storage, "nope")).toEqual({ elements: [], appState: {}, files: [] });
  });
});

describe("takeDraftBaseline", () => {
  it("saves what was drawn between the baseline and the saver's creation", async () => {
    const { storage } = await open();
    const board = await storage.boards.create();
    const { canvas, state } = fakeCanvas();
    // The blank canvas was showing before storage was ready (first launch).
    const baseline = takeDraftBaseline(canvas);
    state.elements = [rectangle("drawn-early")];
    const save = createDraftSaver({ storage, boardId: board.id, canvas, baseline });

    expect((await save()).kind).toBe("saved");
    expect((await storage.drafts.get(board.id))?.elements).toEqual([rectangle("drawn-early")]);
    expect((await save()).kind).toBe("unchanged");
  });

  it("writes nothing when the canvas still shows the baseline", async () => {
    const { storage } = await open();
    const board = await storage.boards.create();
    const { canvas } = fakeCanvas();
    const baseline = takeDraftBaseline(canvas);
    const save = createDraftSaver({ storage, boardId: board.id, canvas, baseline });
    expect((await save()).kind).toBe("unchanged");
  });
});

describe("an image that was swept from storage while the editor was open", () => {
  it("is stored again by the next save, from the data the canvas still holds", async () => {
    const { storage, db } = await open();
    const board = await storage.boards.create();
    const { canvas, state } = fakeCanvas();
    const save = createDraftSaver({ storage, boardId: board.id, canvas });
    state.files.img = "bytes";
    state.elements = [image("i", "img")];
    expect((await save()).kind).toBe("saved");
    expect(await storage.blobs.existing(["img"])).toEqual(new Set(["img"]));

    // The user deletes the image; the draft no longer refers to it.
    state.elements = [];
    expect((await save()).kind).toBe("saved");
    // Another window empties the Trash, which sweeps the image nothing refers to.
    expect((await storage.trash.empty()).blobs).toBe(1);
    expect(await db.blobs.count()).toBe(0);

    // Undo brings the image back. The editor believed it was stored; it is stored again.
    state.elements = [image("i", "img")];
    expect((await save()).kind).toBe("saved");
    expect(await storage.blobs.existing(["img"])).toEqual(new Set(["img"]));
    expect((await loadScene(storage, board.id)).files.map((file) => file.id)).toEqual(["img"]);
  });
});

describe("loadScene and where a board opens", () => {
  it("centres a drawing that has never been on screen, and leaves the others where they were", async () => {
    const { storage } = await open();
    const imported = await storage.boards.importScene({
      title: "From a file",
      elements: [rectangle("r")],
      appState: {},
      files: [],
    });
    expect((await loadScene(storage, imported.id)).centreOnContent).toBe(true);

    await storage.drafts.save({
      boardId: imported.id,
      elements: [rectangle("r")],
      appState: { scrollX: 10, scrollY: 20 },
      files: [],
    });
    expect((await loadScene(storage, imported.id)).centreOnContent).toBe(false);

    const blank = await storage.boards.create();
    expect((await loadScene(storage, blank.id)).centreOnContent).toBe(false);
  });
});
