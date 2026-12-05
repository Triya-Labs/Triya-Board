import { LOCK_RETRY_DELAY_MS, TAKE_OVER_WAIT_MS } from "@/core/limits";

/**
 * One editor per board on a device (STO-6, ARCHITECTURE §5.4).
 *
 * The window that holds the Web Lock `triya-board:<boardId>` edits; every other window on that
 * board is a viewer. A viewer can take over: it asks on a BroadcastChannel, the editor saves,
 * steps down and lets go of the lock, and the viewer picks it up. Different boards use different
 * locks. A lock disappears with its window, so a crashed tab never blocks a board.
 */
export type BoardRole = "editor" | "viewer";

export interface BoardLockOptions {
  readonly boardId: string;
  /**
   * Called in the editing window when another window takes over, before the lock is let go: stop
   * editing and save everything. The other window reads the draft right after.
   */
  readonly handOver: () => Promise<void>;
  /** Called when the role changes after the first one, which `role` reports. */
  readonly onRoleChange: (role: BoardRole) => void;
  /** Replaceable for tests. Without Web Locks every window is an editor. */
  readonly locks?: LockManager | undefined;
  readonly createChannel?: () => LockChannel | undefined;
  readonly takeOverWaitMs?: number;
  readonly retryDelayMs?: number;
}

/** The part of BroadcastChannel this needs. */
export interface LockChannel {
  postMessage(message: unknown): void;
  onmessage: ((event: { data: unknown }) => void) | null;
  close(): void;
}

export interface BoardLock {
  /** The role this window got when it opened the board. */
  readonly role: Promise<BoardRole>;
  /** Makes this window the editor. Resolves once it is, or at once if it already was. */
  takeOver(): Promise<void>;
  /** Lets go of the board. Call when the board is closed. */
  release(): void;
}

const CHANNEL_NAME = "triya-board-locks";

interface TakeOverMessage {
  readonly type: "take-over";
  readonly boardId: string;
}

function isTakeOver(data: unknown): data is TakeOverMessage {
  return (
    typeof data === "object" &&
    data !== null &&
    (data as TakeOverMessage).type === "take-over" &&
    typeof (data as TakeOverMessage).boardId === "string"
  );
}

function defaultLocks(): LockManager | undefined {
  return typeof navigator !== "undefined" ? navigator.locks : undefined;
}

function defaultChannel(): LockChannel | undefined {
  if (typeof BroadcastChannel !== "function") return undefined;
  const broadcast = new BroadcastChannel(CHANNEL_NAME);
  const channel: LockChannel = {
    onmessage: null,
    postMessage: (message) => broadcast.postMessage(message),
    close: () => broadcast.close(),
  };
  broadcast.onmessage = (event) => channel.onmessage?.({ data: event.data });
  return channel;
}

export function openBoardLock(options: BoardLockOptions): BoardLock {
  const { boardId, handOver, onRoleChange } = options;
  const locks = "locks" in options ? options.locks : defaultLocks();
  const channel = (options.createChannel ?? defaultChannel)();
  const takeOverWaitMs = options.takeOverWaitMs ?? TAKE_OVER_WAIT_MS;
  const retryDelayMs = options.retryDelayMs ?? LOCK_RETRY_DELAY_MS;
  const name = `triya-board:${boardId}`;

  let current: BoardRole | undefined;
  let letGo: (() => void) | undefined;
  let released = false;

  const changeRole = (next: BoardRole) => {
    if (released || current === next) return;
    current = next;
    onRoleChange(next);
  };

  /** Asks for the lock. Resolves true once this window holds it, false if it did not get it. */
  const acquire = (lockOptions: LockOptions): Promise<boolean> => {
    if (!locks) return Promise.resolve(true);
    return new Promise<boolean>((resolve) => {
      let held = false;
      locks
        .request(name, lockOptions, (lock) => {
          if (!lock || released) {
            resolve(false);
            return undefined;
          }
          held = true;
          resolve(true);
          // The lock is held for as long as this promise is pending.
          return new Promise<void>((done) => {
            letGo = () => {
              held = false;
              done();
            };
          });
        })
        .catch(() => {
          // Either the wait was aborted, or another window stole the lock while this one held it.
          resolve(false);
          if (held) {
            held = false;
            letGo = undefined;
            changeRole("viewer");
          }
        });
    });
  };

  const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

  const role: Promise<BoardRole> = (async () => {
    let granted = await acquire({ ifAvailable: true });
    if (!granted && !released) {
      await wait(retryDelayMs);
      granted = await acquire({ ifAvailable: true });
    }
    current = granted ? "editor" : "viewer";
    return current;
  })();

  if (channel) {
    channel.onmessage = (event) => {
      if (!isTakeOver(event.data) || event.data.boardId !== boardId) return;
      if (current !== "editor" || !letGo) return;
      const release = letGo;
      letGo = undefined;
      void handOver()
        .catch((error: unknown) => {
          console.error("Saving before handing the board over failed", error);
        })
        .then(() => {
          changeRole("viewer");
          release();
        });
    };
  }

  return {
    role,
    async takeOver() {
      await role;
      if (released || current === "editor") return;
      channel?.postMessage({ type: "take-over", boardId } satisfies TakeOverMessage);

      // Wait for the editing window to save and let go…
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), takeOverWaitMs);
      let granted = await acquire({ signal: controller.signal });
      clearTimeout(timer);
      // …and if it does not answer (frozen in the background, say), take the board anyway.
      if (!granted && !released) {
        granted = await acquire({ steal: true });
      }
      if (granted) changeRole("editor");
    },
    release() {
      released = true;
      letGo?.();
      letGo = undefined;
      if (channel) {
        channel.onmessage = null;
        channel.close();
      }
    },
  };
}
