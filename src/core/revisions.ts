import type { ProjectRecord, RevisionScheme } from "./model";

/**
 * Revision schemes (REV-3, ARCHITECTURE §7.2): how a project labels the revisions of its boards.
 * Pure functions; the scheme is stored with the project from Phase 2 and used when revisions are
 * issued (Phase 5).
 */

/** What decides the labels: the scheme, and for "custom" the list the user typed. */
export interface SchemeSettings {
  readonly scheme: RevisionScheme;
  readonly customLabels?: readonly string[];
}

export interface SchemeChoice {
  readonly scheme: RevisionScheme;
  readonly name: string;
  readonly example: string;
}

/** The schemes a project can choose from, in the order they are offered. */
export const REVISION_SCHEMES: readonly SchemeChoice[] = [
  { scheme: "letters", name: "A-B-C", example: "A, B, C … Z, AA" },
  { scheme: "numbers", name: "0-1-2", example: "0, 1, 2 …" },
  { scheme: "p-numbers", name: "P1-P2", example: "P1, P2, P3 …" },
  { scheme: "custom", name: "Custom", example: "your own list" },
];

export const DEFAULT_REVISION_SCHEME: RevisionScheme = "letters";

export function isRevisionScheme(value: unknown): value is RevisionScheme {
  return REVISION_SCHEMES.some((choice) => choice.scheme === value);
}

export function schemeSettingsOf(
  project: Pick<ProjectRecord, "revisionScheme" | "customRevisionLabels">,
): SchemeSettings {
  return { scheme: project.revisionScheme, customLabels: project.customRevisionLabels };
}

const LETTERS = 26;
const CODE_A = 65;

/** 0 → A, 25 → Z, 26 → AA, 27 → AB, … (spreadsheet column names). */
export function lettersAt(index: number): string {
  let label = "";
  for (let rest = Math.floor(index); rest >= 0; rest = Math.floor(rest / LETTERS) - 1) {
    label = String.fromCharCode(CODE_A + (rest % LETTERS)) + label;
  }
  return label;
}

/** The inverse of `lettersAt`, or undefined when `label` is not capital letters only. */
export function lettersIndex(label: string): number | undefined {
  if (!/^[A-Z]+$/.test(label)) return undefined;
  let index = 0;
  for (const letter of label) {
    index = index * LETTERS + (letter.charCodeAt(0) - CODE_A + 1);
  }
  return index - 1;
}

/**
 * The label at a position in a scheme, counting from 0, or null when a custom list is shorter
 * than that.
 */
export function labelAt(settings: SchemeSettings, index: number): string | null {
  if (!Number.isInteger(index) || index < 0) return null;
  switch (settings.scheme) {
    case "letters":
      return lettersAt(index);
    case "numbers":
      return String(index);
    case "p-numbers":
      return `P${index + 1}`;
    case "custom":
      return settings.customLabels?.[index] ?? null;
  }
}

/** Labels are compared without regard to case or surrounding spaces. */
function labelKey(label: string): string {
  return label.trim().toLowerCase();
}

/** True when `label` is already one of `existing` (REV-3: duplicates on a board are blocked). */
export function isDuplicateLabel(label: string, existing: readonly string[]): boolean {
  const key = labelKey(label);
  return existing.some((other) => labelKey(other) === key);
}

/**
 * The label that follows `label` in the sequence `label` itself belongs to, whatever the
 * project's scheme is now. Null when nothing follows.
 */
function successor(label: string, settings: SchemeSettings): string | null {
  const custom = settings.scheme === "custom" ? (settings.customLabels ?? []) : [];
  const position = custom.findIndex((entry) => labelKey(entry) === labelKey(label));
  if (position >= 0) return custom[position + 1] ?? null;

  const letters = lettersIndex(label);
  if (letters !== undefined) return lettersAt(letters + 1);

  // A trailing number counts up and keeps its leading zeros: 7 → 8, P1 → P2, T-09 → T-10.
  const numbered = /^(.*?)(\d+)$/.exec(label);
  if (numbered) {
    const [, prefix = "", digits = ""] = numbered;
    return prefix + String(Number(digits) + 1).padStart(digits.length, "0");
  }
  return null;
}

/**
 * The label to suggest for a board's next revision (REV-3, REV-10).
 *
 * A board with no revisions starts at the beginning of the project's scheme. After that the
 * suggestion continues the board's **own** sequence from its latest label, so a board that was
 * moved to a project with another scheme keeps counting the way it started. A label the board
 * already uses is never suggested. Null when there is nothing to suggest, which only a custom
 * list that has run out can cause.
 *
 * `existing` are the board's labels, oldest first.
 */
export function nextLabel(settings: SchemeSettings, existing: readonly string[]): string | null {
  const latest = existing[existing.length - 1];
  let candidate =
    latest === undefined
      ? labelAt(settings, 0)
      : (successor(latest.trim(), settings) ?? labelAt(settings, existing.length));
  // Step past labels that are taken. Each step moves on, so this ends.
  for (let steps = 0; candidate !== null && steps <= existing.length; steps += 1) {
    if (!isDuplicateLabel(candidate, existing)) return candidate;
    candidate = successor(candidate, settings);
  }
  return null;
}

/**
 * Turns what the user typed for a custom scheme ("Draft, IFR, IFC") into its list of labels:
 * split at commas and line breaks, trimmed, without blanks or repeats.
 */
export function parseCustomLabels(text: string): string[] {
  const labels: string[] = [];
  for (const part of text.split(/[,\n]/)) {
    const label = part.replace(/\s+/g, " ").trim();
    if (label !== "" && !isDuplicateLabel(label, labels)) labels.push(label);
  }
  return labels;
}
