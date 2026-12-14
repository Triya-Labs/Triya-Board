/** Where the open board's saving stands, as the editor knows it (UI-5). */
export type SaveStatus = "saved" | "saving" | "error";

/** The colour the status word is shown in: its dot and, for "attention" and "danger", the word. */
export type StatusTone = "ok" | "muted" | "attention" | "danger";

/**
 * The one word (with a dot) the document island shows for the board (UI-5, D-056). Read-only
 * wins, then a save under way, then a failed one; a draft since an issued revision says so
 * only once everything is saved.
 */
export function describeStatus({
  readOnly,
  saveStatus,
  draftSince,
}: {
  readonly readOnly: boolean;
  readonly saveStatus: SaveStatus;
  /** The revision the draft was changed after, or null when there is no change since one. */
  readonly draftSince: string | null;
}): readonly [string, StatusTone] {
  if (readOnly) return ["Read-only", "muted"];
  if (saveStatus === "saving") return ["Saving…", "muted"];
  if (saveStatus === "error") return ["Could not save", "danger"];
  if (draftSince !== null) return [`Draft · since Rev ${draftSince}`, "attention"];
  return ["Saved", "ok"];
}
