import type { SceneElement } from "./sheets";
import { isContent } from "./sheets";

/**
 * Output readiness (UI-15, REDESIGN.md §4.3, D-085): one check that decides what the PDF menu,
 * the Revisions tab, the first-use cue and the canvas menu offer. Pure; the revisions feature
 * measures the board and the editor adds what it knows about the draft.
 *
 * - *Empty*: nothing to make a PDF of. Both actions are off, with the reason and Insert PDF.
 * - *No sheet*: "Download draft PDF" is the casual export (OUT-4); "Issue revision…" offers a
 *   sheet first (REV-2, SHT-5), then carries on.
 * - *Ready*: both on.
 * - Storage critical (STO-5) pauses issuing, with the reason and "Empty Trash"; the draft
 *   download keeps working.
 */

export type OutputState = "empty" | "no-sheet" | "ready";

/** What the board holds, as the revisions feature last measured it. */
export interface BoardMeasure {
  /** Whether anything that could print is on the board: a shape, a text, a picture, a sheet. */
  readonly hasContent: boolean;
  readonly sheetCount: number;
  /** Storage is at the critical level (STO-5). */
  readonly storageCritical: boolean;
}

export interface ReadinessInput extends BoardMeasure {
  /** A window that only looks on cannot issue. */
  readonly readOnly: boolean;
  /** The latest revision's label, or null when the board was never issued. */
  readonly latestLabel: string | null;
  /** Whether the draft has changed since the latest revision (REV-9). */
  readonly changedSinceLatest: boolean;
}

/** What "Download …" does: a new PDF marked DRAFT, or the latest revision's stored PDF. */
export type DownloadKind = "casual" | "draft" | "issued";

export interface OutputReadiness {
  readonly state: OutputState;
  readonly download: {
    readonly enabled: boolean;
    readonly kind: DownloadKind;
    /** "Download draft PDF", or "Download issued PDF" when nothing changed since the latest. */
    readonly label: string;
    readonly reason: string | null;
  };
  readonly issue: {
    readonly enabled: boolean;
    /** The board has no sheet: issuing starts by offering one. */
    readonly needsSheet: boolean;
    readonly reason: string | null;
  };
  /** The one thing that would help, offered beside the reason. */
  readonly remedy: "insert-pdf" | "empty-trash" | null;
}

export const EMPTY_BOARD_REASON = "Draw something or insert a PDF to get started.";
export const READ_ONLY_REASON = "This window is read-only.";
export const STORAGE_PAUSED_REASON =
  "Storage is almost full, so issuing is paused. Empty the Trash to make room.";

/** Whether anything on the board could print. Stops at the first such element. */
export function hasPrintableContent(elements: readonly SceneElement[]): boolean {
  return elements.some(isContent);
}

export function outputReadiness(input: ReadinessInput): OutputReadiness {
  // A sheet prints even with nothing on it yet: its frame, strip and border.
  const state: OutputState =
    input.sheetCount > 0 ? "ready" : input.hasContent ? "no-sheet" : "empty";

  if (state === "empty") {
    return {
      state,
      download: {
        enabled: false,
        kind: "casual",
        label: "Download draft PDF",
        reason: EMPTY_BOARD_REASON,
      },
      issue: { enabled: false, needsSheet: true, reason: EMPTY_BOARD_REASON },
      remedy: input.readOnly ? null : "insert-pdf",
    };
  }

  const issued = input.latestLabel !== null && !input.changedSinceLatest && state === "ready";
  const download = {
    enabled: true,
    kind: state === "no-sheet" ? "casual" : issued ? "issued" : "draft",
    label: issued ? "Download issued PDF" : "Download draft PDF",
    reason: null,
  } as const;

  if (input.readOnly) {
    return {
      state,
      download,
      issue: { enabled: false, needsSheet: state === "no-sheet", reason: READ_ONLY_REASON },
      remedy: null,
    };
  }
  if (input.storageCritical) {
    return {
      state,
      download,
      issue: { enabled: false, needsSheet: state === "no-sheet", reason: STORAGE_PAUSED_REASON },
      remedy: "empty-trash",
    };
  }
  return {
    state,
    download,
    issue: { enabled: true, needsSheet: state === "no-sheet", reason: null },
    remedy: null,
  };
}
