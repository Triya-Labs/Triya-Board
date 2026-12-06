import "fake-indexeddb/auto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { storageGate } from "./storageGate";
import type { TestStorage } from "./testSupport";
import { label, openTestStorage, rectangle } from "./testSupport";

const opened: TestStorage[] = [];
async function open(): Promise<TestStorage> {
  const test = await openTestStorage();
  opened.push(test);
  return test;
}
afterEach(() => {
  for (const test of opened.splice(0)) test.storage.close();
  vi.unstubAllGlobals();
});

describe("backup bookkeeping (STO-3)", () => {
  it("is 'never' on a first launch, and notes the first change", async () => {
    const { storage, clock } = await open();
    const board = await storage.boards.createFirstBoardOnFirstRun();
    if (!board) throw new Error("the first board is made");
    await storage.boards.markOpened(board.id);
    expect((await storage.backup.report()).status).toEqual({ kind: "never" });

    clock.time = 5_000;
    await storage.drafts.save({
      boardId: board.id,
      elements: [rectangle("r")],
      appState: {},
      files: [],
    });
    const after = await storage.backup.report();
    expect(after.status).toMatchObject({ kind: "changes", lastBackupAt: null });
    const since = after.status.kind === "changes" ? after.status.changedSince : 0;
    expect(since).toBeGreaterThanOrEqual(5_000);

    // A later change does not move the oldest.
    clock.time = 9_000;
    await storage.boards.rename(board.id, "Renamed");
    expect((await storage.backup.report()).status).toMatchObject({ changedSince: since });
  });

  it("is backed up after a full backup, and changed again after the next edit", async () => {
    const { storage, clock } = await open();
    const board = await storage.boards.create({ title: "B" });
    clock.time = 10_000;
    const report = await storage.backup.recordFullBackup(9_999);
    expect(report.status).toEqual({ kind: "backed-up", lastBackupAt: 9_999 });

    clock.time = 20_000;
    await storage.drafts.save({
      boardId: board.id,
      elements: [label("t", "x")],
      appState: {},
      files: [],
    });
    expect((await storage.backup.report()).status).toMatchObject({
      kind: "changes",
      lastBackupAt: 9_999,
    });
  });

  it("keeps a change made while the backup was being read", async () => {
    const { storage, clock } = await open();
    const board = await storage.boards.create({ title: "B" });
    await storage.backup.recordFullBackup(1);
    clock.time = 50_000;
    await storage.boards.rename(board.id, "During");
    const report = await storage.backup.recordFullBackup(40_000);
    expect(report.status).toMatchObject({ kind: "changes", lastBackupAt: 40_000 });
  });

  it("finds changes in the records when no note was kept (data from before Phase 8)", async () => {
    const { storage, db, clock } = await open();
    const board = await storage.boards.create({ title: "B" });
    await storage.backup.recordFullBackup(clock.time);
    const edited = clock.time + 1_000;
    // Written past the storage layer's note, as an older version of the app would have.
    await db.boards.update(board.id, { updatedAt: edited });
    expect((await storage.backup.report()).status).toMatchObject({
      kind: "changes",
      changedSince: edited,
    });
  });

  it("is due for a reminder after a week, and not for a day after it is put off", async () => {
    const { storage, clock } = await open();
    const board = await storage.boards.create({ title: "B" });
    const day = 24 * 60 * 60 * 1000;
    clock.time = 1_000_000;
    await storage.drafts.save({
      boardId: board.id,
      elements: [rectangle("r")],
      appState: {},
      files: [],
    });
    clock.time += 6 * day;
    expect((await storage.backup.report()).reminderDue).toBe(false);
    clock.time += day;
    expect((await storage.backup.report()).reminderDue).toBe(true);
    await storage.backup.dismissReminder();
    expect((await storage.backup.report()).reminderDue).toBe(false);
    clock.time += day;
    expect((await storage.backup.report()).reminderDue).toBe(true);
  });
});

describe("the storage gate (STO-5)", () => {
  const estimate = (value: StorageEstimate | undefined) =>
    vi.stubGlobal("navigator", { storage: { estimate: async () => value } });

  it("lets heavy writes through below 90 %", async () => {
    estimate({ usage: 89, quota: 100 });
    expect(await storageGate("revision")).toEqual({ allowed: true });
  });

  it("refuses new revisions and PDF inserts at 90 %, with emptying the Trash first", async () => {
    estimate({ usage: 95, quota: 100 });
    const revision = await storageGate("revision");
    const insert = await storageGate("pdf-insert");
    expect(revision.allowed).toBe(false);
    expect(insert.allowed).toBe(false);
    if (revision.allowed || insert.allowed) return;
    expect(revision.message).toMatch(/issuing new revisions is paused.*Empty the Trash/);
    expect(insert.message).toMatch(/inserting PDF pages is paused/);
  });

  it("never blocks without an estimate", async () => {
    estimate(undefined);
    expect(await storageGate("revision")).toEqual({ allowed: true });
    estimate({ usage: 95 });
    expect(await storageGate("pdf-insert")).toEqual({ allowed: true });
    vi.stubGlobal("navigator", {});
    expect(await storageGate("revision")).toEqual({ allowed: true });
  });
});
