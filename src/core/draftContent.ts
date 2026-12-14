import type { StoredElement } from "./model";
import type { MetaCarrier } from "./triyaMeta";
import { readTriyaMeta } from "./triyaMeta";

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

/**
 * Title strips and stamps are drawn by the app from board data, not by the user (TTL-1): they
 * are not part of what the user's content is, and their text is not searched.
 */
function isGenerated(element: StoredElement): boolean {
  const kind = readTriyaMeta(element as MetaCarrier)?.kind;
  return kind === "titleStrip" || kind === "stamp";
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
 * Values Excalidraw writes interchangeably for the same thing. An element with nothing bound to
 * it carries `boundElements: null` or `boundElements: []` depending on how it got there, so the
 * empty list is read as `null` (DECISIONS D-046).
 */
function withoutEquivalentForms(element: Record<string, unknown>): Record<string, unknown> {
  const bound = element.boundElements;
  return Array.isArray(bound) && bound.length === 0 ? { ...element, boundElements: null } : element;
}

function userContent(elements: readonly StoredElement[]): Record<string, unknown>[] {
  return elements
    .filter((element) => element.isDeleted !== true && !isGenerated(element))
    .map((element) =>
      Object.fromEntries(Object.entries(element).filter(([key]) => !NOISE_FIELDS.has(key))),
    );
}

/**
 * The text the draft hash is computed over: the user's elements in z-order, without deleted and
 * generated ones, without noise fields, and with equivalent values written one way. Two drafts
 * with the same text look the same.
 */
export function canonicalDraftContent(elements: readonly StoredElement[]): string {
  return canonicalJson(userContent(elements).map(withoutEquivalentForms));
}

/**
 * The text the draft hash was computed over before D-046, when an empty `boundElements` list and
 * `null` still counted as different. Revisions issued before then keep a `contentHash` of this
 * form. `undefined` when it is the same text as `canonicalDraftContent`, which is the case for
 * every drawing without an empty list.
 */
export function legacyDraftContent(elements: readonly StoredElement[]): string | undefined {
  const content = userContent(elements);
  const differs = content.some(
    (element) => Array.isArray(element.boundElements) && element.boundElements.length === 0,
  );
  return differs ? canonicalJson(content) : undefined;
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
