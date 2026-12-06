import { referencedFileIds } from "@/core/draftContent";
import type { PersistedAppState } from "@/core/model";
import type { CanvasApi, InitialScene } from "@/excalidraw";
import type { Storage } from "@/storage";

/** Reads a board's stored draft in the form the canvas opens it. */
export async function loadScene(storage: Storage, boardId: string): Promise<InitialScene> {
  const draft = await storage.drafts.get(boardId);
  if (!draft) return { elements: [], appState: {}, files: [] };
  const files = await storage.blobs.getFiles(draft.fileIds);
  return {
    elements: draft.elements,
    appState: draft.appState,
    files,
    // A drawing that came from a file has never been on this screen and has no scroll position
    // yet (EXP-5): it opens with its content in view. A new, blank board has nothing to centre.
    centreOnContent: draft.appState.scrollX === undefined && draft.elements.length > 0,
  };
}

export type SaveOutcome =
  /** The draft was written. */
  | {
      readonly kind: "saved";
      readonly appState: PersistedAppState;
      /** The hash of the user's content as it is stored now (REV-9). */
      readonly draftHash: string;
    }
  /** Nothing had changed since the last save, so nothing was written. */
  | { readonly kind: "unchanged" }
  /** The canvas has left the screen. Its scene is gone and is not saved. */
  | { readonly kind: "gone" };

/** What the canvas showed at a moment when all of it was known to be stored. */
export interface DraftBaseline {
  readonly fingerprint: string;
  /** Image files the canvas held at that moment. They came from storage. */
  readonly storedFileIds: readonly string[];
}

/** What would be saved right now, and a fingerprint of it. */
function inspect(canvas: CanvasApi, stored: ReadonlySet<string>) {
  const snapshot = canvas.snapshotScene();
  if (!snapshot) return undefined;
  const wanted = referencedFileIds(snapshot.elements).filter((id) => !stored.has(id));
  const available = canvas.availableFileIds(wanted);
  // Image data can arrive after its element. The number of files still awaited is part of the
  // fingerprint, so the arrival of one counts as a change and gets it stored.
  const awaited = wanted.length - available.length;
  return { snapshot, available, fingerprint: `${snapshot.fingerprint}|${awaited}` };
}

/**
 * Notes what the canvas shows as "already saved". Take it when the canvas has just opened the
 * stored draft, before the user can have changed anything.
 */
export function takeDraftBaseline(canvas: CanvasApi): DraftBaseline | undefined {
  const opened = inspect(canvas, new Set());
  return opened && { fingerprint: opened.fingerprint, storedFileIds: opened.available };
}

export interface DraftSaverOptions {
  readonly storage: Storage;
  readonly boardId: string;
  readonly canvas: CanvasApi;
  /**
   * The state that is already stored. Left out, it is taken now, which is right when the canvas
   * still shows exactly the stored draft.
   */
  readonly baseline?: DraftBaseline;
  /** Called just before a write starts. */
  readonly onWriting?: () => void;
}

/**
 * Returns a function that saves the canvas to the board's draft, but only when something that is
 * stored has changed since the baseline or the last save (ARCHITECTURE §5.3).
 *
 * The canvas reports changes for many things that are not stored, such as the selection or a
 * hover. Comparing fingerprints here keeps those from causing writes.
 */
export function createDraftSaver(options: DraftSaverOptions): () => Promise<SaveOutcome> {
  const { storage, boardId, canvas, onWriting } = options;
  /** File ids known to be in the blob store. */
  const stored = new Set<string>();
  let primed = false;
  let lastSaved: string | undefined;

  const baseline = options.baseline ?? takeDraftBaseline(canvas);
  if (baseline) {
    for (const id of baseline.storedFileIds) stored.add(id);
    lastSaved = baseline.fingerprint;
    primed = true;
  }

  return async () => {
    const current = inspect(canvas, stored);
    if (!current) return { kind: "gone" };
    if (primed && current.fingerprint === lastSaved) return { kind: "unchanged" };

    onWriting?.();
    const { elements, appState } = current.snapshot;
    const saved = await storage.drafts.save({
      boardId,
      elements,
      appState,
      files: canvas.collectFiles(current.available),
    });
    for (const id of current.available) stored.add(id);

    // An image this editor believed to be stored can be gone: it was off the drawing while
    // another window emptied the Trash, and an undo has brought it back. The canvas still holds
    // its data, so it is stored again at once.
    const lost = saved.missingFileIds.filter((id) => stored.has(id));
    if (lost.length > 0) {
      for (const id of lost) stored.delete(id);
      const held = canvas.availableFileIds(lost);
      if (held.length > 0) {
        await storage.drafts.save({
          boardId,
          elements,
          appState,
          files: canvas.collectFiles(held),
        });
        for (const id of held) stored.add(id);
      }
    }
    // What is stored now is what the canvas showed when this save began, and nothing later. The
    // canvas may have changed while the write was under way: text finished, another shape, an
    // image's data arriving. Looking at it again here would mark that change as saved without
    // its ever having been written, and the next save would find "nothing changed".
    lastSaved = current.fingerprint;
    primed = true;
    return { kind: "saved", appState: current.snapshot.appState, draftHash: saved.draftHash };
  };
}
