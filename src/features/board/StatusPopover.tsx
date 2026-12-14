import type { ReactNode, RefObject } from "react";
import { Popover } from "@/ui/kit/Popover";
import type { SaveStatus } from "./DocumentIsland";

export interface StatusPopoverProps {
  readonly anchor: RefObject<HTMLElement | null>;
  readonly readOnly: boolean;
  readonly saveStatus: SaveStatus;
  /** The revision the draft has changed since, or null. */
  readonly draftSince: string | null;
  readonly onRetry: () => void;
  readonly onClose: () => void;
  /** The backup status, as the backup tools show it (STO-3, STO-5). Phase 20 owns its words. */
  readonly backup: ReactNode;
}

/** What the status means, in a sentence or two (UI-5). */
function explain({ readOnly, saveStatus }: Pick<StatusPopoverProps, "readOnly" | "saveStatus">) {
  if (readOnly) {
    return [
      "Read-only",
      "This board is being edited in another window. Take over editing here to change it.",
    ];
  }
  if (saveStatus === "error") {
    return [
      "Could not save",
      "Your last changes are not stored in this browser yet. Keep this tab open and try again. If it keeps failing, storage may be full: empty the Trash, and download a backup ZIP to keep a copy.",
    ];
  }
  if (saveStatus === "saving") return ["Saving…", "Your changes are being stored in this browser."];
  return [
    "Saved in this browser",
    "Every change is kept on this device as you draw. Nothing is sent anywhere.",
  ];
}

/**
 * The save and backup popover (UI-5, UI-17): one calm place that says where the board is kept.
 * Saving in this browser comes first, on its own; then the backup, the folder mirror and storage
 * (the backup tools' summary), so "Saved" and "no backup yet" are never read as one state.
 */
export function StatusPopover(props: StatusPopoverProps) {
  const [heading, text] = explain(props);
  return (
    <Popover
      anchor={props.anchor}
      label="Save and backup"
      onClose={props.onClose}
      testId="status-popover"
    >
      <div className="tb-status-popover">
        <h2 className="tb-status-popover__heading">{heading}</h2>
        <p>{text}</p>
        {!props.readOnly && props.saveStatus === "error" ? (
          <button type="button" className="tb-button tb-button--primary" onClick={props.onRetry}>
            Retry
          </button>
        ) : null}
        {props.draftSince !== null ? (
          <p className="tb-status-popover__draft" data-testid="status-draft">
            Changed since Rev {props.draftSince}. A PDF downloaded now is marked DRAFT; issue a
            revision to record the change.
          </p>
        ) : null}
        <h3 className="tb-status-popover__heading">Backup and storage</h3>
        {props.backup}
      </div>
    </Popover>
  );
}
