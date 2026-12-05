import { pickPersistedAppState } from "./appState";
import { referencedFileIds } from "./draftContent";
import { NAME_MAX_LENGTH } from "./limits";
import type { PersistedAppState, StoredElement } from "./model";
import { DEFAULT_BOARD_TITLE } from "./model";

/**
 * Reading a plain `.excalidraw` file (EXP-5): the standard JSON document Excalidraw saves. The
 * file becomes a new board; nothing in it is trusted beyond being a drawing. The canvas itself
 * repairs old or odd elements when the board is first opened, exactly as Excalidraw does for a
 * file it loads.
 */

/** Why a file could not be opened, in words fit to show the user. */
export class ExcalidrawFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ExcalidrawFileError";
  }
}

/** An image inside the file, still in the form the file holds it. */
export interface EmbeddedFile {
  readonly id: string;
  readonly dataURL: string;
  readonly mimeType: string;
}

export interface ParsedExcalidrawFile {
  /** The drawing, without deleted elements. */
  readonly elements: readonly StoredElement[];
  /** The saved part of the file's app state, without the place the view was scrolled to. */
  readonly appState: PersistedAppState;
  /** The images the elements use and the file carries. */
  readonly files: readonly EmbeddedFile[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isElement(value: unknown): value is StoredElement {
  return isRecord(value) && typeof value.id === "string" && typeof value.type === "string";
}

/**
 * Parses the text of a `.excalidraw` file. Throws `ExcalidrawFileError` for anything that is not
 * one; the caller then creates nothing.
 */
export function parseExcalidrawFile(text: string): ParsedExcalidrawFile {
  let document: unknown;
  try {
    document = JSON.parse(text);
  } catch {
    throw new ExcalidrawFileError("It is not an Excalidraw file: its content could not be read.");
  }
  if (!isRecord(document)) {
    throw new ExcalidrawFileError("It is not an Excalidraw file.");
  }
  if (document.type === "excalidrawlib") {
    throw new ExcalidrawFileError(
      "It is an Excalidraw library, not a drawing. Libraries cannot be opened as a board.",
    );
  }
  if (document.type !== "excalidraw" || !Array.isArray(document.elements)) {
    throw new ExcalidrawFileError("It is not an Excalidraw file.");
  }
  if (!document.elements.every(isElement)) {
    throw new ExcalidrawFileError("It is damaged: some of its shapes could not be read.");
  }

  const elements = document.elements.filter((element) => element.isDeleted !== true);

  // Where the view was scrolled to belongs to another screen. Without it the board opens centred
  // on its content.
  const {
    scrollX: _x,
    scrollY: _y,
    zoom: _zoom,
    ...appState
  } = pickPersistedAppState(isRecord(document.appState) ? document.appState : {});

  const files: EmbeddedFile[] = [];
  const embedded = isRecord(document.files) ? document.files : {};
  for (const id of referencedFileIds(elements)) {
    const file = embedded[id];
    if (!isRecord(file) || typeof file.dataURL !== "string") continue;
    if (!file.dataURL.startsWith("data:")) continue;
    files.push({
      id,
      dataURL: file.dataURL,
      mimeType: typeof file.mimeType === "string" ? file.mimeType : "application/octet-stream",
    });
  }
  return { elements, appState, files };
}

/** The title a board gets from the name of the file it came from: "Pump room.excalidraw". */
export function titleFromFileName(fileName: string): string {
  const base = fileName.replace(/^.*[\\/]/, "").replace(/(\.excalidraw)?(\.json|\.txt)?$/i, "");
  const title = base.replace(/\s+/g, " ").trim().slice(0, NAME_MAX_LENGTH).trim();
  return title === "" ? DEFAULT_BOARD_TITLE : title;
}

/** True for a file name the app treats as a drawing when it is dropped onto the app. */
export function isExcalidrawFileName(fileName: string): boolean {
  return /\.excalidraw(\.json)?$/i.test(fileName);
}
