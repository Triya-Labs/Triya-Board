import type { StoredElement } from "./model";

/**
 * Fields of an element that change without the drawing changing: edit counters, timestamps and
 * the ordering key Excalidraw regenerates. They are left out of the draft hash so that the hash
 * only moves when the user's content does (ARCHITECTURE §5.3, REV-9).
 */
const NOISE_FIELDS: ReadonlySet<string> = new Set([
  "version",
  "versionNonce",
  "updated",
  "index",
  "isDeleted",
]);

function isGenerated(element: StoredElement): boolean {
  // Title strips and stamps are drawn by the app from board data, not by the user (Phase 4).
  const customData = element.customData;
  if (typeof customData !== "object" || customData === null) return false;
  const triya = (customData as { triya?: unknown }).triya;
  return (
    typeof triya === "object" &&
    triya !== null &&
    (triya as { generated?: unknown }).generated === true
  );
}

/** JSON with object keys in sorted order, so the same content always gives the same text. */
function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value) ?? "null";
  }
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(",")}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, entry]) => entry !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([key, entry]) => `${JSON.stringify(key)}:${canonicalJson(entry)}`).join(",")}}`;
}

/**
 * The text the draft hash is computed over: the user's elements in z-order, without deleted and
 * generated ones and without noise fields. Two drafts with the same text look the same.
 */
export function canonicalDraftContent(elements: readonly StoredElement[]): string {
  const content = elements
    .filter((element) => element.isDeleted !== true && !isGenerated(element))
    .map((element) =>
      Object.fromEntries(Object.entries(element).filter(([key]) => !NOISE_FIELDS.has(key))),
    );
  return canonicalJson(content);
}

/** The text written on the canvas, lower-cased, for search (SRCH-1). */
export function extractSearchText(elements: readonly StoredElement[]): string {
  const parts: string[] = [];
  for (const element of elements) {
    if (element.type !== "text" || element.isDeleted === true || isGenerated(element)) continue;
    const text = typeof element.originalText === "string" ? element.originalText : element.text;
    if (typeof text === "string" && text.trim() !== "") parts.push(text.trim());
  }
  return parts.join("\n").toLowerCase();
}

/** The ids of the files (images) the elements refer to, without duplicates, in first-use order. */
export function referencedFileIds(elements: readonly StoredElement[]): string[] {
  const ids = new Set<string>();
  for (const element of elements) {
    if (
      element.type === "image" &&
      element.isDeleted !== true &&
      typeof element.fileId === "string"
    ) {
      ids.add(element.fileId);
    }
  }
  return [...ids];
}
