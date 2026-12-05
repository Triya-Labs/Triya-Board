import type { SceneElement } from "@/core/sheets";
import { findSheets, rectOf, sheetScale } from "@/core/sheets";
import { readTriyaMeta } from "@/core/triyaMeta";
import type { ReconcileContext, SmartRule } from "./reconcile";
import type { StripElement } from "./titleStrip";
import { stripElementId, titleStripElements } from "./titleStrip";

/** Whether two values of an element's field say the same. Fields are plain JSON values. */
function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  const recordA = a as Readonly<Record<string, unknown>>;
  const recordB = b as Readonly<Record<string, unknown>>;
  return keysA.every((key) => key in recordB && sameValue(recordA[key], recordB[key]));
}

/**
 * The element as the generator wants it: the very same object when every generated field is as
 * it should be, otherwise a copy with those fields put right. Whatever else the element carries
 * (Excalidraw's own bookkeeping) is left alone.
 */
function withGenerated<T extends SceneElement>(element: T, wanted: StripElement): T {
  const current = element as unknown as Readonly<Record<string, unknown>>;
  let changes: Record<string, unknown> | undefined;
  for (const [key, value] of Object.entries(wanted)) {
    if (sameValue(current[key], value)) continue;
    changes ??= {};
    changes[key] = value;
  }
  return changes ? { ...element, ...changes } : element;
}

/**
 * Title strips (TTL-1, TTL-2, ARCHITECTURE §6.3): every sheet carries the strip its board calls
 * for, and nothing else on the canvas claims to be one.
 *
 *  - A part that is missing is made, one that is no longer called for is removed, and one that
 *    was changed (moved, unlocked, retyped) is put back as it should be. A part that is right is
 *    not touched, so reconciling a board that is in order changes nothing.
 *  - A strip part that is not where its metadata says (a copy made by pasting or duplicating a
 *    sheet), or whose sheet is gone, is removed.
 *  - A sheet made from a PDF page carries a stamp instead (TTL-4, Phase 7) and gets no strip.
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

    let changed = false;
    const seen = new Set<string>();
    const next: T[] = [];
    for (const element of elements) {
      const meta = readTriyaMeta(element);
      if (meta?.kind !== "titleStrip") {
        next.push(element);
        continue;
      }
      const inPlace =
        stripSheets.has(meta.sheetId) && element.id === stripElementId(meta.sheetId, meta.part);
      if (!inPlace) {
        changed = true;
        continue;
      }
      if (!wanted) {
        next.push(element);
        continue;
      }
      const part = wanted.get(element.id);
      if (!part) {
        changed = true;
        continue;
      }
      seen.add(element.id);
      const settled = withGenerated(element, part);
      if (settled !== element) changed = true;
      next.push(settled);
    }
    if (wanted) {
      for (const [id, part] of wanted) {
        if (seen.has(id)) continue;
        // A new part is an incomplete element; the canvas completes it when it is applied.
        next.push(part as unknown as T);
        changed = true;
      }
    }
    return changed ? next : elements;
  },
};
