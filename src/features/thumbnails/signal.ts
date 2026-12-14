/**
 * "A board's picture has changed", for the pictures on screen. Heard in this window at once and
 * in the app's other windows through a broadcast channel, so Home in one window shows what was
 * drawn in another. Carries only a board id.
 */
type Listener = (boardId: string) => void;

const CHANNEL = "triya-thumbnails";
const listeners = new Set<Listener>();
let channel: BroadcastChannel | null | undefined;

function openChannel(): BroadcastChannel | null {
  if (channel === undefined) {
    channel = typeof BroadcastChannel === "function" ? new BroadcastChannel(CHANNEL) : null;
    channel?.addEventListener("message", (event: MessageEvent<unknown>) => {
      if (typeof event.data === "string") tell(event.data);
    });
  }
  return channel;
}

function tell(boardId: string): void {
  for (const listener of listeners) listener(boardId);
}

/** Says that a board's picture was stored, replaced or dropped. */
export function announceThumbnail(boardId: string): void {
  tell(boardId);
  openChannel()?.postMessage(boardId);
}

/** Calls `listener` with the board id whenever a picture changes. Returns a stop function. */
export function onThumbnailChange(listener: Listener): () => void {
  openChannel();
  listeners.add(listener);
  return () => listeners.delete(listener);
}
