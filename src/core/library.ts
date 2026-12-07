import { dataUrlToBytes } from "./dataUrl";
import { referencedFileIds } from "./draftContent";
import type { FileToEmbed } from "./drawingFile";
import { NAME_MAX_LENGTH } from "./limits";
import type { StoredElement } from "./model";

/**
 * The library (LIB-1, LIB-2, STO-4, ARCHITECTURE §10.5), as pure functions: the standard
 * `.excalidrawlib` file read and written, items merged by id, and an item's shapes copied onto a
 * board with ids of their own.
 */

/** Excalidraw's library format, version 2: `{ type, version, source, libraryItems }`. */
export const LIBRARY_FILE_TYPE = "excalidrawlib";
export const LIBRARY_FILE_VERSION = 2;
export const LIBRARY_FILE_EXTENSION = ".excalidrawlib";
/** What an item without a name is called. */
export const UNNAMED_LIBRARY_ITEM = "Untitled item";
/** The ids of the bundled starter items (LIB-1) all begin with this. */
export const STARTER_ID_PREFIX = "triya-starter-";

/** One item as a library file holds it. */
export interface LibraryFileItem {
  readonly id: string;
  readonly name: string;
  readonly elements: readonly StoredElement[];
  /** When the item was made, in milliseconds. */
  readonly created: number;
}

/** A picture an item shows, as a library file read from disk gives it. */
export interface LibraryFileImage {
  readonly id: string;
  readonly mimeType: string;
  readonly bytes: Uint8Array<ArrayBuffer>;
}

export interface ParsedLibraryFile {
  readonly items: readonly LibraryFileItem[];
  /** The pictures the file carries for its items (Triya Board's `files`, see DATA-FORMAT.md). */
  readonly files: readonly LibraryFileImage[];
}

/** Why a file is not a library that can be imported, in words fit to show the user. */
export class LibraryFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LibraryFileError";
  }
}

type Json = Record<string, unknown>;
const isRecord = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isElement = (value: unknown): value is StoredElement =>
  isRecord(value) && typeof value.id === "string" && typeof value.type === "string";

/** A name as it is kept: one line, trimmed, not too long. Blank becomes "Untitled item". */
export function normaliseItemName(name: unknown): string {
  const text = typeof name === "string" ? name : "";
  const trimmed = text.replace(/\s+/g, " ").trim().slice(0, NAME_MAX_LENGTH).trim();
  return trimmed === "" ? UNNAMED_LIBRARY_ITEM : trimmed;
}

/** True for an item that comes with the app (LIB-1), which is never stored or deleted. */
export function isStarterItemId(id: string): boolean {
  return id.startsWith(STARTER_ID_PREFIX);
}

/** The pictures an item's shapes show. */
export function libraryItemFileIds(elements: readonly StoredElement[]): string[] {
  return referencedFileIds(elements);
}

/** A short, stable hash of some text: an id for an item that a file gives none. */
function contentId(text: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    h1 = Math.imul(h1 ^ code, 16777619);
    h2 = Math.imul(h2 ^ code, 2246822519);
  }
  return `lib-${(h1 >>> 0).toString(16).padStart(8, "0")}${(h2 >>> 0).toString(16).padStart(8, "0")}`;
}

/**
 * Reads the text of an `.excalidrawlib` file: version 2 (`libraryItems`, what Excalidraw writes
 * today) and version 1 (`library`, a list of element lists). Deleted shapes are left out, and an
 * item with nothing left is skipped. An item the file gives no id gets one from its content, so
 * importing the same file twice still finds it the second time. Throws `LibraryFileError` for
 * anything that is not a library.
 */
export function parseLibraryFile(text: string): ParsedLibraryFile {
  let document: unknown;
  try {
    document = JSON.parse(text);
  } catch {
    throw new LibraryFileError("It is not an Excalidraw library: its content could not be read.");
  }
  if (!isRecord(document) || document.type !== LIBRARY_FILE_TYPE) {
    throw new LibraryFileError(
      isRecord(document) && document.type === "excalidraw"
        ? "It is an Excalidraw drawing, not a library. Open drawings from the home screen."
        : "It is not an Excalidraw library.",
    );
  }
  const version = typeof document.version === "number" ? document.version : 1;
  if (version > LIBRARY_FILE_VERSION) {
    throw new LibraryFileError(
      `It is a library of a newer format (version ${version}) than this app reads.`,
    );
  }
  const raw: unknown = Array.isArray(document.libraryItems)
    ? document.libraryItems
    : document.library;
  if (!Array.isArray(raw)) throw new LibraryFileError("It is damaged: it has no list of items.");

  const items: LibraryFileItem[] = [];
  const seen = new Set<string>();
  for (const entry of raw) {
    const fields: Json = Array.isArray(entry) ? { elements: entry } : isRecord(entry) ? entry : {};
    if (!Array.isArray(fields.elements)) continue;
    const elements = fields.elements
      .filter(isElement)
      .filter((element) => element.isDeleted !== true);
    if (elements.length === 0) continue;
    const id =
      typeof fields.id === "string" && fields.id !== ""
        ? fields.id
        : contentId(JSON.stringify(elements));
    if (seen.has(id)) continue;
    seen.add(id);
    items.push({
      id,
      name: normaliseItemName(fields.name),
      elements,
      created: typeof fields.created === "number" ? fields.created : 0,
    });
  }

  const wanted = new Set(items.flatMap((item) => libraryItemFileIds(item.elements)));
  const files: LibraryFileImage[] = [];
  const embedded = isRecord(document.files) ? document.files : {};
  for (const id of wanted) {
    const file = embedded[id];
    if (!isRecord(file) || typeof file.dataURL !== "string") continue;
    try {
      const { bytes, mimeType } = dataUrlToBytes(file.dataURL);
      files.push({
        id,
        mimeType: typeof file.mimeType === "string" ? file.mimeType : mimeType,
        bytes,
      });
    } catch {
      // A picture that cannot be decoded is left out; its shape shows as a missing picture.
    }
  }
  return { items, files };
}

/**
 * The text of a standard `.excalidrawlib` file (version 2) with these items, which opens in plain
 * Excalidraw. Pictures the items show go in a `files` table like a drawing's: Excalidraw ignores
 * it, and Triya Board reads it back (DATA-FORMAT.md). Without pictures there is no `files`.
 */
export function serialiseLibraryFile(
  items: readonly LibraryFileItem[],
  source: string,
  files: readonly FileToEmbed[] = [],
): string {
  const document: Json = {
    type: LIBRARY_FILE_TYPE,
    version: LIBRARY_FILE_VERSION,
    source,
    libraryItems: items.map((item) => ({
      id: item.id,
      status: "unpublished",
      created: item.created,
      name: item.name,
      elements: item.elements.filter((element) => element.isDeleted !== true),
    })),
  };
  if (files.length > 0) {
    document.files = Object.fromEntries(
      files.map((file) => [
        file.id,
        { mimeType: file.mimeType, id: file.id, dataURL: file.dataURL, created: file.created },
      ]),
    );
  }
  return `${JSON.stringify(document, null, 2)}\n`;
}

/**
 * The items of `incoming` to add to a library that already holds `existing` ids: merged by item
 * id, so an item that is there (or in the Trash) is skipped, and so is a repeat within the file.
 */
export function itemsToAdd<T extends { readonly id: string }>(
  existing: Iterable<string>,
  incoming: readonly T[],
): { readonly add: T[]; readonly skipped: number } {
  const taken = new Set(existing);
  const add: T[] = [];
  for (const item of incoming) {
    if (taken.has(item.id)) continue;
    taken.add(item.id);
    add.push(item);
  }
  return { add, skipped: incoming.length - add.length };
}

/** The box around some shapes, ignoring rotation: enough to centre them on a point. */
export function elementsBounds(elements: readonly StoredElement[]): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
} {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  const num = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : 0);
  for (const element of elements) {
    const x = num(element.x);
    const y = num(element.y);
    const points = Array.isArray(element.points) ? (element.points as unknown[]) : null;
    if (points && points.length > 0) {
      for (const point of points) {
        const [px, py] = Array.isArray(point) ? point : [0, 0];
        minX = Math.min(minX, x + num(px));
        maxX = Math.max(maxX, x + num(px));
        minY = Math.min(minY, y + num(py));
        maxY = Math.max(maxY, y + num(py));
      }
    } else {
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x + num(element.width));
      maxY = Math.max(maxY, y + num(element.height));
    }
  }
  if (minX > maxX) return { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  return { minX, minY, maxX, maxY };
}

/** Fields Excalidraw gives a new element itself; a copy must not carry the old ones. */
const RENEWED_FIELDS = ["index", "version", "versionNonce", "updated"] as const;

/**
 * Copies an item's shapes for placing on a board, centred on `centre` (LIB-2): every element,
 * group and binding gets a new id, so the same item can be placed twice and each copy stays
 * whole. Links to elements outside the item are dropped. Everything else, Triya Board's own
 * `customData` included, is kept: a balloon from the library takes the next number on the board
 * like any other (ARCHITECTURE §6.5).
 */
export function copyForPlacing(
  elements: readonly StoredElement[],
  centre: { readonly x: number; readonly y: number },
  newId: () => string,
): StoredElement[] {
  const live = elements.filter((element) => element.isDeleted !== true);
  const ids = new Map(live.map((element) => [element.id, newId()]));
  const groups = new Map<string, string>();
  const group = (id: string) => {
    let renamed = groups.get(id);
    if (renamed === undefined) {
      renamed = newId();
      groups.set(id, renamed);
    }
    return renamed;
  };
  const bounds = elementsBounds(live);
  const dx = centre.x - (bounds.minX + bounds.maxX) / 2;
  const dy = centre.y - (bounds.minY + bounds.maxY) / 2;
  const mapped = (id: unknown) => (typeof id === "string" ? (ids.get(id) ?? null) : null);
  const binding = (value: unknown) => {
    if (!isRecord(value)) return value ?? null;
    const elementId = mapped(value.elementId);
    return elementId === null ? null : { ...value, elementId };
  };

  return live.map((element) => {
    const copy: Record<string, unknown> = { ...element };
    for (const field of RENEWED_FIELDS) delete copy[field];
    copy.id = ids.get(element.id);
    if (typeof element.x === "number") copy.x = element.x + dx;
    if (typeof element.y === "number") copy.y = element.y + dy;
    if (Array.isArray(element.groupIds)) {
      copy.groupIds = (element.groupIds as unknown[]).flatMap((id) =>
        typeof id === "string" ? [group(id)] : [],
      );
    }
    if (Array.isArray(element.boundElements)) {
      copy.boundElements = (element.boundElements as unknown[]).flatMap((bound) => {
        if (!isRecord(bound)) return [];
        const id = mapped(bound.id);
        return id === null ? [] : [{ ...bound, id }];
      });
    }
    if ("containerId" in element) copy.containerId = mapped(element.containerId);
    if ("frameId" in element) copy.frameId = mapped(element.frameId);
    if ("startBinding" in element) copy.startBinding = binding(element.startBinding);
    if ("endBinding" in element) copy.endBinding = binding(element.endBinding);
    return copy as StoredElement;
  });
}
