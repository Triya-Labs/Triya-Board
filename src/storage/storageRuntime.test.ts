import "fake-indexeddb/auto";
import { afterEach, describe, expect, it } from "vitest";
import { canonicalDraftContent } from "@/core/draftContent";
import { sha256Hex } from "@/core/hash";
import type { StoredElement, StoredFile } from "@/core/model";
import { DEFAULT_BOARD_TITLE, UNFILED_PROJECT_ID } from "@/core/model";
import { BoardNotFoundError } from "./errors";
import type { OpenedStorage } from "./storageRuntime";
import { openStorageRuntime } from "./storageRuntime";

let counter = 0;
const opened: OpenedStorage[] = [];

/** A fresh, empty set of databases for each test. */
async function open(
  namePrefix = `test-${counter++}-`,
): Promise<OpenedStorage & { namePrefix: string }> {
  let tick = 1_000;
  let id = 0;
  const result = await openStorageRuntime({
    namePrefix,
    now: () => tick++,
    newId: () => `id-${namePrefix}${id++}`,
  });
  opened.push(result);
  return { ...result, namePrefix };
}

afterEach(() => {
  for (const { storage } of opened.splice(0)) storage.close();
});

const rectangle = (id: string, extra: Record<string, unknown> = {}): StoredElement => ({
  id,
  type: "rectangle",
  x: 0,
  y: 0,
  width: 10,
  height: 10,
  version: 1,
  versionNonce: 1,
  updated: 1,
  index: "a0",
  isDeleted: false,
  ...extra,
});
const image = (id: string, fileId: string): StoredElement => ({ id, type: "image", fileId });
const label = (id: string, text: string): StoredElement => ({ id, type: "text", text });

async function pngFile(bytes: number[]): Promise<StoredFile> {
  const blob = new Blob([new Uint8Array(bytes)], { type: "image/png" });
  return { id: await sha256Hex(blob), blob, mimeType: "image/png" };
}

describe("first start", () => {
  it("creates the built-in Unfiled project with A-B-C revisions and no number prefix (ORG-4)", async () => {
    const { storage } = await open();
    const unfiled = await storage.projects.get(UNFILED_PROJECT_ID);
    expect(unfiled).toMatchObject({
      id: "unfiled",
      name: "Unfiled",
      revisionScheme: "letters",
      numberPrefix: "",
      trashedAt: null,
    });
    expect((await storage.projects.list()).map((project) => project.id)).toEqual(["unfiled"]);
  });

  it("does not create Unfiled twice", async () => {
    const first = await open();
    first.storage.close();
    const second = await open(first.namePrefix);
    expect(await second.db.projects.count()).toBe(1);
  });

  it("creates the first blank board exactly once (HOME-3)", async () => {
    const { storage } = await open();
    const first = await storage.boards.createFirstBoardOnFirstRun();
    expect(first).toMatchObject({ projectId: UNFILED_PROJECT_ID, title: DEFAULT_BOARD_TITLE });
    expect(await storage.boards.createFirstBoardOnFirstRun()).toBeNull();
    expect(await storage.boards.listRecent()).toHaveLength(1);
  });

  it("gives the first board the id the caller chose, and returns it again when asked again", async () => {
    const { storage } = await open();
    const first = await storage.boards.createFirstBoardOnFirstRun("chosen-id");
    expect(first).toMatchObject({ id: "chosen-id", title: DEFAULT_BOARD_TITLE });
    expect(await storage.boards.createFirstBoardOnFirstRun("chosen-id")).toEqual(first);
    expect(await storage.boards.createFirstBoardOnFirstRun("another-id")).toBeNull();
    expect(await storage.boards.createFirstBoardOnFirstRun()).toBeNull();
    expect(await storage.boards.listRecent()).toHaveLength(1);
    expect(await storage.drafts.get("chosen-id")).toMatchObject({ elements: [], fileIds: [] });
  });

  it("creates one first board when two windows start at the same moment", async () => {
    const a = await open();
    const b = await open(a.namePrefix);
    const results = await Promise.all([
      a.storage.boards.createFirstBoardOnFirstRun(),
      b.storage.boards.createFirstBoardOnFirstRun(),
    ]);
    expect(results.filter((board) => board !== null)).toHaveLength(1);
    expect(await a.storage.boards.listRecent()).toHaveLength(1);
  });
});

describe("boards", () => {
  it("a new board goes to Unfiled as 'Untitled sketch' with an empty draft in the clean style (HOME-2, CAN-2)", async () => {
    const { storage } = await open();
    const board = await storage.boards.create();
    expect(board).toMatchObject({
      projectId: UNFILED_PROJECT_ID,
      folderId: null,
      title: "Untitled sketch",
      number: null,
      issuedHash: null,
      trashedAt: null,
    });
    const draft = await storage.drafts.get(board.id);
    expect(draft?.elements).toEqual([]);
    expect(draft?.appState).toEqual({
      currentItemRoughness: 0,
      currentItemFontFamily: 6,
      currentItemRoundness: "sharp",
    });
    expect(board.draftHash).toBe(await sha256Hex(canonicalDraftContent([])));
  });

  it("a new board starts in the style used last (CAN-2)", async () => {
    const { storage } = await open();
    await storage.settings.set("lastStyle", "hand-drawn");
    const board = await storage.boards.create();
    expect((await storage.drafts.get(board.id))?.appState).toEqual({
      currentItemRoughness: 1,
      currentItemFontFamily: 5,
      currentItemRoundness: "round",
    });
  });

  it("lists boards most recently opened first and hides trashed ones", async () => {
    const { storage, db } = await open();
    const a = await storage.boards.create({ title: "A" });
    const b = await storage.boards.create({ title: "B" });
    const c = await storage.boards.create({ title: "C" });
    await storage.boards.markOpened(a.id);
    await db.boards.update(c.id, { trashedAt: 5 });

    expect((await storage.boards.listRecent()).map((board) => board.title)).toEqual(["A", "B"]);
    expect(await storage.boards.get(c.id)).toBeUndefined();
    expect(await storage.boards.get(b.id)).toMatchObject({ title: "B" });
  });

  it("renames a board, and a blank name falls back to the default title (DOC-1)", async () => {
    const { storage } = await open();
    const board = await storage.boards.create();
    expect((await storage.boards.rename(board.id, "  Pump   skid layout ")).title).toBe(
      "Pump skid layout",
    );
    expect((await storage.boards.rename(board.id, "   ")).title).toBe("Untitled sketch");
    await expect(storage.boards.rename("nope", "x")).rejects.toBeInstanceOf(BoardNotFoundError);
  });
});

describe("folders and settings", () => {
  it("keeps folders per project in the order they were made", async () => {
    const { storage } = await open();
    const first = await storage.folders.create({ projectId: UNFILED_PROJECT_ID, name: "Piping" });
    const second = await storage.folders.create({
      projectId: UNFILED_PROJECT_ID,
      parentId: first.id,
      name: "Isometrics",
    });
    expect(await storage.folders.listByProject(UNFILED_PROJECT_ID)).toEqual([first, second]);
    expect(await storage.folders.listByProject("other")).toEqual([]);
  });

  it("remembers settings", async () => {
    const { storage } = await open();
    expect(await storage.settings.get("theme")).toBeUndefined();
    await storage.settings.set("theme", "dark");
    expect(await storage.settings.get("theme")).toBe("dark");
  });

  it("remembers the author's name, and that none was given (TTL-3)", async () => {
    const first = await open();
    // Not there at all: the question has not been asked on this device.
    expect(await first.storage.settings.get("authorName")).toBeUndefined();
    await first.storage.settings.set("authorName", null);
    expect(await first.storage.settings.get("authorName")).toBeNull();
    await first.storage.settings.set("authorName", "S. Patil");
    first.storage.close();
    const second = await open(first.namePrefix);
    expect(await second.storage.settings.get("authorName")).toBe("S. Patil");
  });
});

describe("saving a draft (ARCHITECTURE §5.3)", () => {
  it("stores the draft, its files, and the board's search text, hash and time together", async () => {
    const { storage } = await open();
    const board = await storage.boards.create();
    const file = await pngFile([1, 2, 3]);
    const elements = [rectangle("r"), image("i", file.id), label("t", "Flow to Tank T-2")];

    await storage.drafts.save({
      boardId: board.id,
      elements,
      appState: { currentItemRoughness: 0, scrollX: 5 },
      files: [file],
    });

    const draft = await storage.drafts.get(board.id);
    expect(draft?.elements).toEqual(elements);
    expect(draft?.appState).toEqual({ currentItemRoughness: 0, scrollX: 5 });
    expect(draft?.fileIds).toEqual([file.id]);

    const saved = await storage.boards.get(board.id);
    expect(saved?.searchText).toBe("flow to tank t-2");
    expect(saved?.draftHash).toBe(await sha256Hex(canonicalDraftContent(elements)));
    expect(saved?.updatedAt).toBeGreaterThan(board.updatedAt);

    const blob = await storage.blobs.get(file.id);
    expect(blob).toMatchObject({ hash: file.id, mimeType: "image/png", size: 3 });
    // Stored as plain bytes, never as a Blob, which WebKit cannot always store (D-021).
    expect(blob?.bytes).toBeInstanceOf(ArrayBuffer);
    expect(new Uint8Array(blob?.bytes ?? new ArrayBuffer(0))).toEqual(new Uint8Array([1, 2, 3]));
    const [file1] = await storage.blobs.getFiles([file.id]);
    expect(file1?.blob.type).toBe("image/png");
    expect(new Uint8Array(await (file1?.blob ?? new Blob()).arrayBuffer())).toEqual(
      new Uint8Array([1, 2, 3]),
    );
  });

  it("the same image stored from two boards occupies one blobs row (IN-5)", async () => {
    const { storage, db } = await open();
    const one = await storage.boards.create();
    const two = await storage.boards.create();
    const file = await pngFile([9, 9, 9, 9]);
    const sameFileAgain = await pngFile([9, 9, 9, 9]);
    expect(sameFileAgain.id).toBe(file.id);

    await storage.drafts.save({
      boardId: one.id,
      elements: [image("a", file.id)],
      appState: {},
      files: [file],
    });
    await storage.drafts.save({
      boardId: two.id,
      elements: [image("b", sameFileAgain.id)],
      appState: {},
      files: [sameFileAgain],
    });

    expect(await db.blobs.count()).toBe(1);
    expect((await storage.blobs.getFiles([file.id])).map((stored) => stored.id)).toEqual([file.id]);
  });

  it("a later save does not need files that are already stored", async () => {
    const { storage, db } = await open();
    const board = await storage.boards.create();
    const file = await pngFile([4, 5]);
    await storage.drafts.save({
      boardId: board.id,
      elements: [image("a", file.id)],
      appState: {},
      files: [file],
    });
    await storage.drafts.save({
      boardId: board.id,
      elements: [image("a", file.id), rectangle("r")],
      appState: {},
      files: [],
    });
    expect((await storage.drafts.get(board.id))?.elements).toHaveLength(2);
    expect(await db.blobs.count()).toBe(1);
  });

  it("a forced failure in the middle leaves draft, files and board unchanged", async () => {
    const { storage, db } = await open();
    const board = await storage.boards.create();
    await storage.drafts.save({
      boardId: board.id,
      elements: [rectangle("before")],
      appState: {},
      files: [],
    });
    const boardBefore = await db.boards.get(board.id);
    const draftBefore = await db.drafts.get(board.id);

    // The board row is the last write of the transaction. Make exactly that write fail.
    const fail = () => {
      throw new Error("forced failure");
    };
    db.boards.hook("updating", fail);
    const file = await pngFile([7, 7]);
    await expect(
      storage.drafts.save({
        boardId: board.id,
        elements: [rectangle("after"), image("i", file.id), label("t", "new text")],
        appState: { scrollX: 99 },
        files: [file],
      }),
    ).rejects.toThrow("forced failure");
    db.boards.hook("updating").unsubscribe(fail);

    expect(await db.drafts.get(board.id)).toEqual(draftBefore);
    expect(await db.boards.get(board.id)).toEqual(boardBefore);
    expect(await db.blobs.count()).toBe(0);
  });

  it("refuses a draft for a board that does not exist, and stores nothing", async () => {
    const { storage, db } = await open();
    const file = await pngFile([1]);
    await expect(
      storage.drafts.save({
        boardId: "missing",
        elements: [image("i", file.id)],
        appState: {},
        files: [file],
      }),
    ).rejects.toBeInstanceOf(BoardNotFoundError);
    expect(await db.drafts.count()).toBe(0);
    expect(await db.blobs.count()).toBe(0);
  });

  it("saves a draft whose image data is not there yet, and stores the image when it arrives", async () => {
    const { storage, db } = await open();
    const board = await storage.boards.create();
    const file = await pngFile([3, 1, 4]);
    const elements = [rectangle("r"), image("i", file.id)];

    // The image is still loading: the canvas has the element but not the data.
    const first = await storage.drafts.save({
      boardId: board.id,
      elements,
      appState: {},
      files: [],
    });
    expect(first.fileIds).toEqual([file.id]);
    expect((await db.drafts.get(board.id))?.elements).toEqual(elements);
    expect(await db.blobs.count()).toBe(0);

    await storage.drafts.save({ boardId: board.id, elements, appState: {}, files: [file] });
    expect(await storage.blobs.existing([file.id])).toEqual(new Set([file.id]));
  });
});

describe("draftHash", () => {
  it("is stable across a reload and ignores noise such as versionNonce", async () => {
    const first = await open();
    const board = await first.storage.boards.create();
    const elements = [rectangle("r", { x: 42 }), label("t", "Hello")];
    await first.storage.drafts.save({ boardId: board.id, elements, appState: {}, files: [] });
    const hashBefore = (await first.storage.boards.get(board.id))?.draftHash;
    first.storage.close();

    // "Reload": open the same databases again and save what was read back, as the editor does
    // after Excalidraw has bumped its counters without the drawing changing.
    const second = await open(first.namePrefix);
    const reloaded = await second.storage.drafts.get(board.id);
    expect(await sha256Hex(canonicalDraftContent(reloaded?.elements ?? []))).toBe(hashBefore);

    const noisy = (reloaded?.elements ?? []).map((element) => ({
      ...element,
      version: 77,
      versionNonce: 123_456_789,
      updated: 9_999_999,
      index: "zz",
    }));
    await second.storage.drafts.save({
      boardId: board.id,
      elements: noisy,
      appState: {},
      files: [],
    });
    expect((await second.storage.boards.get(board.id))?.draftHash).toBe(hashBefore);

    const edited = noisy.map((element) => (element.id === "r" ? { ...element, x: 43 } : element));
    await second.storage.drafts.save({
      boardId: board.id,
      elements: edited,
      appState: {},
      files: [],
    });
    expect((await second.storage.boards.get(board.id))?.draftHash).not.toBe(hashBefore);
  });
});

describe("draftHash and title strips", () => {
  it("does not change when the app's own strip parts are added, changed or removed", async () => {
    const { storage } = await open();
    const board = await storage.boards.create();
    const drawing = [rectangle("r", { x: 42 }), label("t", "Hello")];
    const stripPart = (part: string, text: string) => ({
      ...label(`s1:strip:${part}`, text),
      locked: true,
      customData: { triya: { v: 1, kind: "titleStrip", sheetId: "s1", part } },
    });
    const save = (elements: Parameters<typeof storage.drafts.save>[0]["elements"]) =>
      storage.drafts.save({ boardId: board.id, elements, appState: {}, files: [] });
    const stored = async () => {
      const record = await storage.boards.get(board.id);
      return { hash: record?.draftHash, search: record?.searchText };
    };

    await save(drawing);
    const plain = await stored();
    await save([...drawing, stripPart("field:title", "Strainer arrangement")]);
    expect(await stored()).toEqual(plain);
    await save([...drawing, stripPart("field:title", "Valve chamber"), stripPart("frame", "x")]);
    expect(await stored()).toEqual(plain);
    // The strip's words are not the user's, so they are not searched either.
    expect(plain.search).toBe("hello");
  });
});

describe("blob store", () => {
  it("stores identical bytes once, under their SHA-256", async () => {
    const { storage, db } = await open();
    const bytes = new Uint8Array([10, 20, 30]);
    const first = await storage.blobs.put(new Blob([bytes]), "application/pdf");
    const second = await storage.blobs.put(new Blob([bytes]), "application/pdf");
    expect(first).toBe(second);
    expect(first).toBe(await sha256Hex(bytes));
    expect(first).toMatch(/^[0-9a-f]{64}$/);
    expect(await db.blobs.count()).toBe(1);
    expect(await storage.blobs.existing([first, "other"])).toEqual(new Set([first]));
  });
});
