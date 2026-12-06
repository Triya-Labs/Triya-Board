import { describe, expect, it } from "vitest";
import { isBoardBeingEdited } from "./boardInUse";
import { openBoardLock } from "./boardLock";

const locksHolding = (...names: string[]) => ({
  query: async () => ({ held: names.map((name) => ({ name })), pending: [{ name: "waiting" }] }),
});

describe("isBoardBeingEdited (STO-6, REV-8)", () => {
  it("is true while a window holds the board's lock", async () => {
    expect(await isBoardBeingEdited("b1", locksHolding("triya-board:b1"))).toBe(true);
  });

  it("is false for a board that only other boards' windows are editing", async () => {
    expect(await isBoardBeingEdited("b1", locksHolding("triya-board:b2", "other"))).toBe(false);
    expect(await isBoardBeingEdited("b1", locksHolding())).toBe(false);
  });

  it("does not count a window that is only waiting for the lock", async () => {
    expect(await isBoardBeingEdited("waiting", locksHolding())).toBe(false);
  });

  it("is false where there are no Web Locks", async () => {
    expect(await isBoardBeingEdited("b1", undefined)).toBe(false);
  });

  it("looks for the very lock an editing window holds", async () => {
    // A lock manager that grants everything and remembers what was asked for.
    const held: string[] = [];
    const locks = {
      request: (name: string, _options: unknown, callback: (lock: unknown) => unknown) => {
        held.push(name);
        return Promise.resolve(callback({ name }));
      },
      query: async () => ({ held: held.map((name) => ({ name })) }),
    } as unknown as LockManager;
    const lock = openBoardLock({
      boardId: "b7",
      handOver: async () => undefined,
      onRoleChange: () => undefined,
      locks,
      createChannel: () => undefined,
    });
    expect(await lock.role).toBe("editor");
    expect(await isBoardBeingEdited("b7", locks)).toBe(true);
    expect(await isBoardBeingEdited("b8", locks)).toBe(false);
    lock.release();
  });
});
