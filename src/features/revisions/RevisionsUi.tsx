import "./revisions.css";
import { useState, useSyncExternalStore } from "react";
import { useLocation } from "wouter";
import { REVISION_DESCRIPTION_MAX_LENGTH } from "@/core/limits";
import type { RevisionRecord } from "@/core/model";
import type { OutputReadiness } from "@/core/readiness";
import { ConfirmDialog } from "@/ui/ConfirmDialog";
import { Dialog } from "@/ui/Dialog";
import { Icon } from "@/ui/icons";
import { CasualExportDialog } from "./CasualExportDialog";
import type { RevisionsController } from "./controller";
import { DraftPreviewDialog, IssueDetailsDialog, IssuePreviewDialog } from "./IssueDialog";
import { RevisionsTab } from "./RevisionsTab";

export interface RevisionsUiProps {
  readonly controller: RevisionsController;
  readonly boardId: string;
  /** The hash of the draft as it is stored now, and as it was at the latest issue (REV-9). */
  readonly draftHash: string | undefined;
  readonly issuedHash: string | null | undefined;
  readonly readOnly: boolean;
  /** The board's number and title, for the issue's details. */
  readonly boardName?: string;
  /** What output the board is ready for (UI-15). */
  readonly readiness?: OutputReadiness;
  readonly onInsertPdf?: () => void;
  readonly onEmptyTrash?: () => void;
  /**
   * Whether the revision list is shown here, in a panel of its own. False once the editor shows
   * `RevisionsTab` in its dock.
   */
  readonly ownPanel?: boolean;
}

/**
 * Triya Board's revision screens on the editor: the revision list and the dialogs of the issue
 * flow. The draft state (REV-9) is shown by the editor's document island. Which of them is open is the controller's state, so the canvas
 * menu and the board bar can open them too.
 */
export function RevisionsUi({
  controller,
  boardId,
  draftHash,
  issuedHash,
  readOnly,
  boardName,
  readiness,
  onInsertPdf,
  onEmptyTrash,
  ownPanel = true,
}: RevisionsUiProps) {
  const state = useSyncExternalStore(controller.subscribe, controller.getState);
  const [, navigate] = useLocation();
  const { revisions, busy } = state;
  // A read-only window can look at the list and take PDFs, and nothing else.
  const dialog =
    readOnly && state.dialog?.kind !== "casual-export" && state.dialog?.kind !== "draft-preview"
      ? undefined
      : state.dialog;
  const latest = revisions?.at(-1);
  const changed =
    latest !== undefined &&
    draftHash !== undefined &&
    issuedHash != null &&
    draftHash !== issuedHash;

  return (
    <>
      {/* Says that the board's revisions have been read. For the end-to-end tests. */}
      {revisions ? (
        <span hidden data-testid="revisions-ready" data-count={revisions.length} />
      ) : null}
      {busy && !dialog ? (
        <div className="tb-revisions-busy" role="status" data-testid="revisions-busy">
          {busy}
        </div>
      ) : null}
      {ownPanel && state.panelOpen ? (
        <aside className="tb-revisions" aria-label="Revisions" data-testid="revision-panel">
          <header className="tb-revisions__header">
            <h2>Revisions</h2>
            <button
              type="button"
              className="tb-button tb-button--quiet"
              data-testid="revision-panel-close"
              onClick={controller.closePanel}
            >
              Close
            </button>
          </header>
          <RevisionsTab
            controller={controller}
            changed={changed}
            readOnly={readOnly}
            readiness={readiness}
            onOpen={(revisionId) => navigate(`/b/${boardId}/r/${revisionId}`)}
            onInsertPdf={onInsertPdf}
            onEmptyTrash={onEmptyTrash}
          />
        </aside>
      ) : null}
      {dialog?.kind === "no-sheet" ? (
        <Dialog
          heading="Issue revision: add a sheet first"
          testId="no-sheet-dialog"
          onSubmit={controller.fitFirst}
          onCancel={controller.closeDialog}
        >
          <p>
            A revision is issued as a PDF with one page for each sheet. What is on a sheet is
            issued; everything else is scratch.
          </p>
          <p className="tb-dialog__hint">
            Fit a sheet around what you have drawn, or place one yourself. The issue carries on once
            the sheet is there.
          </p>
          <div className="tb-dialog__actions">
            <button
              type="button"
              className="tb-button"
              data-testid="confirm-cancel"
              onClick={controller.closeDialog}
            >
              Cancel
            </button>
            <button
              type="button"
              className="tb-button"
              data-testid="no-sheet-place"
              onClick={controller.placeFirst}
            >
              <Icon name="sheet" />
              Place sheet…
            </button>
            <button type="submit" className="tb-button tb-button--primary" data-testid="confirm-ok">
              <Icon name="sheets" />
              Fit to drawing
            </button>
          </div>
        </Dialog>
      ) : null}
      {dialog?.kind === "draft-preview" ? (
        <DraftPreviewDialog
          prepared={dialog.prepared}
          onDownload={controller.downloadDraft}
          onCancel={controller.closeDialog}
          onShowOnCanvas={controller.showOnCanvas}
        />
      ) : null}
      {dialog?.kind === "casual-export" ? (
        <CasualExportDialog
          offer={dialog.offer}
          busy={busy}
          canFit={!readOnly}
          onExport={(choice) => void controller.exportCasual(choice)}
          onFit={controller.fitFirst}
          onCancel={controller.closeDialog}
        />
      ) : null}
      {dialog?.kind === "issue" && revisions ? (
        <IssueDetailsDialog
          // A refusal is a new look at the same dialog, with what was typed.
          key={`${dialog.details.label}|${dialog.problem ?? ""}`}
          details={dialog.details}
          problem={dialog.problem}
          existingLabels={revisions.map((revision) => revision.label)}
          boardName={boardName}
          busy={busy}
          onPreview={(details) => void controller.preview(details)}
          onCancel={controller.closeDialog}
        />
      ) : null}
      {dialog?.kind === "preview" ? (
        <IssuePreviewDialog
          prepared={dialog.prepared}
          busy={busy}
          onConfirm={() => void controller.confirmIssue()}
          onBack={controller.backToDetails}
          onCancel={controller.closeDialog}
          onShowOnCanvas={controller.showOnCanvas}
        />
      ) : null}
      {dialog?.kind === "describe" ? (
        <DescribeDialog
          revision={dialog.revision}
          busy={busy !== undefined}
          onSave={(description) => void controller.saveDescription(description)}
          onCancel={controller.closeDialog}
        />
      ) : null}
      {dialog?.kind === "withdraw" ? (
        <ConfirmDialog
          heading={`Withdraw Rev ${dialog.revision.label}?`}
          confirmLabel={`Withdraw Rev ${dialog.revision.label}`}
          danger
          testId="withdraw-dialog"
          onConfirm={() => void controller.confirmWithdraw()}
          onCancel={controller.closeDialog}
        >
          <p>
            Rev {dialog.revision.label} and its PDF move to the Trash, where they stay for 30 days.
            The label {dialog.revision.label} is free again.
          </p>
          <p className="tb-dialog__hint">What is on the canvas is not changed.</p>
        </ConfirmDialog>
      ) : null}
      {dialog?.kind === "restore" ? (
        <ConfirmDialog
          heading={`Restore Rev ${dialog.revision.label} into this board?`}
          confirmLabel={`Restore Rev ${dialog.revision.label}`}
          testId="restore-dialog"
          onConfirm={() => void controller.confirmRestore()}
          onCancel={controller.closeDialog}
        >
          <p>
            The canvas goes back to the board as it was issued at Rev {dialog.revision.label}. The
            draft as it is now moves to the Trash, where it stays for 30 days.
          </p>
          <p className="tb-dialog__hint">
            The board keeps all its revisions, and the next one continues the sequence.
          </p>
        </ConfirmDialog>
      ) : null}
    </>
  );
}

interface DescribeDialogProps {
  readonly revision: RevisionRecord;
  readonly busy: boolean;
  readonly onSave: (description: string) => void;
  readonly onCancel: () => void;
}

/**
 * Corrects a revision's description, the one thing about an issued revision that can change
 * (REV-5). Its label and date are shown and cannot be typed in.
 */
function DescribeDialog({ revision, busy, onSave, onCancel }: DescribeDialogProps) {
  const [description, setDescription] = useState(revision.description);
  return (
    <Dialog
      heading={`Change note of Rev ${revision.label}`}
      testId="describe-dialog"
      onSubmit={() => {
        if (!busy) onSave(description);
      }}
      onCancel={onCancel}
    >
      <dl className="tb-revisions__facts">
        <dt>Revision</dt>
        <dd data-testid="describe-label">{revision.label}</dd>
        <dt>Date</dt>
        <dd data-testid="describe-date">{revision.date}</dd>
      </dl>
      <label className="tb-field">
        Change note
        <input
          className="tb-dialog__input"
          data-testid="describe-text"
          data-autofocus
          value={description}
          maxLength={REVISION_DESCRIPTION_MAX_LENGTH}
          autoComplete="off"
          onChange={(event) => setDescription(event.target.value)}
        />
        <span className="tb-dialog__hint">
          The revision and its date are fixed. The PDF that was issued is not changed either.
        </span>
      </label>
      <div className="tb-dialog__actions">
        <button
          type="button"
          className="tb-button"
          data-testid="describe-cancel"
          onClick={onCancel}
        >
          Cancel
        </button>
        <button
          type="submit"
          className="tb-button tb-button--primary"
          data-testid="describe-save"
          disabled={busy}
        >
          Save
        </button>
      </div>
    </Dialog>
  );
}
