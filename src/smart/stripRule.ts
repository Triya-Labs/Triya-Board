import type { SceneElement } from "@/core/sheets";
import { findSheets, rectOf, sheetScale } from "@/core/sheets";
import { settleParts } from "./parts";
import type { ReconcileContext, SmartRule } from "./reconcile";
import type { StripElement } from "./titleStrip";
import { stripElementId, titleStripElements } from "./titleStrip";

/**
 * Title strips (TTL-1, TTL-2, ARCHITECTURE §6.3): every sheet carries the strip its board calls
 * for, and nothing else on the canvas claims to be one.
 *
 *  - A part that is missing is made, one that is no longer called for is removed, and one that
 *    was changed (moved, unlocked, retyped) is put back as it should be. A part that is right is
 *    not touched, so reconciling a board that is in order changes nothing.
 *  - A strip part that is not where its metadata says (a copy made by pasting or duplicating a
 *    sheet), or whose sheet is gone, is removed.
 *  - A sheet made from a PDF page carries a stamp instead (TTL-4, `stampRule.ts`) and gets no
 *    strip.
 *
 * Without `context.strip` the board's data is not known yet, or the text cannot be measured yet:
 * the strips that are there are then left exactly as they are.
 */
export const stripRule: SmartRule = {
  name: "titleStrip",
  apply<T extends SceneElement>(elements: readonly T[], context: ReconcileContext): readonly T[] {
    const sheets = findSheets(elements).filter((sheet) => sheet.meta.source !== "pdf");
    const total = findSheets(elements).length;
    const stripSheets = new Set(sheets.map((sheet) => sheet.element.id));

    let wanted: Map<string, StripElement> | undefined;
    const strip = context.strip;
    if (strip) {
      wanted = new Map();
      for (const { element, meta, number } of sheets) {
        const parts = titleStripElements(
          {
            id: element.id,
            rect: rectOf(element),
            scale: sheetScale(element.width, meta),
            number,
            total,
          },
          strip.fields,
          strip.variant,
          { measure: strip.measure, revisions: strip.revisions },
        );
        if (!parts) {
          // The font is on its way. Whoever supplied `measure` asks for another run.
          wanted = undefined;
          break;
        }
        for (const part of parts) wanted.set(part.id, part);
      }
    }

    return settleParts(
      elements,
      "titleStrip",
      (meta, element) =>
        stripSheets.has(meta.sheetId) && element.id === stripElementId(meta.sheetId, meta.part),
      wanted,
    );
  },
};
