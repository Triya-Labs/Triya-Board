/**
 * What the end-to-end tests can see of thumbnail work: every picture made or skipped, and
 * whether a pointer was down when it started or went down while it ran (the PERF-1 rule: no
 * thumbnail work while a pointer is down). Kept only when a test set `__TRIYA_E2E__`.
 */
export interface ThumbnailJob {
  readonly boardId: string;
  /** Made after a save in the editor, or by Home for a board without a picture. */
  readonly by: "editor" | "home";
  readonly outcome: "made" | "unchanged" | "blank" | "too-large" | "skipped";
  readonly pointerDownAtStart: boolean;
  /** A pointer went down between the start and the end of the work. */
  readonly pressedDuring: boolean;
  readonly startedAt: number;
  readonly endedAt: number;
}

export interface ThumbnailTrace {
  readonly jobs: ThumbnailJob[];
}

declare global {
  interface Window {
    /** Thumbnail work, for the end-to-end tests only (`__TRIYA_E2E__`). */
    __triyaThumbnails?: ThumbnailTrace;
  }
}

export function recordJob(job: ThumbnailJob): void {
  if (typeof window === "undefined" || window.__TRIYA_E2E__ !== true) return;
  window.__triyaThumbnails ??= { jobs: [] };
  window.__triyaThumbnails.jobs.push(job);
}
