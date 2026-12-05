import { create } from "zustand";
import { INFO_NOTICE_MS } from "@/core/limits";

/** A short message shown on top of whatever screen is open, until it is dismissed. */
export interface Notice {
  readonly id: number;
  readonly kind: "error" | "info";
  readonly text: string;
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
 * away by itself after a while.
 */
export function showNotice(kind: Notice["kind"], text: string): void {
  const id = nextId++;
  useNoticeStore.setState((state) => ({
    // A handful at most: the newest are the ones that matter.
    notices: [...state.notices.slice(-3), { id, kind, text }],
  }));
  if (kind === "info") {
    setTimeout(() => useNoticeStore.getState().dismiss(id), INFO_NOTICE_MS);
  }
}
