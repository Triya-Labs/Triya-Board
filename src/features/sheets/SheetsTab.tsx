import type { PointerEvent as ReactPointerEvent } from "react";
import { useId, useRef, useState, useSyncExternalStore } from "react";
import type { SheetInfo } from "@/core/sheets";
import { Icon } from "@/ui/icons";
import { Button } from "@/ui/kit/Button";
import type { SheetsController } from "./controller";
import { dragPlaces, fitReason, paperChip } from "./labels";
import { fitSheetAroundContent } from "./SheetsUi";
import { StripSection } from "./StripSection";

export interface SheetsTabProps {
  readonly controller: SheetsController;
  readonly readOnly: boolean;
  /** Opens the PDF insert dialog: another way to start a sheet, from a PDF page (IN-3). */
  readonly onInsertPdf?: () => void;
}

function crossingNote(count: number): string {
  return count === 1
    ? "1 shape crosses the edge and will be cut off there"
    : `${count} shapes cross the edge and will be cut off there`;
}

/**
 * The dock's Sheets tab (UI-12, SHT-4): the next step on top ("Add sheet", "Fit to drawing"),
 * the board's sheets in order, the board's title strip and its author line. Tapping a sheet
 * brings it into view; its handle drags it to another place in the list, and its arrows move it
 * one place, for those who do not drag. The order here is the order of "Sheet X of Y" and of the
 * pages in the PDF.
 */
export function SheetsTab({ controller, readOnly, onInsertPdf }: SheetsTabProps) {
  const state = useSyncExternalStore(controller.subscribe, controller.getState);
  const { sheets, strip, blank } = state;
  const reasonId = useId();
  const headingId = useId();
  const reason = fitReason(blank);

  return (
    <section className="tb-sheets" aria-labelledby={headingId} data-testid="sheet-panel">
      <h2
        id={headingId}
        className="tb-dock-heading"
        tabIndex={-1}
        data-dock-focus={readOnly ? "" : undefined}
      >
        Sheets
      </h2>
      {readOnly ? null : (
        <div className="tb-sheets__actions">
          <Button
            variant="primary"
            icon="sheet"
            data-testid="sheet-add"
            data-dock-focus=""
            onClick={controller.startPlacing}
          >
            Add sheet
          </Button>
          <Button
            icon="sheets"
            data-testid="sheet-fit"
            disabled={reason !== null}
            aria-describedby={reason ? reasonId : undefined}
            onClick={() => fitSheetAroundContent(controller)}
          >
            Fit to drawing
          </Button>
          {reason ? (
            <p id={reasonId} className="tb-sheets__reason" data-testid="sheet-fit-reason">
              {reason}
            </p>
          ) : null}
        </div>
      )}
      {sheets.length === 0 ? (
        <p className="tb-sheets__empty" data-testid="sheet-list-empty">
          No sheets yet. What is inside a sheet is issued; everything else on the canvas is scratch
          and never prints.
        </p>
      ) : (
        <SheetList controller={controller} sheets={sheets} readOnly={readOnly} />
      )}
      {readOnly || !onInsertPdf ? null : (
        <div className="tb-sheets__insert">
          <Button
            variant="quiet"
            icon="insert-pdf"
            data-testid="sheet-insert-pdf"
            onClick={onInsertPdf}
          >
            Insert PDF…
          </Button>
          <span className="tb-sheets__hint">Starts a sheet from each page you choose.</span>
        </div>
      )}
      {readOnly || !strip.ready ? null : <StripSection controller={controller} strip={strip} />}
    </section>
  );
}

/** A sheet being dragged by its handle: which, from where, and how far it would move now. */
interface Drag {
  readonly sheetId: string;
  readonly from: number;
  readonly pointerId: number;
  readonly startY: number;
  readonly offset: number;
  readonly places: number;
}

function SheetList({
  controller,
  sheets,
  readOnly,
}: {
  readonly controller: SheetsController;
  readonly sheets: readonly SheetInfo[];
  readonly readOnly: boolean;
}) {
  const list = useRef<HTMLOListElement>(null);
  const [drag, setDragState] = useState<Drag>();
  // The drag as the pointer handlers see it, at once: a move or the release can come before
  // React has rendered the last change (a quick flick), and must not be lost.
  const current = useRef<Drag | undefined>(undefined);
  const setDrag = (next: Drag | undefined) => {
    current.current = next;
    setDragState(next);
  };

  const middles = (): number[] =>
    [...(list.current?.querySelectorAll<HTMLElement>("[data-testid=sheet-item]") ?? [])].map(
      (row) => {
        const box = row.getBoundingClientRect();
        return box.top + box.height / 2;
      },
    );

  const startDrag = (event: ReactPointerEvent<HTMLElement>, sheetId: string, from: number) => {
    if (event.button !== 0) return;
    event.preventDefault();
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // A pointer the browser no longer tracks (it was cancelled): the moves still come here.
    }
    setDrag({
      sheetId,
      from,
      pointerId: event.pointerId,
      startY: event.clientY,
      offset: 0,
      places: 0,
    });
  };
  const moveDrag = (event: ReactPointerEvent<HTMLElement>) => {
    const drag = current.current;
    if (!drag || event.pointerId !== drag.pointerId) return;
    setDrag({
      ...drag,
      offset: event.clientY - drag.startY,
      places: dragPlaces(drag.from, event.clientY, middles()),
    });
  };
  const endDrag = (event: ReactPointerEvent<HTMLElement>, drop: boolean) => {
    const drag = current.current;
    if (!drag || event.pointerId !== drag.pointerId) return;
    setDrag(undefined);
    if (drop && drag.places !== 0) controller.move(drag.sheetId, drag.places);
  };

  return (
    <ol className="tb-sheets__list" data-testid="sheet-list" ref={list}>
      {sheets.map((sheet, index) => {
        const dragged = drag?.sheetId === sheet.id;
        return (
          <li
            key={sheet.id}
            className="tb-sheets__item"
            data-testid="sheet-item"
            data-sheet-id={sheet.id}
            data-crossing={sheet.crossingIds.length}
            data-dragging={dragged || undefined}
            style={dragged ? { transform: `translateY(${drag.offset}px)` } : undefined}
          >
            {readOnly ? null : (
              <span
                className="tb-sheets__handle"
                data-testid="sheet-handle"
                aria-hidden="true"
                title="Drag to another place in the list"
                onPointerDown={(event) => startDrag(event, sheet.id, index)}
                onPointerMove={moveDrag}
                onPointerUp={(event) => endDrag(event, true)}
                onPointerCancel={(event) => endDrag(event, false)}
              >
                <Icon name="drag-handle" />
              </span>
            )}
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
                {sheet.fromPdf ? (
                  // A sheet made from a PDF page has the page's size; it has no other paper.
                  <span className="tb-sheets__chip" data-testid="sheet-paper">
                    PDF page
                  </span>
                ) : (
                  <button
                    type="button"
                    className="tb-sheets__chip tb-sheets__chip--button"
                    data-testid="sheet-change"
                    aria-label={`Paper of sheet ${sheet.number}: ${sheet.label}. Change it`}
                    onClick={() => controller.startChanging(sheet.id)}
                  >
                    {paperChip(sheet.size, sheet.orientation)}
                    <Icon name="chevron" size={16} />
                  </button>
                )}
                <span className="tb-sheets__spacer" />
                <button
                  type="button"
                  className="tb-icon-button tb-sheets__up"
                  data-testid="sheet-up"
                  aria-label={`Move sheet ${sheet.number} up`}
                  title="Move up"
                  disabled={index === 0}
                  onClick={() => controller.move(sheet.id, -1)}
                >
                  <Icon name="chevron" />
                </button>
                <button
                  type="button"
                  className="tb-icon-button tb-sheets__down"
                  data-testid="sheet-down"
                  aria-label={`Move sheet ${sheet.number} down`}
                  title="Move down"
                  disabled={index === sheets.length - 1}
                  onClick={() => controller.move(sheet.id, 1)}
                >
                  <Icon name="chevron" />
                </button>
                <button
                  type="button"
                  className="tb-icon-button tb-sheets__remove"
                  data-testid="sheet-remove"
                  aria-label={`Remove sheet ${sheet.number}. Its content stays on the canvas`}
                  title="Remove the sheet (its drawing stays)"
                  onClick={() => controller.remove(sheet.id)}
                >
                  <Icon name="trash" />
                </button>
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
