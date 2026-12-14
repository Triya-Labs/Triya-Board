import { useState } from "react";
import type { SheetChoice } from "@/core/sheets";
import { Button } from "@/ui/kit/Button";
import { Dialog } from "@/ui/kit/Dialog";
import { PaperFields } from "@/ui/PaperFields";

export interface PaperDialogProps {
  readonly heading: string;
  readonly confirmLabel: string;
  /** The paper offered when the dialog opens. */
  readonly initial: SheetChoice;
  readonly onConfirm: (choice: SheetChoice) => void;
  readonly onCancel: () => void;
}

/** Chooses a paper size and an orientation (SHT-1, UI-12), for a new sheet or an existing one. */
export function PaperDialog({
  heading,
  confirmLabel,
  initial,
  onConfirm,
  onCancel,
}: PaperDialogProps) {
  const [choice, setChoice] = useState(initial);

  return (
    <Dialog
      heading={heading}
      testId="paper-dialog"
      onSubmit={() => onConfirm(choice)}
      onCancel={onCancel}
    >
      <PaperFields choice={choice} onChange={setChoice} />
      <div className="tb-dialog__actions">
        <Button data-testid="paper-cancel" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" data-testid="paper-confirm">
          {confirmLabel}
        </Button>
      </div>
    </Dialog>
  );
}
