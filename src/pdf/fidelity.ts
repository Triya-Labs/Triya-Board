import type { SceneElement, SheetInfo } from "@/core/sheets";
import type { ElementRun, EmitterKind } from "./types";

/**
 * Which emitter draws which element (ARCHITECTURE §8.1): the table that makes "match wins over
 * vector, per element" (OUT-1, OUT-5) mechanical. A case is on the text, vector or image
 * emitter only because its scenes in the fidelity corpus (tests/golden) pass that way. A case
 * that is drawn as a picture says why, here, in the table itself.
 *
 * | Element | Emitter | Why, when it is a picture |
 * | --- | --- | --- |
 * | Text the bundled fonts can draw as the canvas does | text | |
 * | Text they cannot: a character in none of them (emoji, Arabic), marks that sit on other letters, a line the canvas sets to another width | raster, with the text laid under it | The glyphs and their places are not known, and match wins over vector. The text stays text: unseen, in place, selectable. |
 * | Rectangle, diamond, ellipse, line, arrow, freehand stroke: both styles, every fill, stroke style and width, rounded or sharp, rotated, half-clear | vector | |
 * | Arrow with a label | vector, cut open behind the label | |
 * | Arrow with a label that is half-clear | raster | Excalidraw draws a labelled arrow on a canvas of its own and blends that in as a whole; as vector shapes its strokes would be blended one by one and overlap darker. |
 * | Picture: PNG or JPEG, also cropped, rotated, mirrored, half-clear | image: the file itself, once per document | |
 * | Picture with rounded corners | raster | The corner shape is Excalidraw's own and is not rebuilt here. |
 * | Picture in another format (SVG, GIF, WebP…), a JPEG that is turned by its own data or printed in four colours, a PNG the PDF writer cannot read, a picture that has not loaded | raster | A PDF holds PNG and JPEG data only, and shows a JPEG without the turn a browser gives it. |
 * | Embedded page, anything of a later Excalidraw | raster | Unknown to this engine. |
 *
 * Frames never print: they are places, not content.
 */
export interface Verdict {
  readonly emitter: EmitterKind;
  /** Why the element is a picture. */
  readonly reason?: string;
  /** True when the element is drawn on its own even among neighbours of the same emitter. */
  readonly alone?: boolean;
}

/** What the table needs to know that the element itself does not say. */
export interface ElementFacts {
  /** For a text element: why it cannot be drawn as text, or undefined when it can. */
  readonly textProblem?: string | undefined;
  /** For an image element: why its file cannot be embedded as it is, or undefined when it can. */
  readonly imageProblem?: string | undefined;
  /** For an arrow: whether a label of its own prints with it. */
  readonly hasLabel?: boolean;
}

const VECTOR_SHAPES = new Set(["rectangle", "diamond", "ellipse", "line", "freedraw"]);

const opacityOf = (element: SceneElement) => (element as { opacity?: number }).opacity ?? 100;

export function emitterFor(element: SceneElement, facts: ElementFacts = {}): Verdict {
  if (element.type === "text") {
    return facts.textProblem === undefined
      ? { emitter: "text" }
      : { emitter: "raster", reason: facts.textProblem };
  }
  if (VECTOR_SHAPES.has(element.type)) return { emitter: "vector" };
  if (element.type === "arrow") {
    if (!facts.hasLabel) return { emitter: "vector" };
    if (opacityOf(element) < 100) {
      return { emitter: "raster", reason: "a half-clear arrow with a label is blended as a whole" };
    }
    // Cut open behind its label, so it is drawn by itself.
    return { emitter: "vector", alone: true };
  }
  if (element.type === "image") {
    return facts.imageProblem === undefined
      ? { emitter: "image" }
      : { emitter: "raster", reason: facts.imageProblem };
  }
  return { emitter: "raster", reason: `the engine does not know "${element.type}" elements` };
}

/** One printing element with the emitter the table gave it. */
export interface JudgedElement {
  readonly element: SceneElement;
  readonly verdict: Verdict;
}

/**
 * Splits what prints on a sheet into runs: neighbours in drawing order that share an emitter.
 * Drawing the runs one after the other keeps the order things lie over each other in.
 */
export function elementRuns(
  judged: readonly JudgedElement[],
  sheet: SheetInfo,
  frame: SceneElement,
): ElementRun[] {
  const runs: { kind: EmitterKind; elements: SceneElement[]; closed: boolean }[] = [];
  for (const { element, verdict } of judged) {
    const last = runs.at(-1);
    // Pictures are one to an element; text and vector shapes are drawn together.
    const joins =
      last !== undefined &&
      !last.closed &&
      last.kind === verdict.emitter &&
      verdict.alone !== true &&
      (verdict.emitter === "text" || verdict.emitter === "vector");
    if (joins && last) last.elements.push(element);
    else {
      runs.push({
        kind: verdict.emitter,
        elements: [element],
        closed: verdict.alone === true,
      });
    }
  }
  return runs.map(({ kind, elements }) => ({ kind, elements, sheet, frame }));
}
