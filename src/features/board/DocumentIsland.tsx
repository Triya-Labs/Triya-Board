import "./DocumentIsland.css";
import type { CSSProperties, ReactNode, RefObject } from "react";
import { useEffect, useRef, useState } from "react";
import { Link } from "wouter";
import { DOUBLE_CLICK_WAIT_MS, ISLAND_FULL_ROOM_PX } from "@/core/limits";
import { watchTopRow } from "@/excalidraw";
import type { SaveStatus } from "./saveStatus";
import { describeStatus } from "./saveStatus";

export type { SaveStatus } from "./saveStatus";

export interface DocumentIslandProps {
  readonly title: string;
  /** The document number, or null when the board has none (DOC-1). Never shortened. */
  readonly number: string | null;
  /** The project's name, or null for Unfiled and while it is being read. */
  readonly project: string | null;
  readonly readOnly: boolean;
  readonly saveStatus: SaveStatus;
  /** How many times the draft has been written since the board was opened. For tests. */
  readonly saveCount: number;
  /** The label of the latest revision while the draft has changed since it (REV-9), or null. */
  readonly draftSince: string | null;
  /** Whether the canvas is on screen: the island then fits itself to Excalidraw's top row. */
  readonly canvasReady: boolean;
  readonly canRename: boolean;
  /** The title being edited in place, shown instead of the name. */
  readonly editor: ReactNode;
  /** Opens "Title and number…" (a tap or a click on the name). */
  readonly onOpenDetails: () => void;
  /** Edits the title in place (a double-click on the name). */
  readonly onEditInPlace: () => void;
  readonly statusRef: RefObject<HTMLButtonElement | null>;
  readonly statusOpen: boolean;
  readonly onStatus: () => void;
  /** Opens the board's revisions: what the Draft word does (UI-16). Until then, `onStatus`. */
  readonly onDraft?: (() => void) | undefined;
  /** Tries the failed save again. */
  readonly onRetry: () => void;
  readonly takingOver: boolean;
  readonly onTakeOver: () => void;
}

/** An iPad held upright: the island sits in the row of its own at the bottom (D-041). */
const UPRIGHT = "(max-width: 900px) and (orientation: portrait)";

/** The status in one word, and its colour (UI-5). */

/**
 * The document island (UI-5): the way Home, where the board lives, its number and title, and
 * whether it is saved, at the top left after Excalidraw's menu button. It is part of the editor's
 * first paint; its popover loads with the board's tools.
 *
 * Excalidraw centres its toolbar in the canvas, so the island measures the room the top row
 * leaves (watchTopRow) and shortens the breadcrumb, then the title, before it would reach the
 * toolbar. The number is never shortened.
 */
export function DocumentIsland(props: DocumentIslandProps) {
  const { title, number, project, readOnly, canvasReady, canRename, editor } = props;
  const [room, setRoom] = useState<{ left: number; width: number; full: boolean }>();
  const waiting = useRef<ReturnType<typeof setTimeout>>(undefined);
  const lastPointer = useRef("mouse");

  // Measured again when read-only changes: Excalidraw hides its toolbar in view mode.
  // biome-ignore lint/correctness/useExhaustiveDependencies: readOnly changes what is measured.
  useEffect(() => {
    if (!canvasReady) return;
    return watchTopRow(({ left, right }) => {
      const width = right - left;
      setRoom({
        left,
        width,
        full: width >= ISLAND_FULL_ROOM_PX || window.matchMedia(UPRIGHT).matches,
      });
    });
  }, [canvasReady, readOnly]);
  useEffect(() => () => clearTimeout(waiting.current), []);

  const [status, tone] = describeStatus(props);
  // "Draft · since Rev A" leads to the revisions; every other word explains itself (UI-16).
  const onDraft = tone === "attention" ? props.onDraft : undefined;
  const name = `${number ? `${number} ` : ""}${title}`;
  // Custom properties are not in React's style type, hence the cast.
  const style = room
    ? ({ "--tb-doc-left": `${room.left}px`, "--tb-doc-room": `${room.width}px` } as CSSProperties)
    : undefined;

  return (
    // biome-ignore lint/a11y/useSemanticElements: a group of controls, not a form's fieldset.
    <div
      className="tb-doc"
      role="group"
      aria-label="Board"
      data-testid="document-island"
      data-fit={room && !room.full ? "compact" : "full"}
      style={style}
    >
      <Link
        href="/"
        className="tb-doc__home"
        aria-label="Home"
        title="Home"
        data-testid="board-home"
      >
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
          <path
            d="M4 11.5 12 5l8 6.5M6.5 9.5V19h11V9.5M10 19v-5h4v5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </Link>
      {project !== null ? (
        <span className="tb-doc__crumb" data-testid="board-project" title={project}>
          {project}
        </span>
      ) : null}
      {editor ?? (
        <button
          type="button"
          className="tb-doc__name"
          data-testid="board-title"
          data-full={name}
          title={name}
          aria-label={`${name}. Title and number`}
          disabled={!canRename}
          onPointerDown={(event) => {
            lastPointer.current = event.pointerType;
          }}
          onClick={(event) => {
            clearTimeout(waiting.current);
            // A mouse may be about to double-click, which edits in place instead.
            if (event.detail === 1 && lastPointer.current === "mouse") {
              waiting.current = setTimeout(props.onOpenDetails, DOUBLE_CLICK_WAIT_MS);
            } else if (event.detail <= 1) {
              props.onOpenDetails();
            }
          }}
          onDoubleClick={() => {
            clearTimeout(waiting.current);
            props.onEditInPlace();
          }}
        >
          {number ? (
            <span className="tb-doc__number" data-testid="board-number">
              {number}
            </span>
          ) : null}
          <span className="tb-doc__title">{title}</span>
        </button>
      )}
      <button
        ref={props.statusRef}
        type="button"
        className="tb-doc__status"
        data-testid="save-status"
        data-state={readOnly ? "read-only" : props.saveStatus}
        data-tone={tone}
        data-draft={props.draftSince ?? undefined}
        data-save-count={props.saveCount}
        aria-haspopup={onDraft ? undefined : "dialog"}
        aria-expanded={onDraft ? undefined : props.statusOpen}
        aria-label={`${status}. ${onDraft ? "Revisions" : "Save and backup"}`}
        title={status}
        onClick={onDraft ?? props.onStatus}
      >
        <span className="tb-doc__dot" aria-hidden="true" />
        <span className="tb-doc__word">{status}</span>
      </button>
      {!readOnly && props.saveStatus === "error" ? (
        <button
          type="button"
          className="tb-doc__action"
          data-testid="save-retry"
          onClick={props.onRetry}
        >
          Retry
        </button>
      ) : null}
      {readOnly ? (
        <button
          type="button"
          className="tb-doc__action tb-doc__action--primary"
          data-testid="take-over"
          disabled={props.takingOver}
          onClick={props.onTakeOver}
        >
          {props.takingOver ? "Taking over…" : "Take over editing here"}
        </button>
      ) : null}
    </div>
  );
}
