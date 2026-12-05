import { describe, expect, it, vi } from "vitest";
import type { BoardLock, BoardRole, LockChannel } from "./boardLock";
import { openBoardLock } from "./boardLock";

/**
 * A small in-memory stand-in for the browser's Web Locks and BroadcastChannel, shared by the
 * "windows" of one test. It implements what the board lock uses: exclusive locks with
 * `ifAvailable`, waiting with an abort signal, and `steal`.
 */
function createBrowser() {
  interface Holder {
    readonly reject: (error: Error) => void;
  }
  interface Waiter {
    readonly grant: () => void;
  }
  const holders = new Map<string, Holder>();
  const waiters = new Map<string, Waiter[]>();
  const channels = new Set<LockChannel>();

  const abortError = () => Object.assign(new Error("aborted"), { name: "AbortError" });

  const locks = {
    request(
      name: string,
      options: LockOptions,
      callback: (lock: Lock | null) => Promise<void> | undefined,
    ): Promise<void> {
      return new Promise<void>((resolve, reject) => {
        const hold = () => {
          const holder: Holder = { reject };
          holders.set(name, holder);
          Promise.resolve(callback({ name, mode: "exclusive" })).then(() => {
            if (holders.get(name) !== holder) return;
            holders.delete(name);
            resolve();
            waiters.get(name)?.shift()?.grant();
          });
        };
        if (options.steal) {
          holders.get(name)?.reject(abortError());
          holders.delete(name);
          hold();
          return;
        }
        if (!holders.has(name)) {
          hold();
          return;
        }
        if (options.ifAvailable) {
          Promise.resolve(callback(null)).then(() => resolve());
          return;
        }
        const waiter: Waiter = { grant: hold };
        waiters.set(name, [...(waiters.get(name) ?? []), waiter]);
        options.signal?.addEventListener("abort", () => {
          waiters.set(
            name,
            (waiters.get(name) ?? []).filter((queued) => queued !== waiter),
          );
          reject(abortError());
        });
      });
    },
  } as unknown as LockManager;

  const createChannel = (): LockChannel => {
    const channel: LockChannel = {
      onmessage: null,
      postMessage(message) {
        for (const other of channels) {
          if (other !== channel) queueMicrotask(() => other.onmessage?.({ data: message }));
        }
      },
      close() {
        channels.delete(channel);
      },
    };
    channels.add(channel);
    return channel;
  };

  return { locks, createChannel };
}

interface TestWindow {
  readonly lock: BoardLock;
  readonly roles: BoardRole[];
  readonly handOver: ReturnType<typeof vi.fn<() => Promise<void>>>;
}

function openWindow(
  browser: ReturnType<typeof createBrowser>,
  boardId: string,
  handOver: () => Promise<void> = async () => undefined,
  takeOverWaitMs = 50,
): TestWindow {
  const roles: BoardRole[] = [];
  const spy = vi.fn(handOver);
  const lock = openBoardLock({
    boardId,
    handOver: spy,
    onRoleChange: (role) => roles.push(role),
    locks: browser.locks,
    createChannel: browser.createChannel,
    takeOverWaitMs,
    retryDelayMs: 1,
  });
  return { lock, roles, handOver: spy };
}

describe("one editor per board (STO-6)", () => {
  it("the first window edits and the second is read-only", async () => {
    const browser = createBrowser();
    const first = openWindow(browser, "b1");
    expect(await first.lock.role).toBe("editor");
    const second = openWindow(browser, "b1");
    expect(await second.lock.role).toBe("viewer");
  });

  it("different boards can be edited side by side", async () => {
    const browser = createBrowser();
    expect(await openWindow(browser, "b1").lock.role).toBe("editor");
    expect(await openWindow(browser, "b2").lock.role).toBe("editor");
  });

  it("take-over swaps the roles, and the editor saves before it lets go", async () => {
    const browser = createBrowser();
    const order: string[] = [];
    const first = openWindow(browser, "b1", async () => {
      order.push("first saved");
    });
    await first.lock.role;
    const second = openWindow(browser, "b1");
    await second.lock.role;

    await second.lock.takeOver();
    order.push("second is editor");

    expect(first.handOver).toHaveBeenCalledTimes(1);
    expect(first.roles).toEqual(["viewer"]);
    expect(second.roles).toEqual(["editor"]);
    expect(order).toEqual(["first saved", "second is editor"]);

    // And back again.
    await first.lock.takeOver();
    expect(second.handOver).toHaveBeenCalledTimes(1);
    expect(first.roles).toEqual(["viewer", "editor"]);
    expect(second.roles).toEqual(["editor", "viewer"]);
  });

  it("takes the board from an editor that does not answer", async () => {
    const browser = createBrowser();
    // A frozen window: it never finishes handing over.
    const frozen = openWindow(browser, "b1", () => new Promise<void>(() => undefined));
    await frozen.lock.role;
    const second = openWindow(browser, "b1", undefined, 20);
    await second.lock.role;

    await second.lock.takeOver();
    expect(second.roles).toEqual(["editor"]);
    // The frozen window learns that it lost the board.
    await vi.waitFor(() => expect(frozen.roles).toEqual(["viewer"]));
  });

  it("a board whose editor has closed is free for the next window", async () => {
    const browser = createBrowser();
    const first = openWindow(browser, "b1");
    await first.lock.role;
    first.lock.release();
    await Promise.resolve();
    expect(await openWindow(browser, "b1").lock.role).toBe("editor");
  });

  it("a viewer takes over at once when the editor has gone", async () => {
    const browser = createBrowser();
    const first = openWindow(browser, "b1");
    await first.lock.role;
    const second = openWindow(browser, "b1");
    await second.lock.role;
    first.lock.release();

    await second.lock.takeOver();
    expect(second.roles).toEqual(["editor"]);
  });

  it("a take-over request for another board is ignored", async () => {
    const browser = createBrowser();
    const first = openWindow(browser, "b1");
    await first.lock.role;
    const otherBoardViewerSetup = openWindow(browser, "b2");
    await otherBoardViewerSetup.lock.role;
    const second = openWindow(browser, "b2");
    await second.lock.role;

    await second.lock.takeOver();
    expect(first.handOver).not.toHaveBeenCalled();
    expect(first.roles).toEqual([]);
  });

  it("without Web Locks every window edits", async () => {
    const lock = openBoardLock({
      boardId: "b1",
      handOver: async () => undefined,
      onRoleChange: () => undefined,
      locks: undefined,
      createChannel: () => undefined,
    });
    expect(await lock.role).toBe("editor");
  });
});
