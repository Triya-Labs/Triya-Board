import "fake-indexeddb/auto";
import { afterEach, describe, expect, it } from "vitest";
import { legacyDraftContent } from "@/core/draftContent";
import { sha256Hex } from "@/core/hash";
import type { BoardRecord, StoredElement } from "@/core/model";
import { nextLabel, schemeSettingsOf } from "@/core/revisions";
import {
  DuplicateRevisionLabelError,
  InvalidRevisionError,
  NotLatestRevisionError,
  RestoreBlockedError,
  RevisionNotFoundError,
} from "./revisionErrors";
import type { TestStorage } from "./testSupport";
import {
  failWritesTo,
  fileWithId,
  image,
  label,
  openTestStorage,
  rectangle,
  snapshot,
} from "./testSupport";
import type { RevisionToIssue } from "./types";

const opened: TestStorage[] = [];
async function open(): Promise<TestStorage> {
  const test = await openTestStorage();
  opened.push(test);
  return test;
}
afterEach(() => {
  for (const test of opened.splice(0)) test.storage.close();
});

const pdfBytes = (text: string): ArrayBuffer =>
  new TextEncoder().encode(`%PDF-1.3 ${text}`).buffer as ArrayBuffer;

/** What the issue dialog hands over, for a board with the given drawing. */
function toIssue(
  board: BoardRecord,
  revisionLabel: string,
  elements: readonly StoredElement[],
  overrides: Partial<RevisionToIssue> = {},
): RevisionToIssue {
  return {
    boardId: board.id,
    label: revisionLabel,
    date: "2026-12-05",
    description: `Issue ${revisionLabel}`,
    elements,
    appState: { viewBackgroundColor: "#ffffff", scrollX: 12 },
    files: [],
    pdf: pdfBytes(revisionLabel),
    pdfEngine: "raster-1",
    pdfFileName: `Rev ${revisionLabel} ${board.title}.pdf`,
    ...overrides,
  };
}

const ids = (elements: readonly StoredElement[] | undefined) =>
  (elements ?? []).map((element) => element.id);

describe("issuing a revision (REV-1, REV-4)", () => {
  it("freezes the whole board, stores its PDF and leaves nothing unissued", async () => {
    const { storage, db } = await open();
    const board = await storage.boards.create({ title: "Inlet manifold", number: "SK-001" });
    await storage.drafts.save({
      boardId: board.id,
      elements: [rectangle("on-sheet")],
      appState: {},
      files: [],
    });
    const frozen = [rectangle("on-sheet"), rectangle("scratch"), label("note", "Pump P-101")];

    const { revision, board: issued } = await storage.revisions.issue(
      toIssue(board, "  a ", frozen, { description: "  Issued for\n comment " }),
    );

    expect(revision).toMatchObject({
      boardId: board.id,
      seq: 1,
      label: "a",
      date: "2026-12-05",
      description: "Issued for comment",
      pdfEngine: "raster-1",
      pdfFileName: "Rev   a  Inlet manifold.pdf",
      fileIds: [],
      trashedAt: null,
    });
    expect(await storage.revisions.listByBoard(board.id)).toEqual([revision]);
    expect(await storage.revisions.get(revision.id)).toEqual(revision);

    // The frozen board is a standard Excalidraw document with everything on it, scratch included.
    const scene = await db.blobs.get(revision.sceneBlob);
    const document = JSON.parse(new TextDecoder().decode(scene?.bytes));
    expect(document.type).toBe("excalidraw");
    expect(ids(document.elements)).toEqual(["on-sheet", "scratch", "note"]);
    expect(document.files).toEqual({});

    // The PDF is stored byte for byte.
    const pdf = await storage.revisions.pdf(revision.id);
    expect(new TextDecoder().decode(pdf.bytes)).toBe("%PDF-1.3   a ");
    expect(pdf.fileName).toBe(revision.pdfFileName);

    // The draft is what was frozen, and the board has no unissued changes (REV-9).
    expect(ids((await storage.drafts.get(board.id))?.elements)).toEqual([
      "on-sheet",
      "scratch",
      "note",
    ]);
    expect(issued.issuedHash).toBe(issued.draftHash);
    expect(issued.issuedHash).toBe(revision.contentHash);
    expect(issued.searchText).toBe("pump p-101");
    expect(await storage.boards.get(board.id)).toEqual(issued);
  });

  it("tells a later change from the issued state, and its undoing (REV-9)", async () => {
    const { storage } = await open();
    const board = await storage.boards.create();
    const frozen = [rectangle("a")];
    const { board: issued } = await storage.revisions.issue(toIssue(board, "A", frozen));

    const changed = await storage.drafts.save({
      boardId: board.id,
      elements: [...frozen, rectangle("b")],
      appState: {},
      files: [],
    });
    expect(changed.draftHash).not.toBe(issued.issuedHash);
    expect((await storage.boards.get(board.id))?.issuedHash).toBe(issued.issuedHash);

    const back = await storage.drafts.save({
      boardId: board.id,
      elements: frozen,
      appState: {},
      files: [],
    });
    expect(back.draftHash).toBe(issued.issuedHash);
  });

  it("does not count an empty list of bound elements against null as a change (REV-9, D-046)", async () => {
    const { storage } = await open();
    const board = await storage.boards.create();
    const frozen = [{ ...rectangle("a"), boundElements: null }];
    const { board: issued } = await storage.revisions.issue(toIssue(board, "A", frozen));

    // Excalidraw writes [] or null for "nothing bound", whichever way the element got there.
    const resaved = await storage.drafts.save({
      boardId: board.id,
      elements: [{ ...rectangle("a"), boundElements: [] }],
      appState: {},
      files: [],
    });
    expect(resaved.draftHash).toBe(issued.issuedHash);
    expect((await storage.boards.get(board.id))?.draftHash).toBe(issued.issuedHash);
  });

  it("still matches a revision hashed before D-046 that a draft is exactly (REV-9)", async () => {
    const { storage, db } = await open();
    const board = await storage.boards.create();
    const frozen = [{ ...rectangle("a"), boundElements: [] }];
    const { revision } = await storage.revisions.issue(toIssue(board, "A", frozen));
    // What an older version of the app stored: the hash of the text before D-046.
    const legacy = legacyDraftContent(frozen);
    expect(legacy).toBeDefined();
    const oldHash = await sha256Hex(legacy ?? "");
    expect(oldHash).not.toBe(revision.contentHash);
    await db.revisions.put({ ...revision, contentHash: oldHash });
    const stored = await db.boards.get(board.id);
    if (!stored) throw new Error("board missing");
    await db.boards.put({ ...stored, draftHash: oldHash, issuedHash: oldHash });

    const same = await storage.drafts.save({
      boardId: board.id,
      elements: frozen,
      appState: {},
      files: [],
    });
    expect(same.draftHash).toBe(oldHash);
    expect((await storage.boards.get(board.id))?.draftHash).toBe(oldHash);

    const changed = await storage.drafts.save({
      boardId: board.id,
      elements: [...frozen, rectangle("b")],
      appState: {},
      files: [],
    });
    expect(changed.draftHash).not.toBe(oldHash);

    const back = await storage.drafts.save({
      boardId: board.id,
      elements: frozen,
      appState: {},
      files: [],
    });
    expect(back.draftHash).toBe(oldHash);
  });

  it("numbers the revisions of a board in the order they are issued", async () => {
    const { storage } = await open();
    const board = await storage.boards.create();
    await storage.revisions.issue(toIssue(board, "A", [rectangle("a")]));
    await storage.revisions.issue(toIssue(board, "B", [rectangle("a"), rectangle("b")]));
    const other = await storage.boards.create();
    await storage.revisions.issue(toIssue(other, "A", [rectangle("x")]));

    const revisions = await storage.revisions.listByBoard(board.id);
    expect(revisions.map((revision) => [revision.seq, revision.label])).toEqual([
      [1, "A"],
      [2, "B"],
    ]);
    expect((await storage.revisions.listByBoard(other.id)).map((r) => r.seq)).toEqual([1]);
  });

  it("blocks a label the board already has, whatever its case (REV-3)", async () => {
    const { storage, db } = await open();
    const board = await storage.boards.create();
    await storage.revisions.issue(toIssue(board, "P1", [rectangle("a")]));
    const before = await snapshot(db);

    await expect(
      storage.revisions.issue(toIssue(board, " p1 ", [rectangle("a"), rectangle("b")])),
    ).rejects.toBeInstanceOf(DuplicateRevisionLabelError);
    expect(await snapshot(db)).toEqual(before);

    // Another board may use the same label: a sequence belongs to one board (DOC-1).
    const other = await storage.boards.create();
    await expect(
      storage.revisions.issue(toIssue(other, "P1", [rectangle("x")])),
    ).resolves.toBeDefined();
  });

  it("refuses a blank label, a date that is not one, and a board that is not there", async () => {
    const { storage, db } = await open();
    const board = await storage.boards.create();
    const before = await snapshot(db);
    await expect(storage.revisions.issue(toIssue(board, "  ", []))).rejects.toBeInstanceOf(
      InvalidRevisionError,
    );
    await expect(
      storage.revisions.issue(toIssue(board, "A", [], { date: "5 Dec 2026" })),
    ).rejects.toBeInstanceOf(InvalidRevisionError);
    await expect(
      storage.revisions.issue(toIssue({ ...board, id: "no-such-board" }, "A", [])),
    ).rejects.toThrow("does not exist");
    expect(await snapshot(db)).toEqual(before);
  });

  it("is atomic: a failure while storing leaves no revision, no blobs and the draft as it was", async () => {
    const { storage, db } = await open();
    const board = await storage.boards.create();
    await storage.drafts.save({
      boardId: board.id,
      elements: [rectangle("draft")],
      appState: {},
      files: [],
    });
    const before = await snapshot(db);
    const input = toIssue(board, "A", [rectangle("draft"), image("pic", "file-1")], {
      files: [fileWithId("file-1", [1, 2, 3])],
    });

    // The board's record is the last write of the transaction; the draft is the one before.
    for (const table of [db.boards, db.drafts] as const) {
      const restore = failWritesTo(table, "updating");
      await expect(storage.revisions.issue(input)).rejects.toThrow("forced failure");
      restore();
      expect(await snapshot(db)).toEqual(before);
    }
    for (const table of [db.revisions, db.blobs] as const) {
      const restore = failWritesTo(table, "creating");
      await expect(storage.revisions.issue(input)).rejects.toThrow("forced failure");
      restore();
      expect(await snapshot(db)).toEqual(before);
    }
    expect(await db.revisions.count()).toBe(0);
    expect(await db.blobs.count()).toBe(0);
    expect(ids((await storage.drafts.get(board.id))?.elements)).toEqual(["draft"]);

    // And with nothing in the way it goes through.
    await storage.revisions.issue(input);
    expect(await db.revisions.count()).toBe(1);
  });

  it("stores an image used in the draft and in two revisions once (IN-5)", async () => {
    const { storage, db } = await open();
    const board = await storage.boards.create();
    const file = fileWithId("file-1", [1, 2, 3, 4]);
    const first = [image("pic", "file-1")];
    await storage.drafts.save({ boardId: board.id, elements: first, appState: {}, files: [file] });
    await storage.revisions.issue(toIssue(board, "A", first, { files: [file] }));
    const second = [...first, rectangle("more")];
    await storage.revisions.issue(toIssue(board, "B", second, { files: [file] }));

    const images = (await db.blobs.toArray()).filter((blob) => blob.mimeType === "image/png");
    expect(images.map((blob) => blob.hash)).toEqual(["file-1"]);
    const revisions = await storage.revisions.listByBoard(board.id);
    expect(revisions.map((revision) => revision.fileIds)).toEqual([["file-1"], ["file-1"]]);
    // Two frozen boards, two PDFs and the one image.
    expect(await db.blobs.count()).toBe(5);
  });

  it("stores an image the draft has not saved yet together with the revision", async () => {
    const { storage, db } = await open();
    const board = await storage.boards.create();
    const { revision } = await storage.revisions.issue(
      toIssue(board, "A", [image("pic", "file-9")], { files: [fileWithId("file-9", [9])] }),
    );
    expect(await db.blobs.get("file-9")).toBeDefined();
    const scene = await storage.revisions.scene(revision.id);
    expect(scene.files.map((file) => file.id)).toEqual(["file-9"]);
    expect(ids(scene.elements)).toEqual(["pic"]);
    expect(scene.appState).toEqual({ viewBackgroundColor: "#ffffff", scrollX: 12 });
  });
});

describe("a revision's sheet count (UI-16)", () => {
  it("counts the sheets of the frozen board, which are its PDF's pages", async () => {
    const { storage } = await open();
    const board = await storage.boards.create({ title: "Inlet manifold" });
    const sheet = (id: string, order: number) =>
      ({
        ...rectangle(id),
        type: "frame",
        customData: {
          triya: { v: 1, kind: "sheet", size: "A4", orientation: "landscape", order },
        },
      }) as unknown as StoredElement;
    const { revision: a } = await storage.revisions.issue(
      toIssue(board, "A", [sheet("s1", 1), sheet("s2", 2), rectangle("on-sheet")]),
    );
    expect(await storage.revisions.sheetCount(a.id)).toBe(2);
    const { revision: b } = await storage.revisions.issue(
      toIssue(board, "B", [rectangle("no-sheets")]),
    );
    expect(await storage.revisions.sheetCount(b.id)).toBe(0);
  });
});

describe("after issue (REV-5)", () => {
  it("lets the description be corrected and nothing else", async () => {
    const { storage, db } = await open();
    const board = await storage.boards.create();
    const { revision } = await storage.revisions.issue(toIssue(board, "A", [rectangle("a")]));
    const blobsBefore = await db.blobs.toArray();

    const corrected = await storage.revisions.updateDescription(
      revision.id,
      "  Issued for construction ",
    );
    expect(corrected).toEqual({ ...revision, description: "Issued for construction" });
    expect(await storage.revisions.get(revision.id)).toEqual(corrected);
    expect(await db.blobs.toArray()).toEqual(blobsBefore);
    await expect(storage.revisions.updateDescription("nope", "x")).rejects.toBeInstanceOf(
      RevisionNotFoundError,
    );
  });
});

describe("withdrawing (REV-6)", () => {
  async function issued(test: TestStorage, labels: readonly string[]) {
    const board = await test.storage.boards.create({ title: "Inlet manifold", number: "SK-001" });
    const revisions = [];
    const elements: StoredElement[] = [];
    for (const revisionLabel of labels) {
      elements.push(rectangle(`shape-${revisionLabel}`));
      const { revision } = await test.storage.revisions.issue(
        toIssue(board, revisionLabel, [...elements]),
      );
      revisions.push(revision);
    }
    return { board, revisions };
  }

  it("takes only the latest revision", async () => {
    const test = await open();
    const { storage, db } = test;
    const { revisions } = await issued(test, ["A", "B", "C"]);
    const before = await snapshot(db);
    for (const revision of revisions.slice(0, 2)) {
      await expect(storage.revisions.withdraw(revision.id)).rejects.toBeInstanceOf(
        NotLatestRevisionError,
      );
    }
    expect(await snapshot(db)).toEqual(before);
  });

  it("moves it to the Trash for 30 days, frees its label and falls back to the one before", async () => {
    const test = await open();
    const { storage, db } = test;
    const { board, revisions } = await issued(test, ["A", "B"]);
    const [a, b] = revisions;
    if (!a || !b) throw new Error("two revisions were issued");

    const { entry, board: after } = await storage.revisions.withdraw(b.id);

    expect(entry).toMatchObject({
      kind: "revision",
      targetId: b.id,
      label: "Rev B of SK-001 Inlet manifold",
      origin: { projectId: "unfiled", parentId: null, path: "Unfiled" },
      members: { revisionIds: [b.id], boardIds: [] },
    });
    expect(entry.expiresAt - entry.trashedAt).toBe(30 * 24 * 60 * 60 * 1_000);
    // Nothing was destroyed: the row and its binaries are still stored.
    expect((await db.revisions.get(b.id))?.trashedAt).toBe(entry.trashedAt);
    expect(await db.blobs.get(b.pdfBlob)).toBeDefined();
    // It is gone from the board's history, and its label is suggested again.
    const live = await storage.revisions.listByBoard(board.id);
    expect(live.map((revision) => revision.label)).toEqual(["A"]);
    expect(await storage.revisions.get(b.id)).toBeUndefined();
    expect(
      nextLabel(
        { scheme: "letters" },
        live.map((revision) => revision.label),
      ),
    ).toBe("B");
    // The draft still holds what Rev B froze, which is now a change since Rev A (REV-9).
    expect(after.issuedHash).toBe(a.contentHash);
    expect(after.draftHash).toBe(b.contentHash);

    // Withdrawing the only revision left leaves a board that was never issued.
    const { board: bare } = await storage.revisions.withdraw(a.id);
    expect(bare.issuedHash).toBeNull();
    expect(await storage.revisions.listByBoard(board.id)).toEqual([]);
  });

  it("a forced failure while withdrawing leaves everything as it was", async () => {
    const test = await open();
    const { storage, db } = test;
    const { revisions } = await issued(test, ["A"]);
    const before = await snapshot(db);
    const restore = failWritesTo(db.trash, "creating");
    await expect(storage.revisions.withdraw(revisions[0]?.id ?? "")).rejects.toThrow(
      "forced failure",
    );
    restore();
    expect(await snapshot(db)).toEqual(before);
  });

  it("comes back from the Trash as the latest revision", async () => {
    const test = await open();
    const { storage } = test;
    const { board, revisions } = await issued(test, ["A", "B"]);
    const b = revisions[1];
    if (!b) throw new Error("two revisions were issued");
    const { entry } = await storage.revisions.withdraw(b.id);

    const result = await storage.trash.restore(entry.id);

    expect(result).toMatchObject({ projectId: "unfiled", parentId: null, movedToUnfiled: false });
    expect(await storage.trash.count()).toBe(0);
    const live = await storage.revisions.listByBoard(board.id);
    expect(live.map((revision) => revision.label)).toEqual(["A", "B"]);
    expect(live[1]).toEqual(b);
    expect((await storage.boards.get(board.id))?.issuedHash).toBe(b.contentHash);
  });

  it("stays in the Trash when its label was used again, or a later revision exists", async () => {
    const test = await open();
    const { storage, db } = test;
    const { board, revisions } = await issued(test, ["A", "B"]);
    const b = revisions[1];
    if (!b) throw new Error("two revisions were issued");
    const { entry } = await storage.revisions.withdraw(b.id);

    // A new Rev B takes the label.
    const again = await storage.revisions.issue(toIssue(board, "b", [rectangle("new")]));
    const before = await snapshot(db);
    await expect(storage.trash.restore(entry.id)).rejects.toThrow(/new Rev B/);
    await expect(storage.trash.restore(entry.id)).rejects.toBeInstanceOf(RestoreBlockedError);
    expect(await snapshot(db)).toEqual(before);

    // With the new B withdrawn as well and a C issued, the label is free but B is not the latest.
    await storage.revisions.withdraw(again.revision.id);
    await storage.revisions.issue(toIssue(board, "C", [rectangle("newer")]));
    await expect(storage.trash.restore(entry.id)).rejects.toThrow(/later revision, Rev C/);
    expect((await db.revisions.get(b.id))?.trashedAt).not.toBeNull();
  });

  it("cannot come back while its board is in the Trash, and goes for good with its board", async () => {
    const test = await open();
    const { storage, db } = test;
    const { board, revisions } = await issued(test, ["A", "B"]);
    const b = revisions[1];
    if (!b) throw new Error("two revisions were issued");
    const { entry } = await storage.revisions.withdraw(b.id);
    await storage.trash.trashBoard(board.id);

    await expect(storage.trash.restore(entry.id)).rejects.toThrow(/is in the Trash/);

    await storage.trash.empty();
    expect(await db.revisions.count()).toBe(0);
    expect(await db.trash.count()).toBe(0);
    expect(await db.blobs.count()).toBe(0);
  });

  it("is removed for good, with its PDF, when the Trash is emptied or its 30 days are over", async () => {
    const test = await open();
    const { storage, db, clock } = test;
    const { board, revisions } = await issued(test, ["A", "B"]);
    const [a, b] = revisions;
    if (!a || !b) throw new Error("two revisions were issued");
    const { entry } = await storage.revisions.withdraw(b.id);

    clock.time = entry.expiresAt - 1;
    expect((await storage.trash.purgeExpired()).entries).toBe(0);
    expect(await db.revisions.get(b.id)).toBeDefined();

    clock.time = entry.expiresAt;
    const result = await storage.trash.purgeExpired();
    expect(result).toMatchObject({ entries: 1, boards: 0, blobs: 2 });
    expect(await db.revisions.get(b.id)).toBeUndefined();
    expect(await db.blobs.get(b.pdfBlob)).toBeUndefined();
    expect(await db.blobs.get(b.sceneBlob)).toBeUndefined();
    // Rev A and the board are untouched.
    expect(await db.blobs.get(a.pdfBlob)).toBeDefined();
    expect(await storage.revisions.listByBoard(board.id)).toEqual([a]);
    expect(await storage.boards.get(board.id)).toBeDefined();
  });

  it("an entry never takes a revision that is not in the Trash", async () => {
    const test = await open();
    const { storage, db } = test;
    const { revisions } = await issued(test, ["A"]);
    const a = revisions[0];
    if (!a) throw new Error("a revision was issued");
    const { entry } = await storage.revisions.withdraw(a.id);
    // The revision is live again behind the entry's back: a stale entry.
    await db.revisions.put({ ...a, trashedAt: null });

    await storage.trash.empty();
    expect(await db.trash.get(entry.id)).toBeUndefined();
    expect(await db.revisions.get(a.id)).toBeDefined();
    expect(await db.blobs.get(a.pdfBlob)).toBeDefined();
  });
});

describe("restoring an old revision (REV-8)", () => {
  async function boardWithHistory(test: TestStorage) {
    const { storage } = test;
    const project = await storage.projects.create({ name: "Pump Station", numberPrefix: "SK-" });
    const folder = await storage.folders.create({ projectId: project.id, name: "Sketches" });
    const board = await storage.boards.create({
      projectId: project.id,
      folderId: folder.id,
      title: "Inlet manifold",
      number: "SK-001",
    });
    await storage.boards.update(board.id, { stripVariant: "minimal-with-revisions" });
    const a = await storage.revisions.issue(
      toIssue(board, "A", [rectangle("a"), label("t", "Old note")]),
    );
    const b = await storage.revisions.issue(toIssue(board, "B", [rectangle("a"), rectangle("b")]));
    await storage.drafts.save({
      boardId: board.id,
      elements: [rectangle("a"), rectangle("b"), label("wip", "Work in progress")],
      appState: { gridModeEnabled: true },
      files: [],
    });
    return { project, folder, board, a: a.revision, b: b.revision };
  }

  it("into this board: the replaced draft goes to the Trash and the sequence continues", async () => {
    const test = await open();
    const { storage } = test;
    const { board, project, folder, a, b } = await boardWithHistory(test);
    const before = await storage.boards.get(board.id);

    const { entry, board: after } = await storage.revisions.restoreIntoBoard(a.id);

    expect(ids((await storage.drafts.get(board.id))?.elements)).toEqual(["a", "t"]);
    expect(after.draftHash).toBe(a.contentHash);
    expect(after.searchText).toBe("old note");
    // The history is as it was, so the board has changes since Rev B and the next label is C.
    expect(after.issuedHash).toBe(b.contentHash);
    const live = await storage.revisions.listByBoard(board.id);
    expect(live.map((revision) => revision.label)).toEqual(["A", "B"]);
    expect(
      nextLabel(
        schemeSettingsOf(project),
        live.map((revision) => revision.label),
      ),
    ).toBe("C");

    // The draft that was replaced is in the Trash, whole.
    expect(entry).toMatchObject({
      kind: "draft",
      targetId: board.id,
      label: "Draft of SK-001 Inlet manifold",
      origin: { projectId: project.id, parentId: folder.id, path: "Pump Station / Sketches" },
    });
    expect(ids(entry.draft?.elements)).toEqual(["a", "b", "wip"]);
    expect(entry.draft).toMatchObject({
      appState: { gridModeEnabled: true },
      draftHash: before?.draftHash,
      searchText: "work in progress",
    });
    expect(await storage.trash.list()).toEqual([entry]);
  });

  it("restoring the latest revision leaves nothing unissued", async () => {
    const test = await open();
    const { b } = await boardWithHistory(test);
    const { board } = await test.storage.revisions.restoreIntoBoard(b.id);
    expect(board.draftHash).toBe(board.issuedHash);
  });

  it("the replaced draft comes back from the Trash, and the draft it replaces goes there", async () => {
    const test = await open();
    const { storage } = test;
    const { board, a } = await boardWithHistory(test);
    const wip = await storage.boards.get(board.id);
    const { entry } = await storage.revisions.restoreIntoBoard(a.id);

    await storage.trash.restore(entry.id);

    expect(ids((await storage.drafts.get(board.id))?.elements)).toEqual(["a", "b", "wip"]);
    const restored = await storage.boards.get(board.id);
    expect(restored?.draftHash).toBe(wip?.draftHash);
    expect(restored?.searchText).toBe("work in progress");
    const entries = await storage.trash.list();
    expect(entries).toHaveLength(1);
    expect(entries[0]?.id).not.toBe(entry.id);
    expect(entries[0]).toMatchObject({ kind: "draft", targetId: board.id });
    expect(ids(entries[0]?.draft?.elements)).toEqual(["a", "t"]);
  });

  it("a replaced draft keeps its images alive until it leaves the Trash", async () => {
    const test = await open();
    const { storage, db, clock } = test;
    const board = await storage.boards.create();
    const { revision } = await storage.revisions.issue(toIssue(board, "A", [rectangle("a")]));
    await storage.drafts.save({
      boardId: board.id,
      elements: [rectangle("a"), image("pic", "only-in-draft")],
      appState: {},
      files: [fileWithId("only-in-draft", [7])],
    });
    const { entry } = await storage.revisions.restoreIntoBoard(revision.id);

    // Another entry expires; the sweep that follows must not take the replaced draft's image.
    const other = await storage.boards.create();
    const otherEntry = await storage.trash.trashBoard(other.id);
    clock.time = otherEntry.expiresAt;
    // The draft entry was made a moment earlier, so it has expired too by now: restore it first.
    expect(entry.expiresAt).toBeLessThan(otherEntry.expiresAt);
    await db.trash.put({ ...entry, expiresAt: otherEntry.expiresAt + 1 });
    await storage.trash.purgeExpired();
    expect(await db.blobs.get("only-in-draft")).toBeDefined();

    await storage.trash.empty();
    expect(await db.blobs.get("only-in-draft")).toBeUndefined();
    expect(await db.trash.count()).toBe(0);
    // The board, its draft and its revision are untouched.
    expect(ids((await storage.drafts.get(board.id))?.elements)).toEqual(["a"]);
    expect(await storage.revisions.listByBoard(board.id)).toHaveLength(1);
  });

  it("a replaced draft cannot come back while its board is in the Trash", async () => {
    const test = await open();
    const { storage, db } = test;
    const { board, a } = await boardWithHistory(test);
    const { entry } = await storage.revisions.restoreIntoBoard(a.id);
    await storage.trash.trashBoard(board.id);
    const before = await snapshot(db);
    await expect(storage.trash.restore(entry.id)).rejects.toBeInstanceOf(RestoreBlockedError);
    expect(await snapshot(db)).toEqual(before);
  });

  it("a forced failure while restoring into the board leaves everything as it was", async () => {
    const test = await open();
    const { storage, db } = test;
    const { a } = await boardWithHistory(test);
    const before = await snapshot(db);
    for (const table of [db.boards, db.drafts] as const) {
      const restore = failWritesTo(table, "updating");
      await expect(storage.revisions.restoreIntoBoard(a.id)).rejects.toThrow("forced failure");
      restore();
      expect(await snapshot(db)).toEqual(before);
    }
  });

  it("as a new board: next to the old one, with the frozen drawing and a fresh history", async () => {
    const test = await open();
    const { storage } = test;
    const { board, project, folder, a } = await boardWithHistory(test);

    const created = await storage.revisions.openAsNewBoard(a.id);

    expect(created).toMatchObject({
      projectId: project.id,
      folderId: folder.id,
      title: "Inlet manifold (from Rev A)",
      number: null,
      stripVariant: "minimal-with-revisions",
      issuedHash: null,
      draftHash: a.contentHash,
      searchText: "old note",
      trashedAt: null,
    });
    expect(created.id).not.toBe(board.id);
    expect(ids((await storage.drafts.get(created.id))?.elements)).toEqual(["a", "t"]);
    expect(await storage.revisions.listByBoard(created.id)).toEqual([]);
    // The old board is exactly as it was.
    expect(await storage.revisions.listByBoard(board.id)).toHaveLength(2);
    expect(ids((await storage.drafts.get(board.id))?.elements)).toEqual(["a", "b", "wip"]);
    expect(await storage.trash.count()).toBe(0);
  });
});

describe("a board that moves (ORG-3, REV-10)", () => {
  it("keeps its revisions and labels, and its own sequence in a project with another scheme", async () => {
    const { storage } = await open();
    const letters = await storage.projects.create({ name: "Letters", revisionScheme: "letters" });
    const numbers = await storage.projects.create({ name: "Numbers", revisionScheme: "numbers" });
    const board = await storage.boards.create({ projectId: letters.id, title: "Layout" });
    await storage.revisions.issue(toIssue(board, "A", [rectangle("a")]));
    await storage.revisions.issue(toIssue(board, "B", [rectangle("a"), rectangle("b")]));
    const before = await storage.revisions.listByBoard(board.id);

    const moved = await storage.boards.move(board.id, { projectId: numbers.id, folderId: null });

    expect(moved.issuedHash).toBe(before[1]?.contentHash);
    expect(await storage.revisions.listByBoard(board.id)).toEqual(before);
    const project = await storage.projects.get(moved.projectId);
    if (!project) throw new Error("the project is there");
    const suggestion = nextLabel(
      schemeSettingsOf(project),
      before.map((revision) => revision.label),
    );
    expect(suggestion).toBe("C");
    // And a board that starts in that project starts with its scheme.
    expect(nextLabel(schemeSettingsOf(project), [])).toBe("0");

    await storage.revisions.issue(toIssue(moved, suggestion ?? "", [rectangle("c")]));
    expect((await storage.revisions.listByBoard(board.id)).map((r) => r.label)).toEqual([
      "A",
      "B",
      "C",
    ]);
  });
});
