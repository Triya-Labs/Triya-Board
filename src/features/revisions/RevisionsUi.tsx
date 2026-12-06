import "./revisions.css";
import { useState, useSyncExternalStore } from "react";
import { useLocation } from "wouter";
import { REVISION_DESCRIPTION_MAX_LENGTH } from "@/core/limits";
import type { RevisionRecord } from "@/core/model";
import type { SheetAction } from "@/ui/ActionSheet";
import { ActionSheet } from "@/ui/ActionSheet";
import { ConfirmDialog } from "@/ui/ConfirmDialog";
import { Dialog } from "@/ui/Dialog";
import type { RevisionsController } from "./controller";
import { IssueDetailsDialog, IssuePreviewDialog } from "./IssueDialog";

export interface RevisionsUiProps {
  readonly controller: RevisionsController;
  readonly boardId: string;
  /** The hash of the draft as it is stored now, and as it was at the latest issue (REV-9). */
  readonly draftHash: string | undefined;
  readonly issuedHash: string | null | undefined;
  readonly readOnly: boolean;
}

/**
 * Triya Board's revision screens on the editor: the draft banner (REV-9), the revision list and
 * the dialogs of the issue flow. Which of them is open is the controller's state, so the canvas
 * menu and the board bar can open them too.
 */
export function RevisionsUi({
  controller,
  boardId,
  draftHash,
  issuedHash,
  readOnly,
}: RevisionsUiProps) {
  const state = useSyncExternalStore(controller.subscribe, controller.getState);
  const [, navigate] = useLocation();
  const { revisions, busy } = state;
  // A read-only window can look at the list and take PDFs, and nothing else.
  const dialog = readOnly && state.dialog?.kind !== "no-sheet" ? undefined : state.dialog;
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
      {changed ? (
        <div className="tb-draft-banner" role="status" data-testid="draft-banner">
          Draft – changes since Rev {latest.label}
        </div>
      ) : null}
      {busy && !dialog ? (
        <div className="tb-revisions-busy" role="status" data-testid="revisions-busy">
          {busy}
        </div>
      ) : null}
      {state.panelOpen ? (
        <RevisionPanel
          controller={controller}
          revisions={revisions}
          readOnly={readOnly}
          busy={busy !== undefined}
          state={latest ? (changed ? "changed" : "issued") : "never"}
          onOpen={(revisionId) => navigate(`/b/${boardId}/r/${revisionId}`)}
        />
      ) : null}
      {dialog?.kind === "no-sheet" ? (
        readOnly ? (
          <ConfirmDialog
            heading="This board has no sheet yet"
            confirmLabel="OK"
            testId="no-sheet-dialog"
            onConfirm={controller.closeDialog}
            onCancel={controller.closeDialog}
          >
            <p>A PDF has one page for each sheet, and this board has none.</p>
          </ConfirmDialog>
        ) : (
          <ConfirmDialog
            heading="This board has no sheet yet"
            confirmLabel="Fit a sheet around my content"
            testId="no-sheet-dialog"
            onConfirm={controller.fitFirst}
            onCancel={controller.closeDialog}
          >
            <p>
              {dialog.purpose === "issue"
                ? "A revision is issued as a PDF with one page for each sheet. What is inside a sheet is issued; everything else is scratch."
                : "A PDF has one page for each sheet. What is inside a sheet is printed; everything else is scratch."}
            </p>
            <p className="tb-dialog__hint">
              Fit a sheet around what you have drawn, check it, and then{" "}
              {dialog.purpose === "issue" ? "issue the revision" : "export the PDF"}.
            </p>
          </ConfirmDialog>
        )
      ) : null}
      {dialog?.kind === "issue" && revisions ? (
        <IssueDetailsDialog
          // A refusal is a new look at the same dialog, with what was typed.
          key={`${dialog.details.label}|${dialog.problem ?? ""}`}
          details={dialog.details}
          problem={dialog.problem}
          existingLabels={revisions.map((revision) => revision.label)}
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
      heading={`Description of Rev ${revision.label}`}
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
        Description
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

interface RevisionPanelProps {
  readonly controller: RevisionsController;
  readonly revisions: readonly RevisionRecord[] | undefined;
  readonly readOnly: boolean;
  readonly busy: boolean;
  /** Whether the board was ever issued, and whether it has changed since. */
  readonly state: "never" | "issued" | "changed";
  readonly onOpen: (revisionId: string) => void;
}

/**
 * The revision list (REV-5 … REV-8): the board's revisions, the latest first. Tapping one opens
 * its actions, in place of a context menu a finger cannot open.
 */
function RevisionPanel({
  controller,
  revisions,
  readOnly,
  busy,
  state,
  onOpen,
}: RevisionPanelProps) {
  const [chosenId, setChosenId] = useState<string>();
  const chosen = revisions?.find((revision) => revision.id === chosenId);
  const latest = revisions?.at(-1);

  const actionsFor = (revision: RevisionRecord): SheetAction[] => {
    const then = (action: () => void) => () => {
      setChosenId(undefined);
      action();
    };
    const actions: SheetAction[] = [
      { id: "open", label: "Open read-only", onSelect: then(() => onOpen(revision.id)) },
      {
        id: "export",
        label: "Export the issued PDF",
        onSelect: then(() => void controller.exportStored(revision.id)),
      },
    ];
    if (readOnly) return actions;
    actions.push(
      {
        id: "describe",
        label: "Correct the description…",
        onSelect: then(() => controller.startDescribing(revision.id)),
      },
      {
        id: "restore",
        label: "Restore into this board…",
        onSelect: then(() => controller.startRestoring(revision.id)),
      },
      {
        id: "new-board",
        label: "Open as a new board",
        onSelect: then(() => void controller.openAsNewBoard(revision.id)),
      },
    );
    // Only the latest revision can be withdrawn (REV-6).
    if (revision.id === latest?.id) {
      actions.push({
        id: "withdraw",
        label: "Withdraw…",
        danger: true,
        onSelect: then(() => controller.startWithdrawing(revision.id)),
      });
    }
    return actions;
  };

  return (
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
      <div className="tb-revisions__actions">
        {readOnly ? null : (
          <button
            type="button"
            className="tb-button tb-button--primary"
            data-testid="revision-issue"
            disabled={busy || !revisions}
            onClick={() => void controller.startIssue()}
          >
            Issue revision…
          </button>
        )}
        <button
          type="button"
          className="tb-button"
          data-testid="revision-export"
          disabled={busy}
          onClick={() => void controller.exportCurrent()}
        >
          Export PDF
        </button>
      </div>
      <p className="tb-revisions__state" data-testid="revision-state" data-state={state}>
        {state === "never"
          ? "Not issued yet. A PDF exported now is marked DRAFT."
          : state === "changed"
            ? `Changed since Rev ${latest?.label}. A PDF exported now is marked DRAFT.`
            : `No changes since Rev ${latest?.label}. Export PDF gives the issued PDF.`}
      </p>
      {revisions && revisions.length > 0 ? (
        <ol className="tb-revisions__list" data-testid="revision-list">
          {[...revisions].reverse().map((revision) => (
            <li
              key={revision.id}
              className="tb-revisions__item"
              data-testid="revision-item"
              data-label={revision.label}
              data-latest={revision.id === latest?.id}
            >
              <button
                type="button"
                className="tb-revisions__row"
                data-testid="revision-actions"
                aria-label={`Rev ${revision.label}, ${revision.date}. Actions`}
                disabled={busy}
                onClick={() => setChosenId(revision.id)}
              >
                <span className="tb-revisions__label">{revision.label}</span>
                <span className="tb-revisions__text">
                  <span className="tb-revisions__date" data-testid="revision-date">
                    {revision.date}
                  </span>
                  {revision.description ? (
                    <span className="tb-revisions__note" data-testid="revision-description">
                      {revision.description}
                    </span>
                  ) : null}
                </span>
              </button>
            </li>
          ))}
        </ol>
      ) : null}
      {chosen ? (
        <ActionSheet
          heading={`Rev ${chosen.label}`}
          actions={actionsFor(chosen)}
          onClose={() => setChosenId(undefined)}
        />
      ) : null}
    </aside>
  );
}
