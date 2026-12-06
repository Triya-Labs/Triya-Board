import type { SheetInfo } from "@/core/sheets";
import { TrashIcon } from "@/ui/icons";
import type { SheetsController, StripState } from "./controller";
import { StripSection } from "./StripSection";

export interface SheetPanelProps {
  readonly controller: SheetsController;
  readonly sheets: readonly SheetInfo[];
  readonly readOnly: boolean;
  /** The board's title strip. Its controls are shown once the board's data has been read. */
  readonly strip: StripState;
  /** Runs "Fit a sheet around my content". */
  readonly onFit: () => void;
}

function Arrow({ up }: { readonly up: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
      <path
        d={up ? "m6 14 6-6 6 6" : "m6 10 6 6 6-6"}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function crossingNote(count: number): string {
  return count === 1
    ? "1 shape crosses the edge and will be cut off there"
    : `${count} shapes cross the edge and will be cut off there`;
}

/**
 * The sheet list (SHT-4): the board's sheets in order. Tapping a sheet brings it into view; the
 * buttons move it up or down the list, change its paper, or remove it. The order here is the
 * order of "Sheet X of Y" and of the pages in the PDF.
 */
export function SheetPanel({ controller, sheets, readOnly, strip, onFit }: SheetPanelProps) {
  return (
    <aside className="tb-sheets" aria-label="Sheets" data-testid="sheet-panel">
      <header className="tb-sheets__header">
        <h2>Sheets</h2>
        <button
          type="button"
          className="tb-button tb-button--quiet"
          data-testid="sheet-panel-close"
          onClick={controller.closePanel}
        >
          Close
        </button>
      </header>
      {readOnly ? null : (
        <div className="tb-sheets__actions">
          <button
            type="button"
            className="tb-button tb-button--primary"
            data-testid="sheet-add"
            onClick={controller.startPlacing}
          >
            Add a sheet…
          </button>
          <button type="button" className="tb-button" data-testid="sheet-fit" onClick={onFit}>
            Fit a sheet around my content
          </button>
        </div>
      )}
      {sheets.length === 0 ? (
        <p className="tb-sheets__empty" data-testid="sheet-list-empty">
          No sheets yet. What is inside a sheet is issued; everything else on the canvas is scratch
          and never prints.
        </p>
      ) : (
        <ol className="tb-sheets__list" data-testid="sheet-list">
          {sheets.map((sheet, index) => (
            <li
              key={sheet.id}
              className="tb-sheets__item"
              data-testid="sheet-item"
              data-sheet-id={sheet.id}
              data-crossing={sheet.crossingIds.length}
            >
              <button
                type="button"
                className="tb-sheets__jump"
                data-testid="sheet-jump"
                aria-label={`Sheet ${sheet.number} of ${sheets.length}, ${sheet.label}. Show it`}
                onClick={() => controller.jumpTo(sheet.id)}
              >
                <span className="tb-sheets__number">{sheet.number}</span>
                <span className="tb-sheets__text">
                  <span className="tb-sheets__label" data-testid="sheet-label">
                    {sheet.fromPdf ? `PDF page, ${sheet.label}` : sheet.label}
                  </span>
                  {sheet.scale > 1.005 ? (
                    <span className="tb-sheets__note" data-testid="sheet-scale">
                      Prints at {Math.round(100 / sheet.scale)} % of its size on screen
                    </span>
                  ) : null}
                  {sheet.crossingIds.length > 0 ? (
                    <span
                      className="tb-sheets__note tb-sheets__note--warning"
                      data-testid="sheet-crossing"
                    >
                      {crossingNote(sheet.crossingIds.length)}
                    </span>
                  ) : null}
                </span>
              </button>
              {readOnly ? null : (
                <div className="tb-sheets__item-actions">
                  <button
                    type="button"
                    className="tb-button tb-sheets__icon-button"
                    data-testid="sheet-up"
                    aria-label={`Move sheet ${sheet.number} up`}
                    disabled={index === 0}
                    onClick={() => controller.move(sheet.id, -1)}
                  >
                    <Arrow up />
                  </button>
                  <button
                    type="button"
                    className="tb-button tb-sheets__icon-button"
                    data-testid="sheet-down"
                    aria-label={`Move sheet ${sheet.number} down`}
                    disabled={index === sheets.length - 1}
                    onClick={() => controller.move(sheet.id, 1)}
                  >
                    <Arrow up={false} />
                  </button>
                  {sheet.fromPdf ? null : (
                    // A sheet made from a PDF page has the page's size; it has no other paper.
                    <button
                      type="button"
                      className="tb-button"
                      data-testid="sheet-change"
                      aria-label={`Change the paper of sheet ${sheet.number}`}
                      onClick={() => controller.startChanging(sheet.id)}
                    >
                      Paper…
                    </button>
                  )}
                  <button
                    type="button"
                    className="tb-button tb-button--danger-quiet tb-sheets__icon-button"
                    data-testid="sheet-remove"
                    aria-label={`Remove sheet ${sheet.number}. Its content stays on the canvas`}
                    onClick={() => controller.remove(sheet.id)}
                  >
                    <TrashIcon />
                  </button>
                </div>
              )}
            </li>
          ))}
        </ol>
      )}
      {readOnly || !strip.ready ? null : <StripSection controller={controller} strip={strip} />}
    </aside>
  );
}
