import type { SceneElement } from "@/core/sheets";
import { findSheets, rectOf, sheetScale } from "@/core/sheets";
import { readTriyaMeta } from "@/core/triyaMeta";
import { settleParts } from "./parts";
import type { ReconcileContext, SmartRule } from "./reconcile";
import {
  clampStampPlace,
  defaultStampPlace,
  STAMP_ANCHOR_PART,
  stampElements,
  stampSize,
} from "./stamp";
import type { StripElement } from "./titleStrip";
import { stampElementId } from "./titleStrip";

/**
 * Stamps (TTL-4, ARCHITECTURE §6.3): every sheet made from a PDF page carries one, and nothing
 * else on the canvas claims to be one.
 *
 *  - The stamp stays where its outline is. A new one goes to the sheet's bottom-right corner; one
 *    that was dragged partly or wholly off its sheet is moved back just far enough to lie on it.
 *  - Everything else on the stamp is laid out from the outline. A part that was moved by itself,
 *    retyped or deleted is put back; a part that is not where its metadata says, or whose sheet
 *    is gone or no longer made from a PDF page, is removed.
 *
 * Without `context.strip` the board's data is not known yet, or the text cannot be measured yet:
 * the stamps that are there are then left as they are.
 */
export const stampRule: SmartRule = {
  name: "stamp",
  apply<T extends SceneElement>(elements: readonly T[], context: ReconcileContext): readonly T[] {
    const sheets = findSheets(elements).filter((sheet) => sheet.meta.source === "pdf");
    const stampSheets = new Set(sheets.map((sheet) => sheet.element.id));

    let wanted: Map<string, StripElement> | undefined;
    const strip = context.strip;
    if (strip) {
      // Where each stamp is now: where its outline is.
      const anchors = new Map<string, { x: number; y: number }>();
      for (const element of elements) {
        const meta = readTriyaMeta(element);
        if (meta?.kind !== "stamp" || meta.part !== STAMP_ANCHOR_PART) continue;
        if (element.id !== stampElementId(meta.sheetId, meta.part)) continue;
        anchors.set(meta.sheetId, { x: element.x, y: element.y });
      }
      wanted = new Map();
      for (const { element, meta } of sheets) {
        const rect = rectOf(element);
        const scale = sheetScale(element.width, meta);
        const size = stampSize(strip.fields, scale);
        const anchor = anchors.get(element.id);
        const place = anchor
          ? clampStampPlace(anchor, size, rect)
          : defaultStampPlace(rect, size, scale);
        const parts = stampElements({ id: element.id, scale }, place, strip.fields, strip.measure);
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
      "stamp",
      (meta, element) =>
        stampSheets.has(meta.sheetId) && element.id === stampElementId(meta.sheetId, meta.part),
      wanted,
    );
  },
};
