import "fake-indexeddb/auto";
import { afterEach, describe, expect, it } from "vitest";
import { TRASH_RETENTION_MS } from "@/core/limits";
import type { TrashRecord } from "@/core/model";
import { UNFILED_PROJECT_ID } from "@/core/model";
import { BuiltInProjectError, ItemNotFoundError, UnsupportedTrashKindError } from "./errors";
import type { TestStorage } from "./testSupport";
import {
  failWritesTo,
  fileWithId,
  image,
  openTestStorage,
  rectangle,
  revisionRow,
  snapshot,
} from "./testSupport";

const DAY = 24 * 60 * 60 * 1_000;

const opened: TestStorage[] = [];
async function open(): Promise<TestStorage> {
  const result = await openTestStorage();
  opened.push(result);
  return result;
}
afterEach(() => {
  for (const { storage } of opened.splice(0)) storage.close();
});

/** A project with folders three deep and boards at several levels. */
async function pumpStation({ storage }: TestStorage) {
  const project = await storage.projects.create({ name: "Pump Station", numberPrefix: "SK-" });
  const sketches = await storage.folders.create({ projectId: project.id, name: "Sketches" });
  const piping = await storage.folders.create({
    projectId: project.id,
    parentId: sketches.id,
    name: "Piping",
  });
  const details = await storage.folders.create({
    projectId: project.id,
    parentId: piping.id,
    name: "Details",
  });
  const other = await storage.folders.create({ projectId: project.id, name: "Calcs" });
  const inlet = await storage.boards.create({
    projectId: project.id,
    folderId: sketches.id,
    title: "Inlet",
    number: "SK-001",
  });
  const flange = await storage.boards.create({
    projectId: project.id,
    folderId: details.id,
    title: "Flange",
    number: "SK-002",
  });
  const overview = await storage.boards.create({ projectId: project.id, title: "Overview" });
  const sums = await storage.boards.create({
    projectId: project.id,
    folderId: other.id,
    title: "Sums",
  });
  return { project, sketches, piping, details, other, inlet, flange, overview, sums };
}

describe("deleting moves things to the Trash (TRASH-1)", () => {
  it("a deleted board disappears from every normal query and is listed in the Trash", async () => {
    const test = await open();
    const { storage, db } = test;
    const { inlet, sketches, project } = await pumpStation(test);

    const entry = await storage.trash.trashBoard(inlet.id);
    expect(entry).toMatchObject({
      kind: "board",
      targetId: inlet.id,
      label: "SK-001 Inlet",
      origin: { projectId: project.id, parentId: sketches.id, path: "Pump Station / Sketches" },
      members: { projectIds: [], folderIds: [], boardIds: [inlet.id] },
    });
    expect(entry.expiresAt - entry.trashedAt).toBe(TRASH_RETENTION_MS);

    expect(await storage.boards.get(inlet.id)).toBeUndefined();
    expect((await storage.boards.listAll()).map((board) => board.id)).not.toContain(inlet.id);
    expect((await storage.boards.listRecent()).map((board) => board.id)).not.toContain(inlet.id);
    expect(await storage.trash.count()).toBe(1);
    expect(await storage.trash.list()).toEqual([entry]);
    // Nothing was destroyed: the board and its draft are still stored.
    expect(await db.boards.get(inlet.id)).toMatchObject({ trashedAt: entry.trashedAt });
    expect(await db.drafts.get(inlet.id)).toBeDefined();
  });

  it("a deleted folder takes every folder and board in it along, as one entry", async () => {
    const test = await open();
    const { storage } = test;
    const { sketches, piping, details, other, inlet, flange, overview, sums, project } =
      await pumpStation(test);

    const entry = await storage.trash.trashFolder(sketches.id);
    expect(entry).toMatchObject({
      kind: "folder",
      targetId: sketches.id,
      label: "Sketches",
      origin: { projectId: project.id, parentId: null, path: "Pump Station" },
    });
    expect([...entry.members.folderIds].sort()).toEqual(
      [sketches.id, piping.id, details.id].sort(),
    );
    expect([...entry.members.boardIds].sort()).toEqual([inlet.id, flange.id].sort());

    expect((await storage.folders.listAll()).map((folder) => folder.id)).toEqual([other.id]);
    expect((await storage.boards.listAll()).map((board) => board.id).sort()).toEqual(
      [overview.id, sums.id].sort(),
    );
    expect(await storage.trash.count()).toBe(1);
  });

  it("a deleted project takes its folders and boards along, as one entry", async () => {
    const test = await open();
    const { storage } = test;
    const { project } = await pumpStation(test);
    const elsewhere = await storage.boards.create({ title: "Unfiled sketch" });

    const entry = await storage.trash.trashProject(project.id);
    expect(entry).toMatchObject({ kind: "project", targetId: project.id, label: "Pump Station" });
    expect(entry.members.projectIds).toEqual([project.id]);
    expect(entry.members.folderIds).toHaveLength(4);
    expect(entry.members.boardIds).toHaveLength(4);

    expect((await storage.projects.list()).map((item) => item.id)).toEqual([UNFILED_PROJECT_ID]);
    expect(await storage.folders.listAll()).toEqual([]);
    expect((await storage.boards.listAll()).map((board) => board.id)).toEqual([elsewhere.id]);
    expect(await storage.trash.count()).toBe(1);
  });

  it("the built-in Unfiled project cannot be deleted (ORG-4)", async () => {
    const { storage } = await open();
    await expect(storage.trash.trashProject(UNFILED_PROJECT_ID)).rejects.toBeInstanceOf(
      BuiltInProjectError,
    );
    expect(await storage.projects.get(UNFILED_PROJECT_ID)).toMatchObject({ trashedAt: null });
    expect(await storage.trash.count()).toBe(0);
  });

  it("refuses to delete what does not exist or is in the Trash already", async () => {
    const test = await open();
    const { storage } = test;
    const { inlet, sketches, project } = await pumpStation(test);
    await storage.trash.trashFolder(sketches.id);
    await expect(storage.trash.trashBoard(inlet.id)).rejects.toThrow();
    await expect(storage.trash.trashFolder(sketches.id)).rejects.toBeInstanceOf(ItemNotFoundError);
    await expect(storage.trash.trashFolder("missing")).rejects.toBeInstanceOf(ItemNotFoundError);
    await storage.trash.trashProject(project.id);
    await expect(storage.trash.trashProject(project.id)).rejects.toBeInstanceOf(ItemNotFoundError);
    expect(await storage.trash.count()).toBe(2);
  });

  it("a forced failure while deleting a folder leaves everything as it was", async () => {
    const test = await open();
    const { storage, db } = test;
    const { sketches } = await pumpStation(test);
    const before = await snapshot(db);

    // The Trash entry is the last write. Make exactly that write fail.
    const restore = failWritesTo(db.trash, "creating");
    await expect(storage.trash.trashFolder(sketches.id)).rejects.toThrow("forced failure");
    restore();
    expect(await snapshot(db)).toEqual(before);
  });

  it("a forced failure while deleting a project leaves everything as it was", async () => {
    const test = await open();
    const { storage, db } = test;
    const { project } = await pumpStation(test);
    const before = await snapshot(db);
    const restore = failWritesTo(db.boards, "updating");
    await expect(storage.trash.trashProject(project.id)).rejects.toThrow("forced failure");
    restore();
    expect(await snapshot(db)).toEqual(before);
  });
});

describe("restoring (TRASH-1)", () => {
  it("puts a board back where it was, unchanged", async () => {
    const test = await open();
    const { storage } = test;
    const { inlet } = await pumpStation(test);
    const before = await storage.boards.get(inlet.id);

    const entry = await storage.trash.trashBoard(inlet.id);
    const result = await storage.trash.restore(entry.id);
    expect(result).toMatchObject({
      projectId: inlet.projectId,
      parentId: inlet.folderId,
      movedToUnfiled: false,
    });
    expect(await storage.boards.get(inlet.id)).toEqual(before);
    expect(await storage.trash.count()).toBe(0);
  });

  it("brings back the whole subtree of a deleted folder, exactly as it was", async () => {
    const test = await open();
    const { storage, db } = test;
    const { sketches } = await pumpStation(test);
    const before = await snapshot(db);

    const entry = await storage.trash.trashFolder(sketches.id);
    await storage.trash.restore(entry.id);
    expect(await snapshot(db)).toEqual(before);
  });

  it("brings back a deleted project with its folders and boards, exactly as it was", async () => {
    const test = await open();
    const { storage, db } = test;
    const { project } = await pumpStation(test);
    const before = await snapshot(db);

    const entry = await storage.trash.trashProject(project.id);
    const result = await storage.trash.restore(entry.id);
    expect(result).toMatchObject({ projectId: project.id, movedToUnfiled: false });
    expect(await snapshot(db)).toEqual(before);
  });

  it("leaves what was deleted from a folder earlier in the Trash when the folder comes back", async () => {
    const test = await open();
    const { storage } = test;
    const { sketches, inlet, flange } = await pumpStation(test);

    const boardEntry = await storage.trash.trashBoard(inlet.id);
    const folderEntry = await storage.trash.trashFolder(sketches.id);
    expect(folderEntry.members.boardIds).toEqual([flange.id]);

    await storage.trash.restore(folderEntry.id);
    expect(await storage.boards.get(flange.id)).toBeDefined();
    expect(await storage.boards.get(inlet.id)).toBeUndefined();
    expect((await storage.trash.list()).map((entry) => entry.id)).toEqual([boardEntry.id]);

    // And that board still goes back into its folder, now that the folder is there again.
    const result = await storage.trash.restore(boardEntry.id);
    expect(result).toMatchObject({ parentId: sketches.id, movedToUnfiled: false });
  });

  it("puts a board into Unfiled when its folder no longer exists", async () => {
    const test = await open();
    const { storage } = test;
    const { sketches, inlet } = await pumpStation(test);
    const boardEntry = await storage.trash.trashBoard(inlet.id);
    // Its folder is deleted after it, and is still in the Trash.
    await storage.trash.trashFolder(sketches.id);

    const result = await storage.trash.restore(boardEntry.id);
    expect(result).toMatchObject({
      projectId: UNFILED_PROJECT_ID,
      parentId: null,
      movedToUnfiled: true,
    });
    expect(await storage.boards.get(inlet.id)).toMatchObject({
      projectId: UNFILED_PROJECT_ID,
      folderId: null,
      title: "Inlet",
      number: "SK-001",
    });
  });

  it("puts a folder and everything in it into Unfiled when its project no longer exists", async () => {
    const test = await open();
    const { storage } = test;
    const { project, sketches, piping, details, inlet, flange } = await pumpStation(test);
    const folderEntry = await storage.trash.trashFolder(sketches.id);
    await storage.trash.trashProject(project.id);

    const result = await storage.trash.restore(folderEntry.id);
    expect(result).toMatchObject({ projectId: UNFILED_PROJECT_ID, movedToUnfiled: true });
    expect(await storage.folders.get(sketches.id)).toMatchObject({
      projectId: UNFILED_PROJECT_ID,
      parentId: null,
      trashedAt: null,
    });
    // The inside keeps its shape.
    expect(await storage.folders.get(piping.id)).toMatchObject({
      projectId: UNFILED_PROJECT_ID,
      parentId: sketches.id,
      trashedAt: null,
    });
    expect(await storage.folders.get(details.id)).toMatchObject({
      projectId: UNFILED_PROJECT_ID,
      parentId: piping.id,
    });
    expect(await storage.boards.get(inlet.id)).toMatchObject({
      projectId: UNFILED_PROJECT_ID,
      folderId: sketches.id,
    });
    expect(await storage.boards.get(flange.id)).toMatchObject({
      projectId: UNFILED_PROJECT_ID,
      folderId: details.id,
    });
  });

  it("follows a folder that was moved to another project while the board was in the Trash", async () => {
    const test = await open();
    const { storage } = test;
    const { sketches, inlet } = await pumpStation(test);
    const elsewhere = await storage.projects.create({ name: "Elsewhere" });
    const entry = await storage.trash.trashBoard(inlet.id);
    await storage.folders.move(sketches.id, { projectId: elsewhere.id, folderId: null });

    await storage.trash.restore(entry.id);
    expect(await storage.boards.get(inlet.id)).toMatchObject({
      projectId: elsewhere.id,
      folderId: sketches.id,
    });
  });

  it("a forced failure while restoring leaves the Trash and the tree as they were", async () => {
    const test = await open();
    const { storage, db } = test;
    const { sketches } = await pumpStation(test);
    const entry = await storage.trash.trashFolder(sketches.id);
    const before = await snapshot(db);

    const restore = failWritesTo(db.trash, "deleting");
    await expect(storage.trash.restore(entry.id)).rejects.toThrow("forced failure");
    restore();
    expect(await snapshot(db)).toEqual(before);
  });

  it("refuses an entry that is not there", async () => {
    const { storage } = await open();
    await expect(storage.trash.restore("missing")).rejects.toBeInstanceOf(ItemNotFoundError);
  });
});

describe("permanent deletion happens only by emptying the Trash or by expiry (TRASH-2)", () => {
  it("Empty Trash removes the boards, their drafts, the folders and the project for good", async () => {
    const test = await open();
    const { storage, db } = test;
    const { project, overview } = await pumpStation(test);
    const kept = await storage.boards.create({ title: "Kept" });
    await storage.trash.trashBoard(overview.id);
    await storage.trash.trashProject(project.id);

    const result = await storage.trash.empty();
    expect(result).toMatchObject({ entries: 2, boards: 4, folders: 4, projects: 1 });
    expect(await db.trash.count()).toBe(0);
    expect((await db.boards.toArray()).map((board) => board.id)).toEqual([kept.id]);
    expect((await db.drafts.toArray()).map((draft) => draft.boardId)).toEqual([kept.id]);
    expect(await db.folders.count()).toBe(0);
    expect((await db.projects.toArray()).map((item) => item.id)).toEqual([UNFILED_PROJECT_ID]);
  });

  it("expiry removes only items older than 30 days", async () => {
    const test = await open();
    const { storage, db, clock } = test;
    const start = clock.time;
    const old = await storage.boards.create({ title: "Old" });
    const recent = await storage.boards.create({ title: "Recent" });
    const live = await storage.boards.create({ title: "Live" });

    const oldEntry = await storage.trash.trashBoard(old.id);
    clock.time = start + 10 * DAY;
    const recentEntry = await storage.trash.trashBoard(recent.id);

    // 29 days after the first deletion: nothing has expired.
    clock.time = start + 29 * DAY;
    expect(await storage.trash.purgeExpired()).toMatchObject({ entries: 0, boards: 0 });
    expect(await db.trash.count()).toBe(2);

    // Just short of its 30 days.
    clock.time = oldEntry.expiresAt - 5;
    expect((await storage.trash.purgeExpired()).entries).toBe(0);

    // 30 days after the first deletion: that one goes, the one deleted 10 days later stays.
    clock.time = oldEntry.expiresAt;
    expect(await storage.trash.purgeExpired()).toMatchObject({ entries: 1, boards: 1 });
    expect((await db.trash.toArray()).map((entry) => entry.id)).toEqual([recentEntry.id]);
    expect(await db.boards.get(old.id)).toBeUndefined();
    expect(await db.drafts.get(old.id)).toBeUndefined();
    expect(await db.boards.get(recent.id)).toBeDefined();
    expect(await storage.boards.get(live.id)).toBeDefined();

    clock.time = recentEntry.expiresAt + DAY;
    expect((await storage.trash.purgeExpired()).entries).toBe(1);
    expect(await db.trash.count()).toBe(0);
    expect((await db.boards.toArray()).map((board) => board.id)).toEqual([live.id]);
  });

  it("a restored item is out of reach of expiry", async () => {
    const test = await open();
    const { storage, clock } = test;
    const board = await storage.boards.create();
    const entry = await storage.trash.trashBoard(board.id);
    await storage.trash.restore(entry.id);
    clock.time = entry.expiresAt + DAY;
    expect((await storage.trash.purgeExpired()).entries).toBe(0);
    expect(await storage.boards.get(board.id)).toBeDefined();
  });

  it("never deletes a record that is not in the Trash, whatever an entry lists", async () => {
    const test = await open();
    const { storage, db } = test;
    const live = await storage.boards.create({ title: "Live" });
    const gone = await storage.boards.create({ title: "Gone" });
    const entry = await storage.trash.trashBoard(gone.id);
    // A damaged entry that also names a live board and the built-in project.
    const damaged: TrashRecord = {
      ...entry,
      members: {
        projectIds: [UNFILED_PROJECT_ID],
        folderIds: [],
        boardIds: [gone.id, live.id],
      },
    };
    await db.trash.put(damaged);

    expect(await storage.trash.empty()).toMatchObject({ entries: 1, boards: 1, projects: 0 });
    expect(await storage.boards.get(live.id)).toBeDefined();
    expect(await storage.drafts.get(live.id)).toBeDefined();
    expect(await storage.projects.get(UNFILED_PROJECT_ID)).toBeDefined();
  });

  it("a forced failure while emptying the Trash removes nothing", async () => {
    const test = await open();
    const { storage, db } = test;
    const { project } = await pumpStation(test);
    const board = await storage.boards.create();
    await storage.drafts.save({
      boardId: board.id,
      elements: [image("i", "img")],
      appState: {},
      files: [fileWithId("img", [1, 2])],
    });
    await storage.trash.trashBoard(board.id);
    await storage.trash.trashProject(project.id);
    const before = await snapshot(db);

    // The blobs are swept last. Make exactly that fail.
    const restore = failWritesTo(db.blobs, "deleting");
    await expect(storage.trash.empty()).rejects.toThrow("forced failure");
    restore();
    expect(await snapshot(db)).toEqual(before);
  });
});

describe("entries this version does not know", () => {
  const future = (id: string, expiresAt: number): TrashRecord => ({
    id,
    // A kind a newer version might write. (Library items were this example until Phase 11.)
    kind: "stencil",
    targetId: "stencil-1",
    label: "North arrow",
    origin: { projectId: UNFILED_PROJECT_ID, parentId: null, path: "Unfiled" },
    members: { projectIds: [], folderIds: [], boardIds: [] },
    trashedAt: 0,
    expiresAt,
  });

  it("are listed, and neither restored nor removed", async () => {
    const { storage, db, clock } = await open();
    await db.trash.add(future("t-future", 10));
    clock.time = 1_000 * DAY;

    expect((await storage.trash.list()).map((entry) => entry.label)).toEqual(["North arrow"]);
    await expect(storage.trash.restore("t-future")).rejects.toBeInstanceOf(
      UnsupportedTrashKindError,
    );
    expect((await storage.trash.purgeExpired()).entries).toBe(0);
    expect((await storage.trash.empty()).entries).toBe(0);
    expect(await db.trash.count()).toBe(1);
  });
});

describe("blob garbage collection (ARCHITECTURE §5.2)", () => {
  /** A board whose draft uses the given images. */
  async function boardWithImages({ storage }: TestStorage, title: string, fileIds: string[]) {
    const board = await storage.boards.create({ title });
    await storage.drafts.save({
      boardId: board.id,
      elements: [rectangle("r"), ...fileIds.map((id) => image(`i-${id}`, id))],
      appState: {},
      files: fileIds.map((id) => fileWithId(id, [id.length, 1, 2])),
    });
    return board;
  }
  const blobKeys = async ({ db }: TestStorage) =>
    ((await db.blobs.toCollection().primaryKeys()) as string[]).sort();

  it("Empty Trash removes the images only the deleted boards used, and keeps shared ones", async () => {
    const test = await open();
    const { storage } = test;
    const deleted = await boardWithImages(test, "Deleted", ["only-deleted", "shared"]);
    await boardWithImages(test, "Live", ["shared", "only-live"]);
    expect(await blobKeys(test)).toEqual(["only-deleted", "only-live", "shared"]);

    await storage.trash.trashBoard(deleted.id);
    // In the Trash the board still holds its images: it can be restored.
    expect((await storage.trash.purgeExpired()).blobs).toBe(0);
    expect(await blobKeys(test)).toEqual(["only-deleted", "only-live", "shared"]);

    const result = await storage.trash.empty();
    expect(result).toMatchObject({ entries: 1, boards: 1, blobs: 1 });
    expect(await blobKeys(test)).toEqual(["only-live", "shared"]);
  });

  it("never removes a blob still referenced by a draft, revision, trashed item or library item", async () => {
    const test = await open();
    const { storage, db } = test;
    await boardWithImages(test, "Live", ["in-live-draft"]);
    const trashedKept = await boardWithImages(test, "Trashed, not yet expired", [
      "in-trashed-draft",
    ]);
    const expired = await boardWithImages(test, "Expired", ["in-expired-draft", "in-revision"]);
    for (const id of ["in-revision-pdf", "in-library", "in-trash-entry", "orphan"]) {
      await db.blobs.add({
        hash: id,
        bytes: new ArrayBuffer(1),
        mimeType: "x",
        size: 1,
        createdAt: 0,
      });
    }
    // Records of later phases, in the tables that already exist for them.
    await db.revisions.add(
      revisionRow({
        id: "rev-1",
        boardId: "some-other-board",
        fileIds: ["in-revision"],
        pdfBlob: "in-revision-pdf",
      }),
    );
    // A picture that only a library item shows (Phase 11).
    await db.library.add({
      id: "lib-1",
      name: "Logo",
      elements: [{ id: "logo", type: "image", fileId: "in-library" }],
      fileIds: ["in-library"],
      createdAt: 0,
      updatedAt: 0,
      trashedAt: null,
    });
    await db.trash.add({
      id: "t-future",
      kind: "draft",
      targetId: "x",
      label: "Replaced draft",
      origin: { projectId: UNFILED_PROJECT_ID, parentId: null, path: "Unfiled" },
      members: { projectIds: [], folderIds: [], boardIds: [] },
      trashedAt: 0,
      expiresAt: Number.MAX_SAFE_INTEGER,
      // A replaced draft is kept in its entry, with the images it uses (REV-8).
      draft: { fileIds: ["in-trash-entry"] },
    } as unknown as TrashRecord);

    const expiredEntry = await storage.trash.trashBoard(expired.id);
    test.clock.time = expiredEntry.expiresAt;
    await storage.trash.trashBoard(trashedKept.id);

    const result = await storage.trash.purgeExpired();
    expect(result).toMatchObject({ entries: 1, boards: 1, blobs: 2 });
    expect(await blobKeys(test)).toEqual([
      "in-library",
      "in-live-draft",
      "in-revision",
      "in-revision-pdf",
      "in-trash-entry",
      "in-trashed-draft",
    ]);
  });

  it("removes the revisions of a board that is deleted for good, and then their binaries", async () => {
    const test = await open();
    const { storage, db } = test;
    const board = await boardWithImages(test, "Issued", ["img"]);
    await db.blobs.add({
      hash: "pdf",
      bytes: new ArrayBuffer(1),
      mimeType: "x",
      size: 1,
      createdAt: 0,
    });
    await db.revisions.add(revisionRow({ id: "rev-1", boardId: board.id, pdfBlob: "pdf" }));
    await db.revisions.add(revisionRow({ id: "rev-other", boardId: "another-board" }));

    await storage.trash.trashBoard(board.id);
    await storage.trash.empty();
    expect((await db.revisions.toArray()).map((revision) => revision.id)).toEqual(["rev-other"]);
    expect(await blobKeys(test)).toEqual([]);
  });

  it("does not run when nothing has expired", async () => {
    const test = await open();
    const { storage, db } = test;
    await db.blobs.add({
      hash: "orphan",
      bytes: new ArrayBuffer(1),
      mimeType: "x",
      size: 1,
      createdAt: 0,
    });
    expect(await storage.trash.purgeExpired()).toEqual({
      entries: 0,
      boards: 0,
      folders: 0,
      projects: 0,
      blobs: 0,
    });
    expect(await blobKeys(test)).toEqual(["orphan"]);
    // Emptying the Trash always sweeps, even when the Trash holds nothing.
    expect((await storage.trash.empty()).blobs).toBe(1);
    expect(await blobKeys(test)).toEqual([]);
  });
});
