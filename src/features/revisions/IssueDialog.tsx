import { useState } from "react";
import { REVISION_DESCRIPTION_MAX_LENGTH, REVISION_LABEL_MAX_LENGTH } from "@/core/limits";
import { labelProblem } from "@/core/revisions";
import { Dialog } from "@/ui/Dialog";
import type { IssueDetails, PreparedIssue } from "./controller";
import { PdfPreview } from "./PdfPreview";

export interface IssueDetailsDialogProps {
  readonly details: IssueDetails;
  /** Why these details were not accepted, if they were not. */
  readonly problem: string | undefined;
  /** The labels the board's revisions have (REV-3). */
  readonly existingLabels: readonly string[];
  readonly busy: string | undefined;
  readonly onPreview: (details: IssueDetails) => void;
  readonly onCancel: () => void;
}

/**
 * Step 2 of issuing (ARCHITECTURE §7.3): the revision's label, date and description. The label
 * is suggested from the board's own sequence and can be typed over; one the board already has
 * is refused (REV-3).
 */
export function IssueDetailsDialog({
  details,
  problem,
  existingLabels,
  busy,
  onPreview,
  onCancel,
}: IssueDetailsDialogProps) {
  const [label, setLabel] = useState(details.label);
  const [date, setDate] = useState(details.date);
  const [description, setDescription] = useState(details.description);
  // A label that was refused stays refused until it is changed.
  const [checked, setChecked] = useState(problem !== undefined);

  const labelFault = labelProblem(label, existingLabels);
  const duplicate = labelFault !== null && label.trim() !== "";
  const shown = duplicate || checked ? (labelFault ?? (checked ? problem : undefined)) : undefined;

  const submit = () => {
    setChecked(true);
    if (labelFault === null && busy === undefined) onPreview({ label, date, description });
  };

  return (
    <Dialog heading="Issue revision" testId="issue-dialog" onSubmit={submit} onCancel={onCancel}>
      <p className="tb-dialog__hint">
        Issuing freezes the whole board as it is now and stores its PDF. You see the PDF before
        anything is stored.
      </p>
      <label className="tb-field">
        Revision
        <input
          className="tb-dialog__input"
          data-testid="revision-label"
          data-autofocus
          value={label}
          maxLength={REVISION_LABEL_MAX_LENGTH}
          autoComplete="off"
          autoCapitalize="characters"
          aria-invalid={shown ? true : undefined}
          onChange={(event) => setLabel(event.target.value)}
        />
      </label>
      {shown ? (
        <p className="tb-dialog__warning" role="alert" data-testid="revision-problem">
          {shown}
        </p>
      ) : null}
      <label className="tb-field">
        Date
        <input
          className="tb-dialog__input"
          type="date"
          data-testid="revision-date"
          value={date}
          required
          onChange={(event) => setDate(event.target.value)}
        />
      </label>
      <label className="tb-field">
        Description (optional)
        <input
          className="tb-dialog__input"
          data-testid="revision-description"
          value={description}
          maxLength={REVISION_DESCRIPTION_MAX_LENGTH}
          autoComplete="off"
          placeholder="Issued for review"
          onChange={(event) => setDescription(event.target.value)}
        />
      </label>
      <div className="tb-dialog__actions">
        {busy ? (
          <span
            className="tb-dialog__hint tb-revisions__busy"
            role="status"
            data-testid="issue-busy"
          >
            {busy}
          </span>
        ) : null}
        <button type="button" className="tb-button" data-testid="issue-cancel" onClick={onCancel}>
          Cancel
        </button>
        <button
          type="submit"
          className="tb-button tb-button--primary"
          data-testid="issue-preview"
          disabled={busy !== undefined}
        >
          Preview the PDF
        </button>
      </div>
    </Dialog>
  );
}

export interface IssuePreviewDialogProps {
  readonly prepared: PreparedIssue;
  readonly busy: string | undefined;
  readonly onConfirm: () => void;
  readonly onBack: () => void;
  readonly onCancel: () => void;
  readonly onShowOnCanvas: (elementId: string) => void;
}

/**
 * Step 5 of issuing: the generated PDF itself, with what crosses a sheet's edge flagged (REV-2,
 * SHT-6). Nothing has been stored yet; "Issue" stores it, anything else leaves the board as it
 * was.
 */
export function IssuePreviewDialog({
  prepared,
  busy,
  onConfirm,
  onBack,
  onCancel,
  onShowOnCanvas,
}: IssuePreviewDialogProps) {
  const { details, pdf, pages } = prepared;
  const crossing = pages.reduce((count, page) => count + page.crossing.length, 0);
  return (
    <Dialog
      heading={`Rev ${details.label}: the PDF that will be issued`}
      testId="preview-dialog"
      wide
      onSubmit={() => {
        if (busy === undefined) onConfirm();
      }}
      onCancel={onCancel}
    >
      <p className="tb-dialog__hint" data-testid="preview-file-name">
        {pdf.fileName}
      </p>
      {crossing > 0 ? (
        <p className="tb-dialog__warning" data-testid="preview-crossing-note">
          {crossing === 1
            ? "1 shape crosses the edge of its sheet and is cut off there."
            : `${crossing} shapes cross the edge of their sheet and are cut off there.`}{" "}
          They are outlined below. Go back to fix them, or issue the PDF as it is.
        </p>
      ) : null}
      <PdfPreview
        prepared={prepared}
        canLeave={busy === undefined}
        onShowOnCanvas={onShowOnCanvas}
      />
      <div className="tb-dialog__actions tb-preview__actions">
        {busy ? (
          <span className="tb-dialog__hint tb-revisions__busy" role="status">
            {busy}
          </span>
        ) : null}
        <button
          type="button"
          className="tb-button tb-button--quiet"
          data-testid="preview-back"
          disabled={busy !== undefined}
          onClick={onBack}
        >
          Back
        </button>
        <button
          type="button"
          className="tb-button"
          data-testid="preview-cancel"
          disabled={busy !== undefined}
          onClick={onCancel}
        >
          Cancel
        </button>
        <button
          type="submit"
          className="tb-button tb-button--primary"
          data-testid="preview-confirm"
          data-autofocus
          disabled={busy !== undefined}
        >
          Issue Rev {details.label}
        </button>
      </div>
    </Dialog>
  );
}
