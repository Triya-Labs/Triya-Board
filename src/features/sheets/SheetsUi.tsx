import "./sheets.css";
import { useCallback, useSyncExternalStore } from "react";
import { MIN_PRINTED_TEXT_PT } from "@/core/limits";
import { sheetLabel } from "@/core/sheets";
import { ConfirmDialog } from "@/ui/ConfirmDialog";
import { showNotice } from "@/ui/noticeStore";
import { AuthorDialog } from "./AuthorDialog";
import type { FitProposal, SheetsController } from "./controller";
import { PaperDialog } from "./PaperDialog";
import { SheetPanel } from "./SheetPanel";

export interface SheetsUiProps {
  readonly controller: SheetsController;
  readonly readOnly: boolean;
}

/** One decimal, without a trailing ".0": 5.25 → "5.3", 6 → "6". */
const points = (value: number) => String(Math.round(value * 10) / 10);

/** Tells the user what "Fit a sheet around my content" did, or why it did nothing. */
export function reportFit(proposal: FitProposal): void {
  if (proposal.kind === "nothing") {
    showNotice(
      "info",
      proposal.reason === "empty"
        ? "There is nothing to fit a sheet around yet. Draw something first."
        : "Everything on the canvas is on a sheet already. Select the shapes you want another sheet around.",
    );
  }
}

/**
 * Runs "Fit a sheet around my content" (SHT-5) and reports the outcome. The sheet is placed at
 * once, unless text would print too small: then the controller opens the dialog that asks first.
 */
export function fitSheetAroundContent(controller: SheetsController): void {
  reportFit(controller.fit());
}

/**
 * Triya Board's sheet screens on the editor: the sheet list and the dialogs. Which of them is
 * open is the controller's state, so the canvas menu and the board bar can open them too.
 */
export function SheetsUi({ controller, readOnly }: SheetsUiProps) {
  const state = useSyncExternalStore(controller.subscribe, controller.getState);
  const { sheets, panelOpen, choice, strip } = state;
  // A read-only window can look at the list and nothing else.
  const dialog = readOnly ? undefined : state.dialog;
  const fit = useCallback(() => fitSheetAroundContent(controller), [controller]);
  const changing =
    dialog?.kind === "change" ? sheets.find((sheet) => sheet.id === dialog.sheetId) : undefined;

  return (
    <>
      {panelOpen ? (
        <SheetPanel
          controller={controller}
          sheets={sheets}
          readOnly={readOnly}
          strip={strip}
          onFit={fit}
        />
      ) : null}
      {/* Says that the board's title strip data has been read. For the end-to-end tests. */}
      {strip.ready ? <span hidden data-testid="strip-ready" data-variant={strip.variant} /> : null}
      {dialog?.kind === "author" ? (
        <AuthorDialog
          name={strip.author ?? null}
          first={dialog.first}
          onSave={controller.saveAuthor}
          // Asked once: leaving the first dialog is the answer "no name" (TTL-3).
          onCancel={dialog.first ? () => controller.saveAuthor(null) : controller.closeDialog}
        />
      ) : null}
      {dialog?.kind === "place" ? (
        <PaperDialog
          heading="Add a sheet"
          confirmLabel="Place sheet"
          initial={choice}
          onConfirm={controller.place}
          onCancel={controller.closeDialog}
        />
      ) : null}
      {dialog?.kind === "change" && changing ? (
        <PaperDialog
          heading={`Paper for sheet ${changing.number}`}
          confirmLabel="Change"
          initial={changing}
          onConfirm={(paper) => controller.changePaper(changing.id, paper)}
          onCancel={controller.closeDialog}
        />
      ) : null}
      {dialog?.kind === "small-text" ? (
        <ConfirmDialog
          heading="Text would print very small"
          confirmLabel="Place the sheet anyway"
          testId="small-text-dialog"
          onConfirm={() => controller.placeFit(dialog.proposal.plan)}
          onCancel={controller.closeDialog}
        >
          <p data-testid="small-text-message">
            The smallest text would print at {points(dialog.proposal.smallestTextPt ?? 0)} pt on{" "}
            {sheetLabel(dialog.proposal.plan)}. Text under {MIN_PRINTED_TEXT_PT} pt is hard to read.
          </p>
          <p className="tb-dialog__hint">
            You can go on, or cancel and fit a sheet around a smaller selection, so that it prints
            larger.
          </p>
        </ConfirmDialog>
      ) : null}
    </>
  );
}
