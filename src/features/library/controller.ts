import { bytesToDataUrl } from "@/core/dataUrl";
import type { FileToEmbed } from "@/core/drawingFile";
import { EXCALIDRAW_FILE_SOURCE } from "@/core/drawingFile";
import type { LibraryFileImage, LibraryFileItem } from "@/core/library";
import {
  isStarterItemId,
  libraryItemFileIds,
  normaliseItemName,
  parseLibraryFile,
  serialiseLibraryFile,
  UNNAMED_LIBRARY_ITEM,
} from "@/core/library";
import type { LibraryItemRecord, StoredElement, StoredFile, TrashRecord } from "@/core/model";
import type { CanvasApi } from "@/excalidraw";
import type { LibraryAddResult, NewLibraryItem } from "@/storage";

/**
 * The library on a board (LIB-1, LIB-2, ARCHITECTURE §10.5): the starter items that come with
 * the app and the personal library from storage, given to the canvas, shown in the library
 * panel, placed on the board, added to, renamed, deleted to the Trash, imported and exported.
 */

/** An item as the panel shows it, its shapes as the canvas restored them. */
export interface LibraryPanelItem {
  readonly id: string;
  readonly name: string;
  readonly elements: readonly StoredElement[];
  /** Comes with the app: it can be copied into the personal library, not changed or deleted. */
  readonly starter: boolean;
}

export interface LibraryState {
  readonly status: "idle" | "loading" | "ready" | "failed";
  /** The personal library, newest first. */
  readonly mine: readonly LibraryPanelItem[];
  /** The starter items, in their own order. */
  readonly starter: readonly LibraryPanelItem[];
}

/** What the library needs from storage. The app's `Storage` is one; tests make their own. */
export interface LibraryStore {
  readonly library: {
    list(): Promise<LibraryItemRecord[]>;
    add(
      items: readonly NewLibraryItem[],
      files?: readonly LibraryFileImage[],
    ): Promise<LibraryAddResult>;
    rename(id: string, name: string): Promise<LibraryItemRecord>;
  };
  readonly trash: { trashLibraryItem(id: string): Promise<TrashRecord> };
  readonly blobs: { getFiles(hashes: readonly string[]): Promise<StoredFile[]> };
}

export interface LibraryControllerOptions {
  readonly canvas: CanvasApi;
  readonly store: LibraryStore;
  /** The text of the bundled starter library (`starter.excalidrawlib`). */
  readonly starterText: string;
  /** Told when something worth saying happened, or went wrong. */
  readonly notify: (kind: "info" | "error", text: string) => void;
}

export interface ImportOutcome {
  readonly added: number;
  readonly skipped: number;
}

export interface LibraryController {
  getState(): LibraryState;
  subscribe(listener: () => void): () => void;
  /** Reads the library and gives it to the canvas. Safe to call again: it reads it afresh. */
  load(): Promise<void>;
  /** Adds the shapes selected on the board as a new item of the personal library. */
  addSelection(): Promise<void>;
  /** Places a copy of an item in the middle of the view. */
  place(id: string): void;
  rename(id: string, name: string): Promise<void>;
  /** Moves a personal item to the Trash. Starter items cannot be deleted. */
  remove(id: string): Promise<void>;
  /** Copies a starter item into the personal library, where it can be renamed and changed. */
  copyToMine(id: string): Promise<void>;
  /** The personal library as a standard `.excalidrawlib` file. */
  exportText(): Promise<string>;
  /** Imports a library file: merged by item id, items the library has are skipped. */
  importText(text: string): Promise<ImportOutcome>;
  dispose(): void;
}

/** A name for new shapes: their first line of text, or "Untitled item". */
export function suggestItemName(elements: readonly StoredElement[]): string {
  for (const element of elements) {
    if (element.type !== "text") continue;
    const text = typeof element.originalText === "string" ? element.originalText : element.text;
    if (typeof text !== "string") continue;
    const line = text.split("\n").find((part) => part.trim() !== "");
    if (line) return normaliseItemName(line.length > 40 ? `${line.slice(0, 40).trim()}…` : line);
  }
  return UNNAMED_LIBRARY_ITEM;
}

/**
 * The shapes to add for a selection: what is selected, with the text inside it and what lies in
 * a selected frame, in drawing order. The same as Excalidraw's own "Add to library".
 */
export function selectedShapes(
  elements: readonly StoredElement[],
  selectedIds: readonly string[],
): StoredElement[] {
  const selected = new Set(selectedIds);
  return elements.filter(
    (element) =>
      selected.has(element.id) ||
      (typeof element.containerId === "string" && selected.has(element.containerId)) ||
      (typeof element.frameId === "string" && selected.has(element.frameId)),
  );
}

const plural = (count: number, one: string, many = `${one}s`) =>
  `${count} ${count === 1 ? one : many}`;

export function createLibraryController({
  canvas,
  store,
  starterText,
  notify,
}: LibraryControllerOptions): LibraryController {
  let state: LibraryState = { status: "idle", mine: [], starter: [] };
  const listeners = new Set<() => void>();
  let disposed = false;
  /** Bumped by every load, so that only the latest one is shown. */
  let generation = 0;
  /** Pictures already handed to the canvas. */
  const filesOnCanvas = new Set<string>();

  const update = (next: Partial<LibraryState>) => {
    state = { ...state, ...next };
    for (const listener of [...listeners]) listener();
  };

  const starterItems = (): LibraryFileItem[] => {
    try {
      return parseLibraryFile(starterText).items.filter((item) => isStarterItemId(item.id));
    } catch (error) {
      console.error("The starter library could not be read", error);
      return [];
    }
  };

  /** Hands the canvas the pictures personal items show, so it can preview and place them. */
  const givePictures = async (records: readonly LibraryItemRecord[]) => {
    const wanted = [...new Set(records.flatMap((record) => record.fileIds))].filter(
      (id) => !filesOnCanvas.has(id),
    );
    if (wanted.length === 0) return;
    const files = await store.blobs.getFiles(wanted);
    const converted = await Promise.all(
      files.map(async (file) => ({
        id: file.id,
        mimeType: file.mimeType,
        dataURL: bytesToDataUrl(new Uint8Array(await file.blob.arrayBuffer()), file.mimeType),
      })),
    );
    canvas.addFiles(converted);
    for (const file of converted) filesOnCanvas.add(file.id);
  };

  const load = async () => {
    const ticket = ++generation;
    if (state.status !== "ready") update({ status: "loading" });
    try {
      const records = await store.library.list();
      const starter = starterItems();
      await givePictures(records);
      const mine = records.map((record) => ({
        id: record.id,
        name: record.name,
        elements: record.elements,
        created: record.createdAt,
      }));
      // Excalidraw reads the library as a file, as it would any other (LIB-1): what it gives
      // back is what the panel shows and places.
      const restored = await canvas.setLibrary(
        serialiseLibraryFile([...mine, ...starter], EXCALIDRAW_FILE_SOURCE),
      );
      if (disposed || ticket !== generation) return;
      const byId = new Map(restored.map((item) => [item.id, item]));
      const shown = (item: LibraryFileItem, isStarter: boolean): LibraryPanelItem => ({
        id: item.id,
        name: item.name,
        elements: byId.get(item.id)?.elements ?? item.elements,
        starter: isStarter,
      });
      update({
        status: "ready",
        mine: mine.map((item) => shown(item, false)),
        starter: starter.map((item) => shown(item, true)),
      });
    } catch (error) {
      console.error("The library could not be read", error);
      if (!disposed && ticket === generation) update({ status: "failed" });
    }
  };

  /** Adds items to the personal library, with the pictures they show, and shows them. */
  const add = async (
    items: readonly NewLibraryItem[],
    files: readonly LibraryFileImage[],
  ): Promise<LibraryAddResult> => {
    const result = await store.library.add(items, files);
    await load();
    return result;
  };

  /** The pictures shapes on the board show, as bytes, for storing with an item. */
  const picturesOnCanvas = async (
    elements: readonly StoredElement[],
  ): Promise<LibraryFileImage[]> =>
    Promise.all(
      canvas.collectFiles(libraryItemFileIds(elements)).map(async (file) => ({
        id: file.id,
        mimeType: file.mimeType,
        bytes: new Uint8Array(await file.blob.arrayBuffer()),
      })),
    );

  // Excalidraw's own "Add to library", and a library file dropped on the canvas, go to the
  // personal library like any other addition.
  const stopListening = canvas.onLibraryAdded((items) => {
    void (async () => {
      const shapes = items.map((item) => ({
        id: item.id,
        name: item.name || suggestItemName(item.elements),
        elements: item.elements,
      }));
      const pictures = await picturesOnCanvas(items.flatMap((item) => item.elements));
      const result = await add(shapes, pictures);
      if (result.added.length > 0) {
        notify("info", `Added ${plural(result.added.length, "item")} to My library.`);
      }
    })().catch((error: unknown) => {
      console.error("The item could not be added to the library", error);
      notify("error", "The item could not be added to the library.");
    });
  });

  const find = (id: string) =>
    state.mine.find((item) => item.id === id) ?? state.starter.find((item) => item.id === id);

  return {
    getState: () => state,

    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    load,

    async addSelection() {
      const elements = canvas.getElements() as unknown as readonly StoredElement[];
      const shapes = selectedShapes(elements, canvas.getSelectedElementIds());
      if (shapes.length === 0) {
        notify("info", "Select shapes on the board first, then add them to the library.");
        return;
      }
      try {
        const name = suggestItemName(shapes);
        await add([{ name, elements: shapes }], await picturesOnCanvas(shapes));
        notify("info", `“${name}” was added to My library.`);
      } catch (error) {
        console.error("The selection could not be added to the library", error);
        notify("error", "The selection could not be added to the library.");
      }
    },

    place(id) {
      const item = find(id);
      if (item) canvas.placeElements(item.elements);
    },

    async rename(id, name) {
      if (isStarterItemId(id)) return;
      try {
        await store.library.rename(id, name);
        await load();
      } catch (error) {
        console.error("The library item could not be renamed", error);
        notify("error", "The item could not be renamed.");
      }
    },

    async remove(id) {
      const item = state.mine.find((candidate) => candidate.id === id);
      if (!item) return;
      try {
        await store.trash.trashLibraryItem(id);
        await load();
        notify("info", `“${item.name}” was moved to the Trash. It can be restored for 30 days.`);
      } catch (error) {
        console.error("The library item could not be deleted", error);
        notify("error", "The item could not be deleted.");
      }
    },

    async copyToMine(id) {
      const item = state.starter.find((candidate) => candidate.id === id);
      if (!item) return;
      try {
        await add([{ name: item.name, elements: item.elements }], []);
        notify("info", `“${item.name}” was copied to My library.`);
      } catch (error) {
        console.error("The starter item could not be copied", error);
        notify("error", "The item could not be copied to My library.");
      }
    },

    async exportText() {
      const records = await store.library.list();
      const fileIds = [...new Set(records.flatMap((record) => record.fileIds))];
      const files: FileToEmbed[] = await Promise.all(
        (await store.blobs.getFiles(fileIds)).map(async (file) => ({
          id: file.id,
          mimeType: file.mimeType,
          dataURL: bytesToDataUrl(new Uint8Array(await file.blob.arrayBuffer()), file.mimeType),
          created: 0,
        })),
      );
      return serialiseLibraryFile(
        records.map((record) => ({
          id: record.id,
          name: record.name,
          elements: record.elements,
          created: record.createdAt,
        })),
        EXCALIDRAW_FILE_SOURCE,
        files,
      );
    },

    async importText(text) {
      // Throws `LibraryFileError`, which says why, for a file that is not a library.
      const parsed = parseLibraryFile(text);
      const result = await add(
        parsed.items.map((item) => ({
          id: item.id,
          // An item Excalidraw made without a name is named after its text, as one added here.
          name: item.name === UNNAMED_LIBRARY_ITEM ? suggestItemName(item.elements) : item.name,
          elements: item.elements,
          ...(item.created > 0 ? { createdAt: item.created } : {}),
        })),
        parsed.files,
      );
      return { added: result.added.length, skipped: result.skipped };
    },

    dispose() {
      disposed = true;
      stopListening();
      listeners.clear();
    },
  };
}
