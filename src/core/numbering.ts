import { NUMBER_MAX_LENGTH, NUMBER_MIN_DIGITS } from "./limits";

/**
 * Document numbers (DOC-1 … DOC-3, ARCHITECTURE §7.1). A number is free text and optional. A
 * project with a prefix gets a suggestion for the next one; a number that is already used in the
 * project is warned about and never refused.
 */

/** A number some board in a project carries. */
export interface UsedNumber {
  readonly boardId: string;
  readonly number: string;
  /** The board's title, to name it in a warning. */
  readonly title: string;
  /** True when that board is in the Trash. It still holds its number: it can be restored. */
  readonly trashed: boolean;
}

/** What the user typed, as it is stored: trimmed, cut to length, and null when nothing is left. */
export function normaliseNumber(input: string | null | undefined): string | null {
  const trimmed = (input ?? "").replace(/\s+/g, " ").trim().slice(0, NUMBER_MAX_LENGTH).trim();
  return trimmed === "" ? null : trimmed;
}

/** Numbers are compared without regard to case or surrounding spaces. */
function numberKey(number: string): string {
  return number.replace(/\s+/g, " ").trim().toLowerCase();
}

export function sameNumber(a: string | null, b: string | null): boolean {
  return a !== null && b !== null && numberKey(a) !== "" && numberKey(a) === numberKey(b);
}

/**
 * The next free number under a project's prefix (DOC-2), for example `SK-004` after `SK-003`.
 * Null when the project has no prefix.
 *
 * It is one more than the highest number in use, not the first gap: a number that was given out
 * once is not handed out again. `used` must include boards in the Trash, so that restoring one
 * cannot bring back a number that has been suggested since.
 */
export function suggestNextNumber(prefix: string, used: readonly string[]): string | null {
  const wanted = prefix.trim();
  if (wanted === "") return null;
  const key = wanted.toLowerCase();
  let highest = 0;
  let width = NUMBER_MIN_DIGITS;
  for (const number of used) {
    const candidate = number.trim();
    if (!candidate.toLowerCase().startsWith(key)) continue;
    const digits = candidate.slice(wanted.length);
    if (!/^\d+$/.test(digits)) continue;
    highest = Math.max(highest, Number(digits));
    width = Math.max(width, digits.length);
  }
  return wanted + String(highest + 1).padStart(width, "0");
}

/**
 * The other boards that already carry `number` (DOC-3, ORG-3). `used` are the numbers of the
 * project in question; the board being edited or moved is left out through `exceptBoardId`.
 */
export function numberClashes(
  number: string | null,
  used: readonly UsedNumber[],
  exceptBoardId?: string,
): UsedNumber[] {
  if (number === null) return [];
  return used.filter(
    (other) => other.boardId !== exceptBoardId && sameNumber(other.number, number),
  );
}
