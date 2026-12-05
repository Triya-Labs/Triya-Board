import type { ReactNode } from "react";
import { Dialog } from "./Dialog";

export interface ConfirmDialogProps {
  readonly heading: string;
  readonly children: ReactNode;
  readonly confirmLabel: string;
  /** Marks the action as one that removes something. */
  readonly danger?: boolean;
  readonly testId?: string;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
}

/** Asks before something is deleted or cannot be undone. */
export function ConfirmDialog({
  heading,
  children,
  confirmLabel,
  danger = false,
  testId = "confirm-dialog",
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  return (
    <Dialog heading={heading} testId={testId} onSubmit={onConfirm} onCancel={onCancel}>
      <div>{children}</div>
      <div className="tb-dialog__actions">
        <button type="button" className="tb-button" data-testid="confirm-cancel" onClick={onCancel}>
          Cancel
        </button>
        <button
          type="submit"
          className={danger ? "tb-button tb-button--danger" : "tb-button tb-button--primary"}
          data-testid="confirm-ok"
        >
          {confirmLabel}
        </button>
      </div>
    </Dialog>
  );
}
