import type { SceneElement } from "@/core/sheets";
import type { ExcalidrawElement } from "./types";

/**
 * The few functions of the Excalidraw runtime that changing a scene from outside needs. They are
 * handed in by the one module that loads the runtime, so that this file and the canvas API stay
 * free of it.
 */
export interface SceneTools {
  /** A copy of the element with the changes and a new version, as Excalidraw's own edits make. */
  readonly withChanges: (
    element: ExcalidrawElement,
    changes: Readonly<Record<string, unknown>>,
  ) => ExcalidrawElement;
  /** Turns incomplete elements into full ones, as Excalidraw does for a file it loads. */
  readonly complete: (elements: readonly SceneElement[]) => ExcalidrawElement[];
}

/** Fields Excalidraw keeps for itself. A wanted element never changes them. */
const BOOKKEEPING: ReadonlySet<string> = new Set(["version", "versionNonce", "updated", "index"]);

function changedFields(
  current: ExcalidrawElement,
  wanted: SceneElement,
): Record<string, unknown> | undefined {
  const before = current as unknown as Readonly<Record<string, unknown>>;
  const after = wanted as unknown as Readonly<Record<string, unknown>>;
  let changes: Record<string, unknown> | undefined;
  for (const key of Object.keys(after)) {
    if (BOOKKEEPING.has(key) || after[key] === before[key]) continue;
    changes ??= {};
    changes[key] = after[key];
  }
  return changes;
}

/**
 * Excalidraw's repair deletes a text element with no text, which is right for a file that is
 * opened. A new label that is about to be typed (an annotation's, ANN-1) starts out empty, as
 * Excalidraw's own new text does, and is kept.
 */
function keepEmptyText(
  element: ExcalidrawElement,
  wantedById: ReadonlyMap<string, SceneElement>,
): ExcalidrawElement {
  if (element.type !== "text" || !element.isDeleted) return element;
  const wanted = wantedById.get(element.id) as
    | (SceneElement & { readonly text?: unknown })
    | undefined;
  if (!wanted || wanted.isDeleted === true || wanted.text !== "") return element;
  return { ...element, isDeleted: false };
}

/**
 * Works out the scene Excalidraw must be given so that it shows `wanted`.
 *
 * `current` is everything the canvas holds, deleted elements included: Excalidraw keeps those
 * for undo and they must be handed back untouched. `wanted` is the scene as it should be,
 * without deleted elements. An element is
 *  - kept, by identity, when `wanted` holds the very same object or one with equal fields;
 *  - given a new version when a field differs;
 *  - marked deleted when `wanted` no longer has it, and brought back when it has it again;
 *  - completed and put on top when it is new.
 * Existing elements keep their place in the drawing order.
 *
 * Returns undefined when nothing would change.
 */
export function mergeScene(
  current: readonly ExcalidrawElement[],
  wanted: readonly SceneElement[],
  tools: SceneTools,
): ExcalidrawElement[] | undefined {
  const wantedById = new Map(wanted.map((element) => [element.id, element]));
  const known = new Set<string>();
  let changed = false;

  const merged = current.map((element) => {
    known.add(element.id);
    const target = wantedById.get(element.id);
    if (target === undefined) {
      if (element.isDeleted) return element;
      changed = true;
      return tools.withChanges(element, { isDeleted: true });
    }
    if ((target as unknown) === element) return element;
    // A wanted element that the canvas holds as deleted comes back.
    const changes = element.isDeleted
      ? { ...changedFields(element, target), isDeleted: false }
      : changedFields(element, target);
    if (!changes) return element;
    changed = true;
    return tools.withChanges(element, changes);
  });

  const added = wanted.filter((element) => !known.has(element.id));
  if (added.length > 0) {
    changed = true;
    merged.push(...tools.complete(added).map((element) => keepEmptyText(element, wantedById)));
  }
  return changed ? merged : undefined;
}
