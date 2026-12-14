import { TREE_UNDO_STEPS } from "@/core/limits";

/**
 * The tree changes of this session that can be undone (REDESIGN.md §6.3): the newest last, at
 * most TREE_UNDO_STEPS. Each holds the real inverse of what was done: a move is undone by moving
 * back, a deletion by restoring its Trash entries. Kept at module level, so it outlives a visit
 * to a board and back.
 */
export interface UndoStep {
  /** What is undone, in words: "Move of 3 items". */
  readonly label: string;
  readonly run: () => Promise<unknown>;
}

const steps: UndoStep[] = [];

export function pushUndo(step: UndoStep): void {
  steps.push(step);
  if (steps.length > TREE_UNDO_STEPS) steps.splice(0, steps.length - TREE_UNDO_STEPS);
}

/** Takes the step out, so it cannot be undone twice; null when it was taken already. */
export function takeUndo(step?: UndoStep): UndoStep | null {
  if (step === undefined) return steps.pop() ?? null;
  const at = steps.indexOf(step);
  if (at === -1) return null;
  steps.splice(at, 1);
  return step;
}

/** For tests. */
export function clearUndo(): void {
  steps.length = 0;
}
