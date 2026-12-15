import "fake-indexeddb/auto";
import { afterEach, describe, expect, it } from "vitest";
import { UNFILED_PROJECT_ID } from "@/core/model";
import {
  BoardNotFoundError,
  BuiltInProjectError,
  InvalidMoveError,
  ItemNotFoundError,
} from "./errors";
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

const opened: TestStorage[] = [];
async function open(): Promise<TestStorage> {
  const result = await openTestStorage();
  opened.push(result);
  return result;
}
afterEach(() => {
  for (const { storage } of opened.splice(0)) storage.close();
});

describe("projects (ORG-1, ORG-4)", () => {
  it("creates a project with a prefix and a revision scheme", async () => {
    const { storage } = await open();
    const project = await storage.projects.create({
      name: "  Pump   Station ",
      numberPrefix: " SK- ",
      revisionScheme: "p-numbers",
    });
    expect(project).toMatchObject({
      name: "Pump Station",
      numberPrefix: "SK-",
      revisionScheme: "p-numbers",
      trashedAt: null,
    });
    expect(project.customRevisionLabels).toBeUndefined();
    expect((await storage.projects.list()).map((item) => item.name)).toEqual([
      "Unfiled",
      "Pump Station",
    ]);
  });

  it("starts a project with the minimal title strip, or the one it was created with (TTL-1)", async () => {
    const { storage } = await open();
    expect((await storage.projects.create({ name: "A" })).defaultStripVariant).toBe("minimal");
    const chosen = await storage.projects.create({
      name: "B",
      defaultStripVariant: "minimal-with-revisions",
    });
    expect(chosen.defaultStripVariant).toBe("minimal-with-revisions");
    expect((await storage.projects.get(UNFILED_PROJECT_ID))?.defaultStripVariant).toBe("minimal");
    const odd = await storage.projects.create({ name: "C", defaultStripVariant: "full" as never });
    expect(odd.defaultStripVariant).toBe("minimal");
  });

  it("changes a project's default title strip and leaves it alone otherwise (TTL-1)", async () => {
    const { storage } = await open();
    const project = await storage.projects.create({ name: "Pump Station" });
    const changed = await storage.projects.update(project.id, { defaultStripVariant: "none" });
    expect(changed.defaultStripVariant).toBe("none");
    expect(
      (await storage.projects.update(project.id, { name: "Intake" })).defaultStripVariant,
    ).toBe("none");
    const odd = await storage.projects.update(project.id, { defaultStripVariant: "x" as never });
    expect(odd.defaultStripVariant).toBe("none");
  });

  it("defaults to A-B-C, no prefix, and a name when none was typed", async () => {
    const { storage } = await open();
    expect(await storage.projects.create({ name: "   " })).toMatchObject({
      name: "Untitled project",
      numberPrefix: "",
      revisionScheme: "letters",
    });
  });

  it("stores the labels of a custom scheme, cleaned, and only for a custom scheme", async () => {
    const { storage } = await open();
    const project = await storage.projects.create({
      name: "Tender",
      revisionScheme: "custom",
      customRevisionLabels: [" Draft ", "IFR", "", "ifr", "IFC"],
    });
    expect(project.customRevisionLabels).toEqual(["Draft", "IFR", "IFC"]);

    const lettered = await storage.projects.update(project.id, { revisionScheme: "letters" });
    expect(lettered.revisionScheme).toBe("letters");
    expect(lettered.customRevisionLabels).toBeUndefined();
    expect((await storage.projects.get(project.id))?.customRevisionLabels).toBeUndefined();
  });

  it("changes name, prefix and scheme, and leaves what was not mentioned", async () => {
    const { storage } = await open();
    const project = await storage.projects.create({ name: "Pump Station", numberPrefix: "SK-" });
    const renamed = await storage.projects.update(project.id, { name: "Pump Station 2" });
    expect(renamed).toMatchObject({ name: "Pump Station 2", numberPrefix: "SK-" });
    const changed = await storage.projects.update(project.id, {
      numberPrefix: "",
      revisionScheme: "numbers",
    });
    expect(changed).toMatchObject({
      name: "Pump Station 2",
      numberPrefix: "",
      revisionScheme: "numbers",
    });
    expect(changed.updatedAt).toBeGreaterThan(project.updatedAt);
    expect(await storage.projects.get(project.id)).toEqual(changed);
  });

  it("keeps a custom list when only the name changes", async () => {
    const { storage } = await open();
    const project = await storage.projects.create({
      name: "Tender",
      revisionScheme: "custom",
      customRevisionLabels: ["T1", "T2"],
    });
    const renamed = await storage.projects.update(project.id, { name: "Tender 2" });
    expect(renamed.customRevisionLabels).toEqual(["T1", "T2"]);
  });

  it("the built-in Unfiled project cannot be renamed or changed", async () => {
    const { storage } = await open();
    await expect(
      storage.projects.update(UNFILED_PROJECT_ID, { name: "Mine" }),
    ).rejects.toBeInstanceOf(BuiltInProjectError);
    await expect(
      storage.projects.update(UNFILED_PROJECT_ID, { numberPrefix: "X-" }),
    ).rejects.toBeInstanceOf(BuiltInProjectError);
    expect(await storage.projects.get(UNFILED_PROJECT_ID)).toMatchObject({
      name: "Unfiled",
      numberPrefix: "",
      revisionScheme: "letters",
    });
  });

  it("refuses to change a project that does not exist", async () => {
    const { storage } = await open();
    await expect(storage.projects.update("missing", { name: "X" })).rejects.toBeInstanceOf(
      ItemNotFoundError,
    );
  });
});

describe("folders (ORG-1)", () => {
  it("nests folders to any depth, with boards inside", async () => {
    const { storage } = await open();
    const project = await storage.projects.create({ name: "Pump Station" });
    let parentId: string | null = null;
    for (let depth = 0; depth < 12; depth += 1) {
      const folder = await storage.folders.create({
        projectId: project.id,
        parentId,
        name: `Level ${depth}`,
      });
      expect(folder.parentId).toBe(parentId);
      parentId = folder.id;
    }
    const board = await storage.boards.create({
      projectId: project.id,
      folderId: parentId,
      title: "Deep",
    });
    expect(board).toMatchObject({ projectId: project.id, folderId: parentId });
    expect(await storage.folders.listAll()).toHaveLength(12);
  });

  it("can be made in Unfiled too", async () => {
    const { storage } = await open();
    const folder = await storage.folders.create({ projectId: UNFILED_PROJECT_ID, name: "Ideas" });
    expect(folder).toMatchObject({ projectId: UNFILED_PROJECT_ID, parentId: null, name: "Ideas" });
  });

  it("renames a folder, and a blank name falls back", async () => {
    const { storage } = await open();
    const folder = await storage.folders.create({ projectId: UNFILED_PROJECT_ID, name: "Ideas" });
    expect((await storage.folders.rename(folder.id, " Better  ideas ")).name).toBe("Better ideas");
    expect((await storage.folders.rename(folder.id, "  ")).name).toBe("New folder");
  });

  it("refuses a folder or a board in a place that does not exist, and creates nothing", async () => {
    const { storage, db } = await open();
    const project = await storage.projects.create({ name: "P" });
    const other = await storage.projects.create({ name: "Q" });
    const folder = await storage.folders.create({ projectId: project.id, name: "F" });
    const before = await snapshot(db);

    await expect(
      storage.folders.create({ projectId: "missing", name: "X" }),
    ).rejects.toBeInstanceOf(ItemNotFoundError);
    await expect(
      storage.folders.create({ projectId: project.id, parentId: "missing", name: "X" }),
    ).rejects.toBeInstanceOf(ItemNotFoundError);
    // A folder of one project is not a place in another.
    await expect(
      storage.boards.create({ projectId: other.id, folderId: folder.id }),
    ).rejects.toBeInstanceOf(InvalidMoveError);
    await expect(storage.boards.create({ projectId: "missing" })).rejects.toBeInstanceOf(
      ItemNotFoundError,
    );
    expect(await snapshot(db)).toEqual(before);
  });
});

describe("document identity (DOC-1, DOC-2, DOC-3)", () => {
  it("a board has one title and one optional number", async () => {
    const { storage } = await open();
    const project = await storage.projects.create({ name: "Pump Station", numberPrefix: "SK-" });
    const board = await storage.boards.create({
      projectId: project.id,
      title: "Inlet",
      number: " SK-001 ",
    });
    expect(board).toMatchObject({ title: "Inlet", number: "SK-001" });

    const retitled = await storage.boards.update(board.id, { title: "Inlet manifold" });
    expect(retitled).toMatchObject({ title: "Inlet manifold", number: "SK-001" });
    const renumbered = await storage.boards.update(board.id, { number: "SK-007" });
    expect(renumbered).toMatchObject({ title: "Inlet manifold", number: "SK-007" });
    const cleared = await storage.boards.update(board.id, { number: "   " });
    expect(cleared.number).toBeNull();
    expect((await storage.boards.update(board.id, { title: " " })).title).toBe("Untitled sketch");
    expect(await storage.boards.get(board.id)).toMatchObject({ number: null });
  });

  it("a duplicate number is stored: it warns, it does not block", async () => {
    const { storage } = await open();
    const project = await storage.projects.create({ name: "P", numberPrefix: "SK-" });
    const first = await storage.boards.create({ projectId: project.id, number: "SK-001" });
    const second = await storage.boards.create({ projectId: project.id, number: "SK-001" });
    expect(second.number).toBe("SK-001");
    expect(
      (await storage.boards.numbersInProject(project.id)).map((used) => used.boardId).sort(),
    ).toEqual([first.id, second.id].sort());
  });

  it("lists the numbers in use in a project, the Trash included", async () => {
    const { storage } = await open();
    const project = await storage.projects.create({ name: "P", numberPrefix: "SK-" });
    const live = await storage.boards.create({
      projectId: project.id,
      number: "SK-001",
      title: "A",
    });
    const gone = await storage.boards.create({
      projectId: project.id,
      number: "SK-002",
      title: "B",
    });
    await storage.boards.create({ projectId: project.id, title: "No number" });
    await storage.boards.create({ number: "SK-900" });
    await storage.trash.trashBoard(gone.id);

    const used = await storage.boards.numbersInProject(project.id);
    expect(used.sort((a, b) => a.number.localeCompare(b.number))).toEqual([
      { boardId: live.id, number: "SK-001", title: "A", trashed: false },
      { boardId: gone.id, number: "SK-002", title: "B", trashed: true },
    ]);
  });

  it("refuses to change a board that does not exist or is in the Trash", async () => {
    const { storage } = await open();
    const board = await storage.boards.create();
    await storage.trash.trashBoard(board.id);
    await expect(storage.boards.update(board.id, { title: "X" })).rejects.toBeInstanceOf(
      BoardNotFoundError,
    );
    await expect(storage.boards.update("missing", { title: "X" })).rejects.toBeInstanceOf(
      BoardNotFoundError,
    );
  });
});

describe("a board's title strip (TTL-1)", () => {
  it("follows its project until it is given a variant of its own, and can go back", async () => {
    const { storage } = await open();
    const board = await storage.boards.create({ title: "Strainer", number: "SK-001" });
    expect(board.stripVariant).toBeNull();

    const own = await storage.boards.update(board.id, { stripVariant: "none" });
    expect(own).toMatchObject({ stripVariant: "none", title: "Strainer", number: "SK-001" });
    expect((await storage.boards.get(board.id))?.stripVariant).toBe("none");

    // Renaming does not touch it.
    expect((await storage.boards.update(board.id, { title: "Valve" })).stripVariant).toBe("none");

    const back = await storage.boards.update(board.id, { stripVariant: null });
    expect(back.stripVariant).toBeNull();
  });

  it("keeps the variant it has when asked for one that does not exist", async () => {
    const { storage } = await open();
    const board = await storage.boards.create();
    await storage.boards.update(board.id, { stripVariant: "minimal-with-revisions" });
    const odd = await storage.boards.update(board.id, { stripVariant: "full" as never });
    expect(odd.stripVariant).toBe("minimal-with-revisions");
  });
});

describe("moving (ORG-2, ORG-3)", () => {
  it("moves a board between a folder, a project and Unfiled, keeping title and number", async () => {
    const { storage } = await open();
    const project = await storage.projects.create({ name: "Pump Station", numberPrefix: "SK-" });
    const folder = await storage.folders.create({ projectId: project.id, name: "Sketches" });
    const board = await storage.boards.create({ title: "Inlet", number: "SK-001" });
    const kept = { title: "Inlet", number: "SK-001", draftHash: board.draftHash };

    const inFolder = await storage.boards.move(board.id, {
      projectId: project.id,
      folderId: folder.id,
    });
    expect(inFolder).toMatchObject({ ...kept, projectId: project.id, folderId: folder.id });

    const atRoot = await storage.boards.move(board.id, { projectId: project.id, folderId: null });
    expect(atRoot).toMatchObject({ ...kept, projectId: project.id, folderId: null });

    const unfiled = await storage.boards.move(board.id, {
      projectId: UNFILED_PROJECT_ID,
      folderId: null,
    });
    expect(unfiled).toMatchObject({ ...kept, projectId: UNFILED_PROJECT_ID, folderId: null });
    expect(await storage.boards.get(board.id)).toEqual(unfiled);
    expect(await storage.drafts.get(board.id)).toBeDefined();
  });

  it("moves a board into a project where its number is taken: a clash does not block", async () => {
    const { storage } = await open();
    const project = await storage.projects.create({ name: "P", numberPrefix: "SK-" });
    await storage.boards.create({ projectId: project.id, number: "SK-001" });
    const board = await storage.boards.create({ number: "SK-001" });
    const moved = await storage.boards.move(board.id, { projectId: project.id, folderId: null });
    expect(moved).toMatchObject({ projectId: project.id, number: "SK-001" });
    expect(await storage.boards.numbersInProject(project.id)).toHaveLength(2);
  });

  it("refuses a move to a place that does not exist or is in the Trash, and changes nothing", async () => {
    const { storage, db } = await open();
    const project = await storage.projects.create({ name: "P" });
    const other = await storage.projects.create({ name: "Q" });
    const folder = await storage.folders.create({ projectId: project.id, name: "F" });
    const trashed = await storage.folders.create({ projectId: project.id, name: "Gone" });
    await storage.trash.trashFolder(trashed.id);
    const board = await storage.boards.create();
    const before = await snapshot(db);

    const attempts = [
      { projectId: "missing", folderId: null },
      { projectId: project.id, folderId: "missing" },
      { projectId: project.id, folderId: trashed.id },
      { projectId: other.id, folderId: folder.id },
    ];
    for (const place of attempts) {
      await expect(storage.boards.move(board.id, place)).rejects.toThrow();
    }
    await expect(
      storage.boards.move("missing", { projectId: project.id, folderId: null }),
    ).rejects.toBeInstanceOf(BoardNotFoundError);
    expect(await snapshot(db)).toEqual(before);
  });

  it("moves a folder with everything in it to another project", async () => {
    const { storage } = await open();
    const from = await storage.projects.create({ name: "From" });
    const to = await storage.projects.create({ name: "To" });
    const target = await storage.folders.create({ projectId: to.id, name: "Target" });
    const a = await storage.folders.create({ projectId: from.id, name: "A" });
    const b = await storage.folders.create({ projectId: from.id, parentId: a.id, name: "B" });
    const c = await storage.folders.create({ projectId: from.id, parentId: b.id, name: "C" });
    const stays = await storage.folders.create({ projectId: from.id, name: "Stays" });
    const inA = await storage.boards.create({ projectId: from.id, folderId: a.id, title: "in A" });
    const inC = await storage.boards.create({
      projectId: from.id,
      folderId: c.id,
      title: "in C",
      number: "SK-001",
    });
    const atRoot = await storage.boards.create({ projectId: from.id, title: "at root" });

    const moved = await storage.folders.move(a.id, { projectId: to.id, folderId: target.id });
    expect(moved).toMatchObject({ projectId: to.id, parentId: target.id, name: "A" });

    expect(await storage.folders.get(b.id)).toMatchObject({ projectId: to.id, parentId: a.id });
    expect(await storage.folders.get(c.id)).toMatchObject({ projectId: to.id, parentId: b.id });
    expect(await storage.boards.get(inA.id)).toMatchObject({ projectId: to.id, folderId: a.id });
    expect(await storage.boards.get(inC.id)).toMatchObject({
      projectId: to.id,
      folderId: c.id,
      title: "in C",
      number: "SK-001",
    });
    // What was beside the folder stays where it was.
    expect(await storage.folders.get(stays.id)).toMatchObject({ projectId: from.id });
    expect(await storage.boards.get(atRoot.id)).toMatchObject({ projectId: from.id });
  });

  it("moves a folder inside its own project without touching what is in it", async () => {
    const { storage } = await open();
    const project = await storage.projects.create({ name: "P" });
    const a = await storage.folders.create({ projectId: project.id, name: "A" });
    const b = await storage.folders.create({ projectId: project.id, name: "B" });
    const board = await storage.boards.create({ projectId: project.id, folderId: a.id });
    const boardBefore = await storage.boards.get(board.id);

    await storage.folders.move(a.id, { projectId: project.id, folderId: b.id });
    expect(await storage.folders.get(a.id)).toMatchObject({ parentId: b.id });
    expect(await storage.boards.get(board.id)).toEqual(boardBefore);
    await storage.folders.move(a.id, { projectId: project.id, folderId: null });
    expect(await storage.folders.get(a.id)).toMatchObject({ parentId: null });
  });

  it("does not let a folder go into itself or below itself", async () => {
    const { storage, db } = await open();
    const project = await storage.projects.create({ name: "P" });
    const a = await storage.folders.create({ projectId: project.id, name: "A" });
    const b = await storage.folders.create({ projectId: project.id, parentId: a.id, name: "B" });
    const before = await snapshot(db);
    await expect(
      storage.folders.move(a.id, { projectId: project.id, folderId: a.id }),
    ).rejects.toBeInstanceOf(InvalidMoveError);
    await expect(
      storage.folders.move(a.id, { projectId: project.id, folderId: b.id }),
    ).rejects.toBeInstanceOf(InvalidMoveError);
    expect(await snapshot(db)).toEqual(before);
  });

  it("a forced failure while moving a folder to another project leaves everything where it was", async () => {
    const { storage, db } = await open();
    const from = await storage.projects.create({ name: "From" });
    const to = await storage.projects.create({ name: "To" });
    const a = await storage.folders.create({ projectId: from.id, name: "A" });
    const b = await storage.folders.create({ projectId: from.id, parentId: a.id, name: "B" });
    await storage.boards.create({ projectId: from.id, folderId: b.id });
    const before = await snapshot(db);

    // The boards are the last records the move writes. Make exactly that write fail.
    const restore = failWritesTo(db.boards, "updating");
    await expect(storage.folders.move(a.id, { projectId: to.id, folderId: null })).rejects.toThrow(
      "forced failure",
    );
    restore();
    expect(await snapshot(db)).toEqual(before);
  });
});

describe("opening a drawing as a new board (EXP-5)", () => {
  it("creates a board in Unfiled with the drawing, its images and its search text, and no number", async () => {
    const { storage, db } = await open();
    await storage.settings.set("lastStyle", "hand-drawn");
    const board = await storage.boards.importScene({
      title: "Pump room",
      elements: [rectangle("r"), label("t", "Pump P-101"), image("i", "abc123")],
      appState: { viewBackgroundColor: "#fdf6e3" },
      files: [fileWithId("abc123", [1, 2, 3]), fileWithId("not-used", [9])],
    });
    expect(board).toMatchObject({
      projectId: UNFILED_PROJECT_ID,
      folderId: null,
      title: "Pump room",
      number: null,
      issuedHash: null,
      searchText: "pump p-101",
    });
    const draft = await storage.drafts.get(board.id);
    expect(draft?.elements.map((element) => element.id)).toEqual(["r", "t", "i"]);
    expect(draft?.fileIds).toEqual(["abc123"]);
    // The file's own background, and the drawing style used last on this device.
    expect(draft?.appState).toEqual({
      viewBackgroundColor: "#fdf6e3",
      currentItemRoughness: 1,
      currentItemFontFamily: 5,
      currentItemRoundness: "round",
    });
    // The image keeps the id the drawing refers to; a file nothing uses is not stored.
    expect((await db.blobs.toArray()).map((blob) => blob.hash)).toEqual(["abc123"]);
    expect((await storage.blobs.get("abc123"))?.size).toBe(3);

    // Saving the same drawing from the canvas gives the same hash: the board is not "changed".
    const saved = await storage.drafts.save({
      boardId: board.id,
      elements: draft?.elements ?? [],
      appState: {},
      files: [],
    });
    expect((await storage.boards.get(board.id))?.draftHash).toBe(board.draftHash);
    expect(saved.missingFileIds).toEqual([]);
  });

  it("puts the board in the folder it was dropped on, and refuses a folder that is gone (TREE-10)", async () => {
    const { storage, db } = await open();
    const project = await storage.projects.create({ name: "Plant", numberPrefix: "PL-" });
    const folder = await storage.folders.create({ projectId: project.id, name: "Incoming" });
    const scene = { title: "Pump room", elements: [rectangle("r")], appState: {}, files: [] };
    const board = await storage.boards.importScene({
      ...scene,
      projectId: project.id,
      folderId: folder.id,
    });
    // Still no number or revisions: only the place differs from a drop anywhere else (EXP-5).
    expect(board).toMatchObject({
      projectId: project.id,
      folderId: folder.id,
      number: null,
      issuedHash: null,
    });

    await storage.trash.trashMany([{ kind: "folder", id: folder.id }]);
    const before = await snapshot(db);
    await expect(
      storage.boards.importScene({ ...scene, projectId: project.id, folderId: folder.id }),
    ).rejects.toBeInstanceOf(ItemNotFoundError);
    expect(await snapshot(db)).toEqual(before);
  });

  it("does not store an image twice when two drawings share it", async () => {
    const { storage, db } = await open();
    const scene = {
      title: "A",
      elements: [image("i", "shared")],
      appState: {},
      files: [fileWithId("shared", [1, 2, 3])],
    };
    await storage.boards.importScene(scene);
    await storage.boards.importScene({ ...scene, title: "B" });
    expect(await db.blobs.count()).toBe(1);
    expect(await db.boards.count()).toBe(2);
  });

  it("a forced failure creates nothing: no board, no draft, no image", async () => {
    const { storage, db } = await open();
    const before = await snapshot(db);
    const restore = failWritesTo(db.drafts, "creating");
    await expect(
      storage.boards.importScene({
        title: "Pump room",
        elements: [image("i", "abc123")],
        appState: {},
        files: [fileWithId("abc123", [1, 2, 3])],
      }),
    ).rejects.toThrow("forced failure");
    restore();
    expect(await snapshot(db)).toEqual(before);
  });
});

describe("saving a draft, with the Trash in the picture", () => {
  it("reports the files a draft uses that are not stored and were not supplied", async () => {
    const { storage } = await open();
    const board = await storage.boards.create();
    const elements = [image("a", "have"), image("b", "lack")];
    const saved = await storage.drafts.save({
      boardId: board.id,
      elements,
      appState: {},
      files: [fileWithId("have", [1])],
    });
    expect(saved.missingFileIds).toEqual(["lack"]);
    const again = await storage.drafts.save({
      boardId: board.id,
      elements,
      appState: {},
      files: [fileWithId("lack", [2])],
    });
    expect(again.missingFileIds).toEqual([]);
  });

  it("still saves a board that is in the Trash, so an open window loses nothing", async () => {
    const { storage } = await open();
    const board = await storage.boards.create();
    await storage.trash.trashBoard(board.id);
    await storage.drafts.save({
      boardId: board.id,
      elements: [rectangle("drawn-after-deleting")],
      appState: {},
      files: [],
    });
    const [entry] = await storage.trash.list();
    await storage.trash.restore(entry?.id ?? "");
    expect((await storage.drafts.get(board.id))?.elements.map((element) => element.id)).toEqual([
      "drawn-after-deleting",
    ]);
  });
});
