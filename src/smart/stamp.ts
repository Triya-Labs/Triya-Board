import {
  STAMP_CELL_MM,
  STAMP_HEIGHT_MM,
  STAMP_INSET_MM,
  TITLE_STRIP_CELL_PADDING_MM,
  TITLE_STRIP_LABEL_PT,
  TITLE_STRIP_VALUE_PT,
} from "@/core/limits";
import type { Rect, Size } from "@/core/sheets";
import { mmToUnits, ptToUnits } from "@/core/sheets";
import type { Builder, MeasureText, PartSheet, StripElement, StripFields } from "./titleStrip";
import { addBox, addLine, addText, STRIP_LABELS, sizeOf, unlessUnmeasurable } from "./titleStrip";

/**
 * The stamp on a sheet made from a PDF page (TTL-4, ARCHITECTURE §6.3): a compact box with the
 * document number, the revision, the date and "MARKED-UP", in place of the title strip, which
 * would cover the page's own title block. Like the strip it is made of ordinary elements tagged
 * `kind: "stamp"` and sized on paper, so it prints the same size at any sheet scale.
 *
 * Unlike the strip it is not locked: the user can drag it, as one group, to a clear part of the
 * page. Where its outline is, is where the stamp is; everything else on it is laid out from
 * there, and what is written on it is put back if it was edited.
 */

/** What the stamp says. */
export type StampFields = Pick<StripFields, "number" | "revision" | "date">;

/** The word that says the sheet is someone's mark-up of another document. */
export const MARKED_UP = "MARKED-UP";

/** The part whose place is the stamp's place. */
export const STAMP_ANCHOR_PART = "frame";

type StampField = "number" | "revision" | "date";

const present = (value: string | null): value is string => value !== null && value.trim() !== "";

/** The cells left to right, in millimetres on paper. A blank number leaves no cell (TTL-4). */
function stampCells(
  fields: StampFields,
): { field: StampField | "mark"; value: string; mm: number }[] {
  const cells: { field: StampField | "mark"; value: string; mm: number }[] = [];
  if (present(fields.number)) {
    cells.push({ field: "number", value: fields.number, mm: STAMP_CELL_MM.number });
  }
  cells.push(
    { field: "revision", value: fields.revision, mm: STAMP_CELL_MM.revision },
    { field: "date", value: fields.date, mm: STAMP_CELL_MM.date },
    { field: "mark", value: MARKED_UP, mm: STAMP_CELL_MM.mark },
  );
  return cells;
}

/** The stamp's size on a sheet of scale k, in scene units. */
export function stampSize(fields: StampFields, scale: number): Size {
  const widthMm = stampCells(fields).reduce((sum, cell) => sum + cell.mm, 0);
  return { width: mmToUnits(widthMm) * scale, height: mmToUnits(STAMP_HEIGHT_MM) * scale };
}

/** Where a new stamp goes: the sheet's bottom-right corner, a little in from both edges. */
export function defaultStampPlace(sheet: Rect, size: Size, scale: number): Rect {
  const inset = mmToUnits(STAMP_INSET_MM) * scale;
  return {
    x: sheet.x + sheet.width - inset - size.width,
    y: sheet.y + sheet.height - inset - size.height,
    width: size.width,
    height: size.height,
  };
}

/**
 * The stamp's place moved just far enough to lie wholly on its sheet: a stamp dropped over the
 * edge, or beyond it, snaps back inside (TTL-4).
 */
export function clampStampPlace(at: { x: number; y: number }, size: Size, sheet: Rect): Rect {
  const within = (value: number, low: number, high: number) =>
    Math.min(Math.max(value, low), Math.max(low, high));
  return {
    x: within(at.x, sheet.x, sheet.x + sheet.width - size.width),
    y: within(at.y, sheet.y, sheet.y + sheet.height - size.height),
    width: size.width,
    height: size.height,
  };
}

/**
 * The elements of one stamp with its outline at `place`, in drawing order. Undefined when the
 * text cannot be measured yet.
 */
export function stampElements(
  sheet: PartSheet,
  place: Rect,
  fields: StampFields,
  measure: MeasureText,
): StripElement[] | undefined {
  const mm = (value: number) => mmToUnits(value) * sheet.scale;
  const builder: Builder<PartSheet> = { kind: "stamp", sheet, measure, mm, elements: [] };
  const padding = mm(TITLE_STRIP_CELL_PADDING_MM);
  const labelSize = ptToUnits(TITLE_STRIP_LABEL_PT) * sheet.scale;
  const valueSize = ptToUnits(TITLE_STRIP_VALUE_PT) * sheet.scale;
  return unlessUnmeasurable(() => {
    addBox(builder, STAMP_ANCHOR_PART, place);
    let x = place.x;
    stampCells(fields).forEach((cell, index) => {
      const width = mm(cell.mm);
      if (index > 0) addLine(builder, `rule:${cell.field}`, x, place.y, 0, place.height);
      const room = width - 2 * padding;
      if (cell.field === "mark") {
        // One word, in the middle of its cell's height.
        const height = sizeOf(measure, cell.value, valueSize).height;
        const top = place.y + (place.height - height) / 2;
        addText(builder, "mark", cell.value, { x: x + padding, y: top }, valueSize, room, 1);
      } else {
        const top = place.y + padding;
        const labelHeight = addText(
          builder,
          `label:${cell.field}`,
          STRIP_LABELS[cell.field],
          { x: x + padding, y: top },
          labelSize,
          room,
          1,
        );
        addText(
          builder,
          `field:${cell.field}`,
          cell.value,
          { x: x + padding, y: top + labelHeight },
          valueSize,
          room,
          1,
        );
      }
      x += width;
    });
    return builder.elements;
  });
}
