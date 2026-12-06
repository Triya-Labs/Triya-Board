import "./BoardBar.css";
import type { ReactNode } from "react";
import { Link } from "wouter";
import type { StyleMode } from "@/core/style";

export type SaveStatus = "saved" | "saving" | "error";

export interface BoardBarProps {
  readonly title: string;
  /** The document number, or null when the board has none (DOC-1). */
  readonly number: string | null;
  readonly readOnly: boolean;
  readonly saveStatus: SaveStatus;
  /** How many times the draft has been written since the board was opened. For tests. */
  readonly saveCount: number;
  readonly styleMode: StyleMode;
  readonly onRename: () => void;
  readonly onToggleStyle: () => void;
  /** Opens the paper chooser for a new sheet (SHT-1). Undefined until the sheet tools are loaded. */
  readonly onAddSheet: (() => void) | undefined;
  /** Shows or hides the sheet list (SHT-4). Undefined until the sheet tools are loaded. */
  readonly onToggleSheets: (() => void) | undefined;
  /** Shows or hides the revision list (REV-5). Undefined until the revision tools are loaded. */
  readonly onToggleRevisions: (() => void) | undefined;
  /** The backup status and storage meter (STO-3, STO-5), once the backup tools are loaded. */
  readonly backupStatus?: ReactNode;
}

const SAVE_LABEL: Record<SaveStatus, string> = {
  saved: "Saved",
  saving: "Saving…",
  error: "Not saved",
};

/**
 * Triya Board's own controls on the canvas: the way home, the board's title, whether the drawing
 * is saved, the drawing style (CAN-2), sheets (SHT-1, SHT-4) and revisions (REV-5). It sits in the canvas's bottom bar, the one place
 * Excalidraw leaves free on a portrait tablet. Every action here is in the canvas menu too.
 */
export function BoardBar({
  title,
  number,
  readOnly,
  saveStatus,
  saveCount,
  styleMode,
  onRename,
  onToggleStyle,
  onAddSheet,
  onToggleSheets,
  onToggleRevisions,
  backupStatus,
}: BoardBarProps) {
  const handDrawn = styleMode === "hand-drawn";
  return (
    <div className="tb-board-bar" data-testid="board-bar">
      <Link href="/" className="tb-board-bar__control" aria-label="Home" data-testid="board-home">
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
          <title>Home</title>
          <path
            d="M4 11.5 12 4l8 7.5V20h-5.5v-5.5h-5V20H4z"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
        </svg>
      </Link>
      <button
        type="button"
        className="tb-board-bar__control tb-board-bar__title"
        data-testid="board-title"
        aria-label={`Board title: ${title}. ${number ? `Number: ${number}. ` : ""}Change`}
        disabled={readOnly}
        onClick={onRename}
      >
        <span>
          {number ? <span data-testid="board-number">{number} </span> : null}
          {title}
        </span>
      </button>
      {readOnly ? (
        <span className="tb-board-bar__status" data-testid="save-status" data-state="read-only">
          Read-only
        </span>
      ) : (
        <span
          className="tb-board-bar__status"
          role="status"
          data-testid="save-status"
          data-state={saveStatus}
          data-save-count={saveCount}
        >
          {SAVE_LABEL[saveStatus]}
        </span>
      )}
      <button
        type="button"
        className="tb-board-bar__control"
        data-testid="style-toggle"
        data-style={styleMode}
        aria-pressed={handDrawn}
        aria-label={
          handDrawn
            ? "Drawing style: hand-drawn. Switch to clean"
            : "Drawing style: clean. Switch to hand-drawn"
        }
        disabled={readOnly}
        onClick={onToggleStyle}
      >
        {handDrawn ? "Hand-drawn" : "Clean"}
      </button>
      <button
        type="button"
        className="tb-board-bar__control"
        data-testid="add-sheet"
        aria-label="Add a sheet"
        disabled={readOnly || !onAddSheet}
        onClick={onAddSheet}
      >
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
          <path
            d="M5 4h9l5 5v11H5zM12 10v7M8.5 13.5h7"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <span className="tb-board-bar__label">Sheet</span>
      </button>
      <button
        type="button"
        className="tb-board-bar__control"
        data-testid="toggle-sheets"
        aria-label="Sheet list"
        disabled={!onToggleSheets}
        onClick={onToggleSheets}
      >
        Sheets
      </button>
      <button
        type="button"
        className="tb-board-bar__control"
        data-testid="toggle-revisions"
        aria-label="Revisions and PDF"
        disabled={!onToggleRevisions}
        onClick={onToggleRevisions}
      >
        Revisions
      </button>
      {backupStatus}
    </div>
  );
}
