import type { SceneElement } from "@/core/sheets";
import type { AnnotationMeta } from "@/core/triyaMeta";
import {
  cloudMatches,
  cloudRectangle,
  findBalloons,
  isAutomatic,
  leaderNotePlace,
  readAnnotationMeta,
  renumbered,
  revisionCloudShape,
} from "./annotations";
import type { ReconcileContext, SmartRule } from "./reconcile";

/**
 * The smart behaviour of the annotations (ANN-3, ARCHITECTURE §6.5). Inside Triya Board:
 *
 *  - a revision cloud that was stretched gets its scallops drawn again at their own size;
 *  - a balloon that is a copy of another takes the next number, and a balloon whose text the user
 *    has changed is marked as set by hand and left alone from then on;
 *  - a leader's note stays beside the tail of its arrow.
 *
 * Dimension lines need nothing: their label is bound to the arrow by Excalidraw itself.
 */

/** An element as the rules see it: Excalidraw's fields are read by name. */
type Loose = SceneElement & { readonly [key: string]: unknown };
const loose = (element: SceneElement): Loose => element as Loose;

/** Swaps elements by id, or gives back the same array when there is nothing to swap. */
function replace<T extends SceneElement>(
  elements: readonly T[],
  replaced: ReadonlyMap<string, T>,
): readonly T[] {
  if (replaced.size === 0) return elements;
  return elements.map((element) => replaced.get(element.id) ?? element);
}

export const revisionCloudRule: SmartRule = {
  name: "revision cloud",
  apply<T extends SceneElement>(elements: readonly T[]): readonly T[] {
    const replaced = new Map<string, T>();
    for (const element of elements) {
      if (element.isDeleted === true || element.type !== "line") continue;
      if (readAnnotationMeta(element)?.kind !== "revcloud") continue;
      if (!element.points || element.points.length < 2) continue;
      const shape = revisionCloudShape(cloudRectangle(element));
      if (cloudMatches(element, shape)) continue;
      replaced.set(element.id, {
        ...element,
        x: shape.x,
        y: shape.y,
        width: shape.width,
        height: shape.height,
        points: shape.points.map(([x, y]) => [x, y]),
      });
    }
    return replace(elements, replaced);
  },
};

function withRole<T extends SceneElement>(element: T, tag: AnnotationMeta, manual: boolean): T {
  const { role: _role, ...rest } = tag;
  const next: AnnotationMeta = manual ? { ...rest, role: "manual" } : rest;
  return { ...element, customData: { ...loose(element).customData, triya: next } };
}

export const balloonRule: SmartRule = {
  name: "balloon",
  apply<T extends SceneElement>(elements: readonly T[], context: ReconcileContext): readonly T[] {
    const balloons = findBalloons(elements);
    if (balloons.length === 0) return elements;
    let next = Math.max(...balloons.map((balloon) => balloon.tag.n ?? 0)) + 1;
    const taken = new Set<number>();
    const replaced = new Map<string, T>();
    for (const balloon of balloons) {
      // A balloon whose text is gone is an ellipse the user has made of it: left as it is.
      if (!balloon.label) continue;
      const automatic = isAutomatic(balloon);
      const markedManual = balloon.tag.role === "manual";
      let circle = balloon.circle;
      if (markedManual === automatic) {
        circle = withRole(circle, balloon.tag, !automatic);
        replaced.set(circle.id, circle);
      }
      if (!automatic) continue;
      const n = balloon.tag.n ?? 0;
      if (taken.has(n) && context.measure) {
        // A copy of a balloon that is already on the board (a paste or a duplicate, which is
        // later in the drawing than its original): it takes the next number.
        const tag = readAnnotationMeta(circle) ?? balloon.tag;
        const changed = renumbered({ ...balloon, circle, tag }, next, context.measure);
        if (changed) {
          replaced.set(changed.circle.id, changed.circle);
          replaced.set(changed.label.id, changed.label);
          taken.add(next);
          next += 1;
          continue;
        }
      }
      taken.add(n);
    }
    return replace(elements, replaced);
  },
};

const NEAR = 0.01;

export const leaderRule: SmartRule = {
  name: "leader",
  apply<T extends SceneElement>(elements: readonly T[]): readonly T[] {
    const arrows = new Map<string, T>();
    for (const element of elements) {
      if (element.isDeleted === true || element.type !== "arrow") continue;
      const tag = readAnnotationMeta(element);
      const group = element.groupIds?.[0];
      if (tag?.kind === "leader" && tag.role === "arrow" && group && !arrows.has(group)) {
        arrows.set(group, element);
      }
    }
    if (arrows.size === 0) return elements;
    const replaced = new Map<string, T>();
    for (const note of elements) {
      if (note.isDeleted === true || note.type !== "text") continue;
      const tag = readAnnotationMeta(note);
      if (tag?.kind !== "leader" || tag.role !== "note" || loose(note).containerId) continue;
      const group = note.groupIds?.[0];
      const arrow = group === undefined ? undefined : arrows.get(group);
      // Turned leaders are left as they are: the note was turned with the arrow.
      if (!arrow || (arrow.angle ?? 0) !== 0 || (note.angle ?? 0) !== 0) continue;
      const place = leaderNotePlace(arrow, note);
      if (!place) continue;
      if (
        Math.abs(place.x - note.x) <= NEAR &&
        Math.abs(place.y - note.y) <= NEAR &&
        loose(note).textAlign === place.textAlign
      ) {
        continue;
      }
      replaced.set(note.id, { ...note, x: place.x, y: place.y, textAlign: place.textAlign });
    }
    return replace(elements, replaced);
  },
};
