import type { StripVariant } from "@/core/model";
import type { Rect, SceneElement } from "@/core/sheets";
import { balloonRule, leaderRule, revisionCloudRule } from "./annotationRules";
import { backgroundRule } from "./backgroundRule";
import { sheetRule } from "./sheetRule";
import { stampRule } from "./stampRule";
import { stripRule } from "./stripRule";
import type { MeasureText, StripFields, StripRevision } from "./titleStrip";

/**
 * The reconciler (ARCHITECTURE §6.4): the one function that keeps Triya Board's own elements in
 * the state their metadata calls for. It is what makes ordinary shapes behave smartly inside the
 * app (ANN-3).
 *
 * It is pure. The runner (`runner.ts`) decides when it runs and puts the result on the canvas
 * outside the undo history.
 */

/** What the title strips of a board are made from (TTL-1, TTL-2). */
export interface StripContext {
  /** The variant in force: the board's own choice, or its project's default. */
  readonly variant: StripVariant;
  readonly fields: StripFields;
  /** The board's revisions, oldest first, for the revision table. Phase 5 supplies them. */
  readonly revisions: readonly StripRevision[];
  readonly measure: MeasureText;
}

/** What the reconciler knows besides the elements. */
export interface ReconcileContext {
  /**
   * The rectangle each sheet had when the scene last settled, by element id. It tells a rule
   * which edge of a sheet the user has just moved. Without it the rules still work, and then
   * keep a sheet's top-left corner where it is.
   */
  readonly settledSheets?: ReadonlyMap<string, Rect>;
  /**
   * The board's data for its title strips. Until it is known the strips are left as they are;
   * strip parts that belong to no sheet are removed all the same.
   */
  readonly strip?: StripContext | undefined;
  /**
   * Measures text in the clean font, for a balloon that takes a new number. Without it, or while
   * it cannot answer, balloons keep the numbers they have.
   */
  readonly measure?: MeasureText | undefined;
}

/**
 * One kind of smart element. A rule gets the whole scene, because what one element should look
 * like can depend on the others (a sheet's number depends on the other sheets).
 *
 * A rule must:
 *  - return the very same array when nothing needs to change, and the very same element objects
 *    for the elements it leaves alone;
 *  - be idempotent: applied to its own result, it changes nothing;
 *  - never change an element that has no `customData.triya` of a kind it owns.
 */
export interface SmartRule {
  /** For error messages and tests. */
  readonly name: string;
  apply<T extends SceneElement>(elements: readonly T[], context: ReconcileContext): readonly T[];
}

/**
 * The rules, in the order they run: the sheets are put in shape first, because a page picture,
 * a strip and a stamp are laid out on their sheet. The annotations (Phase 10) depend on nothing
 * else and come last.
 */
export const SMART_RULES: readonly SmartRule[] = [
  sheetRule,
  backgroundRule,
  stripRule,
  stampRule,
  revisionCloudRule,
  balloonRule,
  leaderRule,
];

export interface ReconcileResult<T extends SceneElement> {
  /** The scene as it should be. Unchanged elements are the same objects as in the input. */
  readonly elements: readonly T[];
  readonly changed: boolean;
}

/**
 * Brings a scene's smart elements up to date. `elements` is the scene without deleted elements,
 * in drawing order.
 */
export function reconcile<T extends SceneElement>(
  elements: readonly T[],
  context: ReconcileContext = {},
  rules: readonly SmartRule[] = SMART_RULES,
): ReconcileResult<T> {
  let current = elements;
  for (const rule of rules) {
    current = rule.apply(current, context);
  }
  return { elements: current, changed: current !== elements };
}
