import { useState } from "react";
import type { CasualScope } from "@/core/casualExport";
import type { SheetChoice } from "@/core/sheets";
import { Dialog } from "@/ui/Dialog";
import { PaperFields } from "@/ui/PaperFields";
import type { CasualExportChoice, CasualExportOffer } from "./controller";

export interface CasualExportDialogProps {
  readonly offer: CasualExportOffer;
  /** What is being done right now, if anything: the PDF is being made. */
  readonly busy: string | undefined;
  /** Whether this window may change the board, which fitting a sheet does. */
  readonly canFit: boolean;
  readonly onExport: (choice: CasualExportChoice) => void;
  /** "Fit a sheet around my content" instead (SHT-5). */
  readonly onFit: () => void;
  readonly onCancel: () => void;
}

const SCOPES: readonly { readonly scope: CasualScope; readonly label: string }[] = [
  { scope: "everything", label: "Everything on the board" },
  { scope: "selection", label: "Only what is selected" },
];

/**
 * "Export PDF" on a board without sheets (OUT-4): one page with everything on it, or with what
 * is selected, on a paper of the user's choice. Nothing is added to the board and nothing is
 * stored. Every choice is a full-size button, for a finger or a pencil.
 */
export function CasualExportDialog({
  offer,
  busy,
  canFit,
  onExport,
  onFit,
  onCancel,
}: CasualExportDialogProps) {
  const { suggestions } = offer;
  // A selection is there to be used: it is the first answer when there is one.
  const [scope, setScope] = useState<CasualScope>(
    suggestions.selection ? "selection" : "everything",
  );
  // The paper follows what is exported until the user chooses one.
  const [chosen, setChosen] = useState<SheetChoice>();
  const paper = chosen ?? suggestions[scope] ?? suggestions.everything;

  return (
    <Dialog
      heading="Export PDF"
      testId="casual-export-dialog"
      onSubmit={() => {
        if (busy === undefined) onExport({ scope, ...paper });
      }}
      onCancel={onCancel}
    >
      <p>This board has no sheet, so the PDF is one page around what you have drawn.</p>
      <fieldset className="tb-paper__group">
        <legend>What to export</legend>
        <div className="tb-paper__orientations">
          {SCOPES.map((option) => (
            <button
              key={option.scope}
              type="button"
              className="tb-button tb-paper__option tb-paper__option--row"
              aria-pressed={option.scope === scope}
              data-testid={`casual-scope-${option.scope}`}
              disabled={option.scope === "selection" && !suggestions.selection}
              onClick={() => setScope(option.scope)}
            >
              {option.label}
            </button>
          ))}
        </div>
        {suggestions.selection ? null : (
          <p className="tb-dialog__hint" data-testid="casual-no-selection">
            To export a part of the board, select it first.
          </p>
        )}
      </fieldset>
      <PaperFields choice={paper} onChange={setChosen} />
      <p className="tb-dialog__hint">
        The PDF is marked DRAFT: it is not an issued revision.
        {canFit ? " To issue the board, or to lay out pages yourself, give it a sheet." : null}
      </p>
      <div className="tb-dialog__actions">
        <button
          type="button"
          className="tb-button"
          data-testid="casual-cancel"
          disabled={busy !== undefined}
          onClick={onCancel}
        >
          Cancel
        </button>
        {canFit ? (
          <button
            type="button"
            className="tb-button"
            data-testid="casual-fit"
            disabled={busy !== undefined}
            onClick={onFit}
          >
            Fit a sheet instead
          </button>
        ) : null}
        <button
          type="submit"
          className="tb-button tb-button--primary"
          data-testid="casual-export"
          data-autofocus
          disabled={busy !== undefined}
        >
          {busy ?? "Export PDF"}
        </button>
      </div>
    </Dialog>
  );
}
