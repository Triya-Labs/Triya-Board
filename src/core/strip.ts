import { AUTHOR_MAX_LENGTH } from "./limits";
import type { StripVariant } from "./model";

/**
 * Which title strip a board's sheets carry (TTL-1), and the author name on it (TTL-3). The
 * strip itself is drawn by the smart layer.
 */

/** The variants, with the words the app uses for them. */
export const STRIP_VARIANTS: readonly { readonly variant: StripVariant; readonly name: string }[] =
  [
    { variant: "none", name: "None" },
    { variant: "minimal", name: "Minimal" },
    { variant: "minimal-with-revisions", name: "With revision table" },
  ];

/** What a new project starts with, and what a board gets whose project says nothing usable. */
export const DEFAULT_STRIP_VARIANT: StripVariant = "minimal";

export function isStripVariant(value: unknown): value is StripVariant {
  return STRIP_VARIANTS.some((choice) => choice.variant === value);
}

export function stripVariantName(variant: StripVariant): string {
  return STRIP_VARIANTS.find((choice) => choice.variant === variant)?.name ?? variant;
}

/**
 * The variant in force on a board: its own choice, or, when it has made none, its project's
 * default.
 */
export function effectiveStripVariant(
  boardChoice: StripVariant | null | undefined,
  projectDefault: StripVariant | undefined,
): StripVariant {
  if (isStripVariant(boardChoice)) return boardChoice;
  return isStripVariant(projectDefault) ? projectDefault : DEFAULT_STRIP_VARIANT;
}

/**
 * An author name as it is kept: trimmed, white space run together, not longer than the limit.
 * Null for a blank one, which means "no author on the strip".
 */
export function normaliseAuthor(name: string | null | undefined): string | null {
  const clean = (name ?? "").replace(/\s+/g, " ").trim().slice(0, AUTHOR_MAX_LENGTH).trim();
  return clean === "" ? null : clean;
}

/** Today's date as the strip shows it, in the device's own time zone: `YYYY-MM-DD`. */
export function stripDate(now: Date): string {
  const two = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}
