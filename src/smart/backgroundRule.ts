import type { SceneElement } from "@/core/sheets";
import { findSheets, rectOf } from "@/core/sheets";
import { readTriyaMeta } from "@/core/triyaMeta";
import { withGenerated } from "./parts";
import type { SmartRule } from "./reconcile";

/**
 * Sheet backgrounds (IN-3, ARCHITECTURE §9): the picture of a PDF page behind a sheet made from
 * it covers the sheet exactly, stays upright, stays locked so that drawing on it never drags it,
 * and moves and grows with its sheet. A background whose sheet is gone is an ordinary picture
 * from then on and is left alone, like everything else that was on a removed sheet.
 */
export const backgroundRule: SmartRule = {
  name: "sheetBackground",
  apply<T extends SceneElement>(elements: readonly T[]): readonly T[] {
    let sheets: Map<string, SceneElement> | undefined;
    let changed = false;
    const next = elements.map((element) => {
      const meta = readTriyaMeta(element);
      if (meta?.kind !== "sheetBackground") return element;
      sheets ??= new Map(findSheets(elements).map((sheet) => [sheet.element.id, sheet.element]));
      const sheet = sheets.get(meta.sheetId);
      if (!sheet) return element;
      const settled = withGenerated(element, {
        ...rectOf(sheet),
        angle: 0,
        locked: true,
        frameId: sheet.id,
      });
      if (settled !== element) changed = true;
      return settled;
    });
    return changed ? next : elements;
  },
};
