import type { SceneElement, SheetInfo } from "@/core/sheets";
import type { ElementRun, EmitterKind } from "./types";

/**
 * Which emitter draws which element (ARCHITECTURE §8.1): the table that makes "match wins over
 * vector, per element" (OUT-5) mechanical.
 *
 * Phase 5 has the raster emitter only, so everything is raster and a sheet is one run. Phase 6
 * moves a case to the text or vector emitter here when its golden scenes pass.
 */
export function emitterFor(_element: SceneElement): EmitterKind {
  return "raster";
}

/**
 * Splits what prints on a sheet into runs: neighbours in drawing order that share an emitter.
 * `elements` is the whole scene in drawing order.
 */
export function elementRuns(elements: readonly SceneElement[], sheet: SheetInfo): ElementRun[] {
  const frame = elements.find((element) => element.id === sheet.id);
  if (!frame) return [];
  const printing = new Set(sheet.printingIds);
  const runs: { kind: EmitterKind; elements: SceneElement[] }[] = [];
  for (const element of elements) {
    if (!printing.has(element.id)) continue;
    const kind = emitterFor(element);
    const last = runs.at(-1);
    if (last && last.kind === kind) last.elements.push(element);
    else runs.push({ kind, elements: [element] });
  }
  return runs.map((run) => ({ ...run, sheet, frame }));
}
