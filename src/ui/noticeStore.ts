import { create } from "zustand";
import { INFO_NOTICE_MS } from "@/core/limits";

/** A button on a toast: "Undo", "Export PDF". Pressing it also closes the toast. */
export interface NoticeAction {
  readonly label: string;
  readonly run: () => void;
}

/**
 * A short message, shown as a toast at the bottom of whatever screen is open (UI-9). An error
 * stays until it is closed; any other goes away by itself.
 */
export interface Notice {
  readonly id: number;
  readonly kind: "error" | "info";
  readonly text: string;
  readonly action?: NoticeAction;
}

interface NoticeState {
  readonly notices: readonly Notice[];
  readonly dismiss: (id: number) => void;
}

let nextId = 1;

export const useNoticeStore = create<NoticeState>((set) => ({
  notices: [],
  dismiss: (id) => set((state) => ({ notices: state.notices.filter((n) => n.id !== id) })),
}));

/**
 * Shows a message. An error stays until it is dismissed; a message that reports success goes
 * away by itself after a while. It can carry one action, such as "Undo".
 */
export function showNotice(
  kind: Notice["kind"],
  text: string,
  options: { readonly action?: NoticeAction } = {},
): number {
  const id = nextId++;
  const notice: Notice = options.action
    ? { id, kind, text, action: options.action }
    : { id, kind, text };
  useNoticeStore.setState((state) => ({
    // A handful at most: the newest are the ones that matter.
    notices: [...state.notices.slice(-3), notice],
  }));
  if (kind === "info") {
    setTimeout(() => useNoticeStore.getState().dismiss(id), INFO_NOTICE_MS);
  }
  return id;
}
