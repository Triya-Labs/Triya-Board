import { useState } from "react";
import { REVISION_DESCRIPTION_MAX_LENGTH, REVISION_LABEL_MAX_LENGTH } from "@/core/limits";
import { labelProblem } from "@/core/revisions";
import { Dialog } from "@/ui/Dialog";
import { Switch } from "@/ui/kit/Switch";
import type { IssueDetails, OutsideElement, PreparedIssue, PreparedPdf } from "./controller";
import { elementName, PdfPreview } from "./PdfPreview";

const plural = (count: number, one: string, many = `${one}s`) =>
  `${count} ${count === 1 ? one : many}`;

const STEPS = ["Details", "Preview", "Issue"] as const;

/**
 * Where the issue stands (UI-15): details, then the preview, then the confirmation on the
 * preview's last line. Read as a list of steps, the current one marked.
 */
function IssueSteps({ step }: { readonly step: 0 | 1 }) {
  return (
    <ol className="tb-issue-steps" aria-label="Steps" data-testid="issue-steps">
      {STEPS.map((name, index) => (
        <li
          key={name}
          className="tb-issue-steps__step"
          data-state={index < step ? "done" : index === step ? "current" : "next"}
          aria-current={index === step ? "step" : undefined}
        >
          <span className="tb-issue-steps__number" aria-hidden="true">
            {index + 1}
          </span>
          {name}
        </li>
      ))}
    </ol>
  );
}

export interface IssueDetailsDialogProps {
  readonly details: IssueDetails;
  /** Why these details were not accepted, if they were not. */
  readonly problem: string | undefined;
  /** The labels the board's revisions have (REV-3). */
  readonly existingLabels: readonly string[];
  /** The board's number and title, as the PDF will name it. */
  readonly boardName: string | undefined;
  readonly busy: string | undefined;
  readonly onPreview: (details: IssueDetails) => void;
  readonly onCancel: () => void;
}

/**
 * Step 1 of the issue review (ARCHITECTURE §7.3 step 2, UI-15): the board, the revision's
 * label, date and change note. The label is suggested from the board's own sequence and can be
 * typed over; one the board already has is refused (REV-3).
 */
export function IssueDetailsDialog({
  details,
  problem,
  existingLabels,
  boardName,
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
  const suggested = details.label !== "" && label === details.label;

  const submit = () => {
    setChecked(true);
    if (labelFault === null && busy === undefined) onPreview({ label, date, description });
  };

  return (
    <Dialog heading="Issue revision" testId="issue-dialog" onSubmit={submit} onCancel={onCancel}>
      <IssueSteps step={0} />
      {boardName ? (
        <p className="tb-issue__board" data-testid="issue-board">
          {boardName}
        </p>
      ) : null}
      <p className="tb-dialog__hint">
        Issuing freezes the whole board as it is now and stores its PDF. You see the PDF before
        anything is stored.
      </p>
      <label className="tb-field">
        Revision
        <input
          className="tb-dialog__input"
          data-testid="issue-label"
          data-autofocus
          value={label}
          maxLength={REVISION_LABEL_MAX_LENGTH}
          autoComplete="off"
          autoCapitalize="characters"
          aria-invalid={shown ? true : undefined}
          aria-describedby={suggested ? "issue-label-hint" : undefined}
          onChange={(event) => setLabel(event.target.value)}
        />
        {suggested ? (
          <span className="tb-dialog__hint" id="issue-label-hint" data-testid="issue-suggested">
            Suggested: the next in this board's sequence.
          </span>
        ) : null}
      </label>
      {shown ? (
        <p className="tb-dialog__warning" role="alert" data-testid="issue-problem">
          {shown}
        </p>
      ) : null}
      <label className="tb-field">
        Date
        <input
          className="tb-dialog__input"
          type="date"
          data-testid="issue-date"
          value={date}
          required
          onChange={(event) => setDate(event.target.value)}
        />
      </label>
      <label className="tb-field">
        Change note (optional)
        <input
          className="tb-dialog__input"
          data-testid="issue-description"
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

/** How many sheets and pages, and what crosses an edge (SHT-6). */
function crossingCount(prepared: PreparedPdf): number {
  return prepared.pages.reduce((count, page) => count + page.crossing.length, 0);
}

/**
 * What the preview says before the pages (UI-15): the sheet count, the file name (OUT-3), what
 * crosses a sheet's edge (SHT-6), and what is on no sheet and so left out (SHT-3), with a switch
 * that lists it. The pages themselves are the PDF (REV-2): the switch never changes them.
 */
function PreviewFacts({
  prepared,
  canLeave,
  onShowOnCanvas,
  draft,
}: {
  readonly prepared: PreparedPdf;
  readonly canLeave: boolean;
  readonly onShowOnCanvas: (elementId: string) => void;
  readonly draft: boolean;
}) {
  const [showOutside, setShowOutside] = useState(false);
  const pages = prepared.pages.length;
  const crossing = crossingCount(prepared);
  const { outside } = prepared;
  return (
    <div className="tb-preview-facts" data-testid="preview-facts">
      <dl className="tb-preview-facts__list">
        <dt>Sheets</dt>
        <dd data-testid="preview-sheet-count" data-count={pages}>
          {plural(pages, "sheet")}, one page each{draft ? ", marked DRAFT" : ""}
        </dd>
        <dt>File name</dt>
        <dd className="tb-preview-facts__file" data-testid="preview-file-name">
          {prepared.pdf.fileName}
        </dd>
        <dt>Left out</dt>
        <dd data-testid="preview-outside-count" data-count={outside.length}>
          {outside.length === 0
            ? "Nothing: everything on the board is on a sheet."
            : `${plural(outside.length, "thing")} outside the sheets ${outside.length === 1 ? "is" : "are"} not in the PDF.`}
        </dd>
      </dl>
      {crossing > 0 ? (
        <p className="tb-dialog__warning" data-testid="preview-crossing-note">
          {crossing === 1
            ? "1 shape crosses the edge of its sheet and is cut off there."
            : `${crossing} shapes cross the edge of their sheet and are cut off there.`}{" "}
          They are outlined below.{" "}
          {draft
            ? "Fix them on the canvas, or download as it is."
            : "Go back to fix them, or issue the PDF as it is."}
        </p>
      ) : null}
      {outside.length > 0 ? (
        <>
          <Switch
            label="Show outside content"
            checked={showOutside}
            onChange={setShowOutside}
            testId="preview-outside-switch"
          />
          {showOutside ? (
            <OutsideList outside={outside} canLeave={canLeave} onShowOnCanvas={onShowOnCanvas} />
          ) : null}
        </>
      ) : null}
    </div>
  );
}

/** The most listed; the rest are counted. */
const OUTSIDE_LISTED = 12;

function OutsideList({
  outside,
  canLeave,
  onShowOnCanvas,
}: {
  readonly outside: readonly OutsideElement[];
  readonly canLeave: boolean;
  readonly onShowOnCanvas: (elementId: string) => void;
}) {
  const listed = outside.slice(0, OUTSIDE_LISTED);
  const more = outside.length - listed.length;
  return (
    <ul className="tb-preview__crossing tb-preview-facts__outside" data-testid="outside-list">
      {listed.map((element) => (
        <li key={element.id} data-testid="outside-item" data-type={element.type}>
          <span className="tb-preview-facts__name">
            {element.text ? `Text “${element.text.split("\n")[0]}”` : elementName(element.type)}
          </span>
          <button
            type="button"
            className="tb-button"
            data-testid="outside-show"
            disabled={!canLeave}
            onClick={() => onShowOnCanvas(element.id)}
          >
            Show on canvas
          </button>
        </li>
      ))}
      {more > 0 ? <li className="tb-dialog__hint">and {plural(more, "more")}</li> : null}
    </ul>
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
 * Step 2 of the issue review (ARCHITECTURE §7.3 step 5, UI-15): the generated PDF itself, with
 * what the preview says about it (REV-2, SHT-6), and on the last line what will be stored: the
 * label, the page count and the file name. Nothing has been stored yet; "Issue" stores it,
 * anything else leaves the board as it was.
 */
export function IssuePreviewDialog({
  prepared,
  busy,
  onConfirm,
  onBack,
  onCancel,
  onShowOnCanvas,
}: IssuePreviewDialogProps) {
  const { details, pages, pdf } = prepared;
  return (
    <Dialog
      heading="Issue revision"
      testId="preview-dialog"
      wide
      onSubmit={() => {
        if (busy === undefined) onConfirm();
      }}
      onCancel={onCancel}
    >
      <IssueSteps step={1} />
      <PreviewFacts
        prepared={prepared}
        canLeave={busy === undefined}
        onShowOnCanvas={onShowOnCanvas}
        draft={false}
      />
      <PdfPreview
        prepared={prepared}
        canLeave={busy === undefined}
        onShowOnCanvas={onShowOnCanvas}
      />
      <div className="tb-dialog__actions tb-preview__actions">
        <span className="tb-preview__summary" data-testid="preview-confirm-line">
          {busy ?? `Rev ${details.label} · ${plural(pages.length, "page")} · ${pdf.fileName}`}
        </span>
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

export interface DraftPreviewDialogProps {
  readonly prepared: PreparedPdf;
  readonly onDownload: () => void;
  readonly onCancel: () => void;
  readonly onShowOnCanvas: (elementId: string) => void;
}

/**
 * "Download draft PDF" (UI-15, REV-9): the PDF marked DRAFT, shown with the same facts as an
 * issue's preview before it is handed out. It is not a revision: nothing is stored.
 */
export function DraftPreviewDialog({
  prepared,
  onDownload,
  onCancel,
  onShowOnCanvas,
}: DraftPreviewDialogProps) {
  const { pages, pdf } = prepared;
  return (
    <Dialog
      heading="Download draft PDF"
      testId="draft-preview-dialog"
      wide
      onSubmit={onDownload}
      onCancel={onCancel}
    >
      <p className="tb-dialog__hint">
        A draft is not a revision: nothing is stored, and every page is marked DRAFT. Issue a
        revision to record the board.
      </p>
      <PreviewFacts prepared={prepared} canLeave onShowOnCanvas={onShowOnCanvas} draft />
      <PdfPreview prepared={prepared} canLeave onShowOnCanvas={onShowOnCanvas} />
      <div className="tb-dialog__actions tb-preview__actions">
        <span className="tb-preview__summary" data-testid="draft-confirm-line">
          {plural(pages.length, "page")} · {pdf.fileName}
        </span>
        <button
          type="button"
          className="tb-button"
          data-testid="draft-preview-cancel"
          onClick={onCancel}
        >
          Cancel
        </button>
        <button
          type="submit"
          className="tb-button tb-button--primary"
          data-testid="draft-preview-download"
          data-autofocus
        >
          Download draft PDF
        </button>
      </div>
    </Dialog>
  );
}
