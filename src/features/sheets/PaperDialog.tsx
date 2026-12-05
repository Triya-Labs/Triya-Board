import { useState } from "react";
import type { SheetChoice } from "@/core/sheets";
import { paperDimensions } from "@/core/sheets";
import { SHEET_ORIENTATIONS, SHEET_SIZES } from "@/core/triyaMeta";
import { Dialog } from "@/ui/Dialog";

export interface PaperDialogProps {
  readonly heading: string;
  readonly confirmLabel: string;
  /** The paper offered when the dialog opens. */
  readonly initial: SheetChoice;
  readonly onConfirm: (choice: SheetChoice) => void;
  readonly onCancel: () => void;
}

const ORIENTATION_LABEL = { portrait: "Portrait", landscape: "Landscape" } as const;

/** A little page, upright or on its side. Decoration next to the word. */
function PageIcon({ landscape }: { readonly landscape: boolean }) {
  const [width, height] = landscape ? [18, 13] : [13, 18];
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false">
      <rect
        x={(24 - width) / 2}
        y={(24 - height) / 2}
        width={width}
        height={height}
        rx="1.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
      />
    </svg>
  );
}

/**
 * Chooses a paper size and an orientation (SHT-1), for a new sheet or an existing one. Every
 * choice is a full-size button, so it works with a finger or a pencil.
 */
export function PaperDialog({
  heading,
  confirmLabel,
  initial,
  onConfirm,
  onCancel,
}: PaperDialogProps) {
  const [size, setSize] = useState(initial.size);
  const [orientation, setOrientation] = useState(initial.orientation);

  return (
    <Dialog
      heading={heading}
      testId="paper-dialog"
      onSubmit={() => onConfirm({ size, orientation })}
      onCancel={onCancel}
    >
      <fieldset className="tb-paper__group">
        <legend>Paper size</legend>
        <div className="tb-paper__sizes">
          {SHEET_SIZES.map((option) => (
            <button
              key={option}
              type="button"
              className="tb-button tb-paper__option"
              aria-pressed={option === size}
              data-testid={`paper-size-${option}`}
              onClick={() => setSize(option)}
            >
              <strong>{option}</strong>
              <span>{paperDimensions(option, orientation)}</span>
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset className="tb-paper__group">
        <legend>Orientation</legend>
        <div className="tb-paper__orientations">
          {SHEET_ORIENTATIONS.map((option) => (
            <button
              key={option}
              type="button"
              className="tb-button tb-paper__option tb-paper__option--row"
              aria-pressed={option === orientation}
              data-testid={`paper-orientation-${option}`}
              onClick={() => setOrientation(option)}
            >
              <PageIcon landscape={option === "landscape"} />
              {ORIENTATION_LABEL[option]}
            </button>
          ))}
        </div>
      </fieldset>
      <div className="tb-dialog__actions">
        <button type="button" className="tb-button" data-testid="paper-cancel" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="tb-button tb-button--primary" data-testid="paper-confirm">
          {confirmLabel}
        </button>
      </div>
    </Dialog>
  );
}
