/**
 * Tells whoever listens, in this window and in the app's other windows, that stored work has
 * changed (ARCHITECTURE §10.3). The folder mirror listens: the one window that writes the
 * mirror hears of a change made in any of them.
 *
 * It says only that something changed, never what: the listener reads storage itself.
 */

const CHANNEL_NAME = "triya-changes";

type Listener = () => void;

const listeners = new Set<Listener>();
let channel: BroadcastChannel | null | undefined;

function emit(): void {
  for (const listener of [...listeners]) {
    try {
      listener();
    } catch (error) {
      console.error("A listener for stored changes failed", error);
    }
  }
}

function open(): BroadcastChannel | null {
  if (channel === undefined) {
    channel = typeof BroadcastChannel === "function" ? new BroadcastChannel(CHANNEL_NAME) : null;
    if (channel) channel.onmessage = emit;
  }
  return channel;
}

/** Called by the storage layer after every write that changes what an export holds. */
export function announceStoredChange(): void {
  emit();
  open()?.postMessage("changed");
}

/** Calls `listener` after every change to stored work, here or in another window. */
export function onStoredChange(listener: Listener): () => void {
  open();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
