import type { SceneElement } from "@/core/sheets";
import type { SheetPartMeta } from "@/core/triyaMeta";
import { readTriyaMeta } from "@/core/triyaMeta";
import type { StripElement } from "./titleStrip";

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
export function withGenerated<T extends SceneElement>(
  element: T,
  wanted: Readonly<Record<string, unknown>>,
): T {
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
 * Puts the generated parts of one kind (title strip or stamp) in order on a scene:
 *  - a part that is not where its metadata says (`inPlace` is false: a pasted copy, or its sheet
 *    is gone) is removed;
 *  - with `wanted` known, a part that is no longer called for is removed, one that was changed
 *    is put back, and one that is missing is added on top;
 *  - without `wanted` the parts that are in place are left exactly as they are.
 * Returns the very same array when nothing changes.
 */
export function settleParts<T extends SceneElement>(
  elements: readonly T[],
  kind: SheetPartMeta["kind"],
  inPlace: (meta: SheetPartMeta, element: T) => boolean,
  wanted: ReadonlyMap<string, StripElement> | undefined,
): readonly T[] {
  let changed = false;
  const seen = new Set<string>();
  const next: T[] = [];
  for (const element of elements) {
    const meta = readTriyaMeta(element);
    if (meta?.kind !== kind) {
      next.push(element);
      continue;
    }
    if (!inPlace(meta as SheetPartMeta, element)) {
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
}
