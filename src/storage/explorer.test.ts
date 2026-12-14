import "fake-indexeddb/auto";
import { afterEach, describe, expect, it } from "vitest";
import { UNFILED_PROJECT_ID } from "@/core/model";
import {
  BoardNotFoundError,
  BuiltInProjectError,
  InvalidMoveError,
  ItemNotFoundError,
  NameTakenError,
} from "./errors";
import type { TestStorage } from "./testSupport";
import {
  failWritesTo,
  fileWithId,
  image,
  label,
  openTestStorage,
  revisionRow,
  snapshot,
} from "./testSupport";

/**
 * The Explorer's changes to many items at once (TREE-4, TREE-5, TREE-13, REDESIGN.md §6.3):
 * each is one transaction, checked again against the data as it is then, and undone by a real
 * inverse.
 */

const opened: TestStorage[] = [];
async function open(): Promise<TestStorage> {
  const result = await openTestStorage();
  opened.push(result);
  return result;
}
afterEach(() => {
  for (const { storage } of opened.splice(0)) storage.close();
});

/** Two projects with folders and numbered boards, and a third to move into. */
async function plant(test: TestStorage) {
  const { storage } = test;
  const pump = await storage.projects.create({ name: "Pump", numberPrefix: "PS-" });
  const tank = await storage.projects.create({ name: "Tank", numberPrefix: "TK-" });
  const yard = await storage.projects.create({ name: "Yard", numberPrefix: "PS-" });
  const piping = await storage.folders.create({ projectId: pump.id, name: "Piping" });
  const details = await storage.folders.create({
    projectId: pump.id,
    parentId: piping.id,
    name: "Details",
  });
  const valves = await storage.folders.create({ projectId: tank.id, name: "Valves" });
  const target = await storage.folders.create({ projectId: yard.id, name: "Incoming" });
  const b1 = await storage.boards.create({ projectId: pump.id, title: "Inlet", number: "PS-001" });
  const b2 = await storage.boards.create({
    projectId: pump.id,
    folderId: piping.id,
    title: "Outlet",
    number: "PS-002",
  });
  const b3 = await storage.boards.create({ projectId: tank.id, title: "Shell", number: "TK-001" });
  const inside = await storage.boards.create({
    projectId: pump.id,
    folderId: details.id,
    title: "Flange",
    number: "PS-003",
  });
  const taken = await storage.boards.create({
    projectId: yard.id,
    title: "Gate",
    number: "PS-001",
  });
  return { pump, tank, yard, piping, details, valves, target, b1, b2, b3, inside, taken };
}

const placeOf = async (test: TestStorage, table: "boards" | "folders", id: string) => {
  const record = await test.db[table].get(id);
  if (!record) return undefined;
  return "folderId" in record
    ? { projectId: record.projectId, at: record.folderId }
    : { projectId: record.projectId, at: record.parentId };
};

describe("moving many items (TREE-4)", () => {
  it("moves 3 boards and 2 folders across projects in one go, numbers and revisions unchanged", async () => {
    const test = await open();
    const { storage, db } = test;
    const t = await plant(test);
    await db.revisions.add(revisionRow({ id: "rev-1", boardId: t.b1.id, label: "A" }));
    const revisionsBefore = await db.revisions.toArray();

    const result = await storage.organise.move(
      [
        { kind: "board", id: t.b1.id },
        { kind: "board", id: t.b2.id },
        { kind: "board", id: t.b3.id },
        { kind: "folder", id: t.piping.id },
        { kind: "folder", id: t.valves.id },
      ],
      { projectId: t.yard.id, folderId: t.target.id },
    );

    // b2 sits in Piping, which moves too: it goes along inside it, once.
    expect(result.previous.map((item) => item.id).sort()).toEqual(
      [t.piping.id, t.valves.id, t.b1.id, t.b3.id].sort(),
    );
    for (const id of [t.b1.id, t.b3.id]) {
      expect(await placeOf(test, "boards", id)).toEqual({ projectId: t.yard.id, at: t.target.id });
    }
    for (const id of [t.piping.id, t.valves.id]) {
      expect(await placeOf(test, "folders", id)).toEqual({ projectId: t.yard.id, at: t.target.id });
    }
    // What is inside a moved folder keeps its place in it and follows it into the project.
    expect(await placeOf(test, "boards", t.b2.id)).toEqual({
      projectId: t.yard.id,
      at: t.piping.id,
    });
    expect(await placeOf(test, "folders", t.details.id)).toEqual({
      projectId: t.yard.id,
      at: t.piping.id,
    });
    expect(await placeOf(test, "boards", t.inside.id)).toEqual({
      projectId: t.yard.id,
      at: t.details.id,
    });

    // Numbers and history travel unchanged (ORG-3); a taken number warns.
    const numbers = (await db.boards.toArray()).map((board) => board.number).sort();
    expect(numbers).toEqual(["PS-001", "PS-001", "PS-002", "PS-003", "TK-001"]);
    expect(await db.revisions.toArray()).toEqual(revisionsBefore);
    expect(result.clashingNumbers).toEqual(["PS-001"]);
  });

  it("a failure half-way leaves everything where it was", async () => {
    const test = await open();
    const t = await plant(test);
    const before = await snapshot(test.db);
    // The folders are written first; the boards' write then fails.
    const restore = failWritesTo(test.db.boards, "updating");
    await expect(
      test.storage.organise.move(
        [
          { kind: "folder", id: t.valves.id },
          { kind: "board", id: t.b1.id },
          { kind: "board", id: t.b3.id },
        ],
        { projectId: t.yard.id, folderId: null },
      ),
    ).rejects.toThrow("forced failure");
    restore();
    expect(await snapshot(test.db)).toEqual(before);
  });

  it("refuses a destination that was trashed in another window, and changes nothing", async () => {
    const test = await open();
    const t = await plant(test);
    // "Another window": the same databases, opened again.
    const other = await openTestStorage(test.namePrefix);
    opened.push(other);
    await other.storage.trash.trashFolder(t.target.id);
    const before = await snapshot(test.db);
    await expect(
      test.storage.organise.move([{ kind: "board", id: t.b1.id }], {
        projectId: t.yard.id,
        folderId: t.target.id,
      }),
    ).rejects.toBeInstanceOf(ItemNotFoundError);
    expect(await snapshot(test.db)).toEqual(before);

    // An item trashed meanwhile is refused too.
    await other.storage.trash.trashBoard(t.b3.id);
    const later = await snapshot(test.db);
    await expect(
      test.storage.organise.move(
        [
          { kind: "board", id: t.b1.id },
          { kind: "board", id: t.b3.id },
        ],
        { projectId: t.yard.id, folderId: null },
      ),
    ).rejects.toBeInstanceOf(BoardNotFoundError);
    expect(await snapshot(test.db)).toEqual(later);
  });

  it("refuses a folder into itself or below itself, a project, and a folder name taken there", async () => {
    const test = await open();
    const t = await plant(test);
    const before = await snapshot(test.db);
    await expect(
      test.storage.organise.move([{ kind: "folder", id: t.piping.id }], {
        projectId: t.pump.id,
        folderId: t.details.id,
      }),
    ).rejects.toBeInstanceOf(InvalidMoveError);
    await expect(
      test.storage.organise.move([{ kind: "project", id: t.pump.id }], {
        projectId: t.yard.id,
        folderId: null,
      }),
    ).rejects.toBeInstanceOf(InvalidMoveError);
    await test.storage.folders.create({ projectId: t.yard.id, name: "VALVES" });
    const withTwin = await snapshot(test.db);
    await expect(
      test.storage.organise.move([{ kind: "folder", id: t.valves.id }], {
        projectId: t.yard.id,
        folderId: null,
      }),
    ).rejects.toBeInstanceOf(NameTakenError);
    expect((await snapshot(test.db)).folders).toEqual(withTwin.folders);
    expect(before.boards).toEqual(withTwin.boards);
  });

  it("undo puts every item back exactly where it was", async () => {
    const test = await open();
    const t = await plant(test);
    const places = async () => ({
      boards: (await test.db.boards.toArray()).map((b) => [
        b.id,
        b.projectId,
        b.folderId,
        b.number,
      ]),
      folders: (await test.db.folders.toArray()).map((f) => [
        f.id,
        f.projectId,
        f.parentId,
        f.name,
      ]),
    });
    const before = await places();
    const result = await test.storage.organise.move(
      [
        { kind: "board", id: t.b1.id },
        { kind: "board", id: t.b3.id },
        { kind: "folder", id: t.piping.id },
      ],
      { projectId: t.yard.id, folderId: t.target.id },
    );
    expect(await places()).not.toEqual(before);
    await test.storage.organise.putBack(result.previous);
    expect(await places()).toEqual(before);
  });
});

describe("moving many to the Trash (TREE-5)", () => {
  it("trashes two folders in one transaction, and restores both", async () => {
    const test = await open();
    const t = await plant(test);
    const before = await snapshot(test.db);
    const entries = await test.storage.trash.trashMany([
      { kind: "folder", id: t.piping.id },
      { kind: "folder", id: t.valves.id },
    ]);
    expect(entries.map((entry) => entry.label)).toEqual(["Piping", "Valves"]);
    expect([...(entries[0]?.members.boardIds ?? [])].sort()).toEqual([t.b2.id, t.inside.id].sort());
    expect((await test.storage.trash.list()).length).toBe(2);
    expect((await test.storage.folders.listAll()).map((f) => f.name).sort()).toEqual(["Incoming"]);

    const restored = await test.storage.trash.restoreMany(
      entries.map((entry) => entry.id).reverse(),
    );
    expect(restored.map((result) => result.movedToUnfiled)).toEqual([false, false]);
    const after = await snapshot(test.db);
    expect(after.folders).toEqual(before.folders);
    expect(after.boards).toEqual(before.boards);
    expect(after.trash).toEqual([]);
  });

  it("changes nothing when one of the items is gone already", async () => {
    const test = await open();
    const t = await plant(test);
    await test.storage.trash.trashBoard(t.b3.id);
    const before = await snapshot(test.db);
    await expect(
      test.storage.trash.trashMany([
        { kind: "folder", id: t.piping.id },
        { kind: "board", id: t.b3.id },
      ]),
    ).rejects.toBeInstanceOf(BoardNotFoundError);
    await expect(
      test.storage.trash.trashMany([{ kind: "project", id: UNFILED_PROJECT_ID }]),
    ).rejects.toBeInstanceOf(BuiltInProjectError);
    expect(await snapshot(test.db)).toEqual(before);
  });
});

describe("folder names in one place (REDESIGN.md §6.3)", () => {
  it("refuses a second folder of the same name, without regard to case, on create and rename", async () => {
    const { storage } = await open();
    const project = await storage.projects.create({ name: "P" });
    const a = await storage.folders.create({ projectId: project.id, name: "Area 1" });
    await expect(
      storage.folders.create({ projectId: project.id, name: " area 1 " }),
    ).rejects.toBeInstanceOf(NameTakenError);
    // Another place may have it; so may the Trash.
    await storage.folders.create({ projectId: project.id, parentId: a.id, name: "Area 1" });
    const b = await storage.folders.create({ projectId: project.id, name: "Area 2" });
    await expect(storage.folders.rename(b.id, "AREA 1")).rejects.toBeInstanceOf(NameTakenError);
    // Its own name, in another case, is fine.
    expect((await storage.folders.rename(a.id, "AREA 1")).name).toBe("AREA 1");
    await storage.trash.trashFolder(b.id);
    await storage.folders.create({ projectId: project.id, name: "Area 2" });
    await expect(
      storage.folders.move(b.id, { projectId: project.id, folderId: null }),
    ).rejects.toBeInstanceOf(ItemNotFoundError);
  });
});

describe("duplicate a board (TREE-13)", () => {
  it("copies the draft and its pictures into a new board beside it, with the next free number", async () => {
    const test = await open();
    const { storage, db } = test;
    const project = await storage.projects.create({ name: "P", numberPrefix: "SK-" });
    const folder = await storage.folders.create({ projectId: project.id, name: "F" });
    const original = await storage.boards.create({
      projectId: project.id,
      folderId: folder.id,
      title: "Pump skid",
      number: "SK-004",
    });
    await storage.boards.update(original.id, { stripVariant: "none" });
    await storage.drafts.save({
      boardId: original.id,
      elements: [label("t", "Valve V-12"), image("i", "pic")],
      appState: { viewBackgroundColor: "#fafafa" },
      files: [fileWithId("pic", [1, 2, 3])],
    });
    await db.revisions.add(revisionRow({ id: "rev", boardId: original.id }));
    const source = await storage.boards.get(original.id);
    await storage.backup.recordFullBackup(test.clock.time);

    const copy = await storage.boards.duplicate(original.id);
    expect(copy).toMatchObject({
      projectId: project.id,
      folderId: folder.id,
      title: "Pump skid (copy)",
      number: "SK-005",
      stripVariant: "none",
      issuedHash: null,
      draftHash: source?.draftHash,
      searchText: source?.searchText,
    });
    const draft = await storage.drafts.get(copy.id);
    expect(draft?.elements).toEqual((await storage.drafts.get(original.id))?.elements);
    expect(draft?.fileIds).toEqual(["pic"]);
    expect(draft?.appState.viewBackgroundColor).toBe("#fafafa");
    expect(await storage.revisions.listByBoard(copy.id)).toEqual([]);
    // It is work: the backup status and the mirror hear of it.
    expect((await storage.backup.report()).status.kind).toBe("changes");

    // A board without a number gets none; a long title is kept within the limit.
    const plain = await storage.boards.create({ title: "x".repeat(120) });
    const plainCopy = await storage.boards.duplicate(plain.id);
    expect(plainCopy.number).toBeNull();
    expect(plainCopy.title).toHaveLength(120);
    expect(plainCopy.title.endsWith(" (copy)")).toBe(true);
  });
});

describe("latest revision labels (TREE-1)", () => {
  it("gives each board's latest live revision", async () => {
    const test = await open();
    const board = await test.storage.boards.create({ title: "B" });
    await test.db.revisions.bulkAdd([
      revisionRow({ id: "a", boardId: board.id, seq: 1, label: "A" }),
      revisionRow({ id: "b", boardId: board.id, seq: 2, label: "B" }),
      revisionRow({ id: "c", boardId: board.id, seq: 3, label: "C", trashedAt: 5 }),
    ]);
    expect(await test.storage.revisions.latestLabels()).toEqual(new Map([[board.id, "B"]]));
  });

  it("gives each board's latest live revision with its date of issue (UI-18)", async () => {
    const test = await open();
    const board = await test.storage.boards.create({ title: "B" });
    const other = await test.storage.boards.create({ title: "Never issued" });
    await test.db.revisions.bulkAdd([
      revisionRow({ id: "a", boardId: board.id, seq: 1, label: "A", date: "2026-11-02" }),
      revisionRow({ id: "b", boardId: board.id, seq: 2, label: "B", date: "2026-12-01" }),
      revisionRow({ id: "c", boardId: board.id, seq: 3, label: "C", trashedAt: 5 }),
    ]);
    const issues = await test.storage.revisions.latestIssues();
    expect(issues).toEqual(new Map([[board.id, { label: "B", date: "2026-12-01" }]]));
    expect(issues.has(other.id)).toBe(false);
  });
});
