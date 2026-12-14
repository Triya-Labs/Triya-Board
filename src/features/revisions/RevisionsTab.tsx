import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { RevisionRecord } from "@/core/model";
import type { OutputReadiness } from "@/core/readiness";
import { Icon } from "@/ui/icons";
import type { MenuGroup } from "@/ui/kit/Menu";
import { Menu } from "@/ui/kit/Menu";
import type { RevisionsController } from "./controller";

export interface RevisionsTabProps {
  readonly controller: RevisionsController;
  /** Whether the board has changed since its latest revision (REV-9). */
  readonly changed: boolean;
  readonly readOnly: boolean;
  /** What output the board is ready for (UI-15). Undefined until it has been measured. */
  readonly readiness: OutputReadiness | undefined;
  /** Opens a revision read-only. */
  readonly onOpen: (revisionId: string) => void;
  /** The remedies the readiness check may offer. */
  readonly onInsertPdf?: () => void;
  readonly onEmptyTrash?: () => void;
}

const plural = (count: number, one: string) => `${count} ${one}${count === 1 ? "" : "s"}`;

/**
 * The Revisions tab (UI-16): the board's history, read top down. "Working draft" first, with
 * where it stands against the latest revision and "Issue revision…"; then one row per revision,
 * the latest first, with its label, date, sheet count and change note, "Download issued PDF",
 * "Open", and a menu for the rest (REV-5 … REV-8). It is the content of the dock's Revisions
 * tab; the dock gives it its heading and its close button.
 */
export function RevisionsTab({
  controller,
  changed,
  readOnly,
  readiness,
  onOpen,
  onInsertPdf,
  onEmptyTrash,
}: RevisionsTabProps) {
  const state = useSyncExternalStore(controller.subscribe, controller.getState);
  const { revisions, busy, sheetCounts } = state;
  const working = busy !== undefined;
  const latest = revisions?.at(-1);
  const draftState = latest ? (changed ? "changed" : "issued") : "never";

  // What the board holds is measured when the tab is shown, not while drawing.
  useEffect(() => controller.measure(), [controller]);

  return (
    <div className="tb-revisions-tab" data-testid="revision-panel">
      <section
        className="tb-working-draft"
        aria-labelledby="tb-working-draft-heading"
        data-testid="working-draft"
        data-state={draftState}
      >
        <div className="tb-working-draft__head">
          <h3 id="tb-working-draft-heading" className="tb-working-draft__title">
            Working draft
          </h3>
          <span
            className="tb-working-draft__state"
            data-testid="revision-state"
            data-state={draftState}
            data-tone={draftState === "changed" ? "attention" : "muted"}
          >
            {draftState === "never"
              ? "Not issued yet"
              : draftState === "changed"
                ? `Draft · since Rev ${latest?.label}`
                : `No changes since Rev ${latest?.label}`}
          </span>
        </div>
        <p className="tb-working-draft__text">
          {draftState === "issued"
            ? "The board is as it was issued. Its PDF is the issued one."
            : "A PDF downloaded now is marked DRAFT. Issue a revision to record the board."}
        </p>
        {readiness && !readiness.issue.enabled && readiness.issue.reason ? (
          <p className="tb-working-draft__reason" data-testid="revision-issue-reason">
            {readiness.issue.reason}
          </p>
        ) : null}
        <div className="tb-working-draft__actions">
          {readOnly ? null : (
            <button
              type="button"
              className="tb-button tb-button--primary"
              data-testid="revision-issue"
              disabled={working || !revisions || readiness?.issue.enabled === false}
              onClick={() => void controller.startIssue()}
            >
              <Icon name="issue" />
              Issue revision…
            </button>
          )}
          <button
            type="button"
            className="tb-button"
            data-testid="revision-export"
            disabled={working || readiness?.download.enabled === false}
            onClick={() => void controller.exportCurrent()}
          >
            <Icon name="download" />
            {readiness?.download.label ?? "Download draft PDF"}
          </button>
          {readiness?.remedy === "insert-pdf" && onInsertPdf ? (
            <button
              type="button"
              className="tb-button"
              data-testid="revision-insert-pdf"
              onClick={onInsertPdf}
            >
              <Icon name="insert-pdf" />
              Insert PDF
            </button>
          ) : null}
          {readiness?.remedy === "empty-trash" && onEmptyTrash ? (
            <button
              type="button"
              className="tb-button"
              data-testid="revision-empty-trash"
              onClick={onEmptyTrash}
            >
              <Icon name="trash" />
              Empty Trash
            </button>
          ) : null}
        </div>
      </section>

      {revisions && revisions.length > 0 ? (
        <section aria-labelledby="tb-history-heading" className="tb-history">
          <h3 id="tb-history-heading" className="tb-history__title">
            Issued
          </h3>
          <ol className="tb-revisions__list" data-testid="revision-list">
            {[...revisions].reverse().map((revision) => (
              <RevisionRow
                key={revision.id}
                controller={controller}
                revision={revision}
                latest={revision.id === latest?.id}
                sheets={sheetCounts[revision.id]}
                readOnly={readOnly}
                busy={working}
                onOpen={onOpen}
              />
            ))}
          </ol>
        </section>
      ) : revisions ? (
        <p className="tb-history__empty" data-testid="revision-history-empty">
          No revisions yet. Each one you issue is listed here with its PDF.
        </p>
      ) : null}
    </div>
  );
}

interface RevisionRowProps {
  readonly controller: RevisionsController;
  readonly revision: RevisionRecord;
  readonly latest: boolean;
  /** Undefined until counted. */
  readonly sheets: number | undefined;
  readonly readOnly: boolean;
  readonly busy: boolean;
  readonly onOpen: (revisionId: string) => void;
}

/** One issued revision (UI-16): what it is, its PDF, and its actions. */
function RevisionRow({
  controller,
  revision,
  latest,
  sheets,
  readOnly,
  busy,
  onOpen,
}: RevisionRowProps) {
  const more = useRef<HTMLButtonElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  const groups: MenuGroup[] = readOnly
    ? []
    : [
        {
          items: [
            {
              id: "revision-describe",
              label: "Correct the change note…",
              icon: "rename",
              onSelect: () => controller.startDescribing(revision.id),
            },
          ],
        },
        {
          label: "Restore",
          items: [
            {
              id: "revision-restore",
              label: "Restore into this board…",
              icon: "restore",
              onSelect: () => controller.startRestoring(revision.id),
            },
            {
              id: "revision-new-board",
              label: "Open as a new board",
              icon: "new-board",
              onSelect: () => void controller.openAsNewBoard(revision.id),
            },
          ],
        },
      ];
  // Only the latest revision can be withdrawn (REV-6).
  if (!readOnly && latest) {
    groups.push({
      items: [
        {
          id: "revision-withdraw",
          label: "Withdraw…",
          icon: "trash",
          danger: true,
          onSelect: () => controller.startWithdrawing(revision.id),
        },
      ],
    });
  }

  return (
    <li
      className="tb-revisions__item"
      data-testid="revision-item"
      data-label={revision.label}
      data-latest={latest}
    >
      <div className="tb-revisions__summary">
        <span className="tb-revisions__label">{revision.label}</span>
        <span className="tb-revisions__text">
          <span className="tb-revisions__meta">
            <span data-testid="revision-date">{revision.date}</span>
            {sheets === undefined ? null : (
              <span data-testid="revision-sheets" data-count={sheets}>
                {plural(sheets, "sheet")}
              </span>
            )}
          </span>
          {revision.description ? (
            <span className="tb-revisions__note" data-testid="revision-description">
              {revision.description}
            </span>
          ) : null}
        </span>
        {groups.length > 0 ? (
          <button
            ref={more}
            type="button"
            className="tb-icon-button"
            data-testid="revision-actions"
            aria-label={`More for Rev ${revision.label}`}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            disabled={busy}
            onClick={() => setMenuOpen((open) => !open)}
          >
            <Icon name="more" />
          </button>
        ) : null}
      </div>
      <div className="tb-revisions__buttons">
        <button
          type="button"
          className="tb-button"
          data-testid="revision-download"
          disabled={busy}
          onClick={() => void controller.exportStored(revision.id)}
        >
          <Icon name="download" />
          Download issued PDF
        </button>
        <button
          type="button"
          className="tb-button"
          data-testid="revision-open"
          aria-label={`Open Rev ${revision.label} read-only`}
          disabled={busy}
          onClick={() => onOpen(revision.id)}
        >
          Open
        </button>
      </div>
      {menuOpen ? (
        <Menu
          anchor={more}
          label={`Rev ${revision.label}`}
          align="end"
          testId="revision-menu"
          groups={groups}
          onClose={() => setMenuOpen(false)}
        />
      ) : null}
    </li>
  );
}
