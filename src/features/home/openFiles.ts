import { dataUrlToBlob } from "@/core/dataUrl";
import { ExcalidrawFileError, parseExcalidrawFile, titleFromFileName } from "@/core/drawingFile";
import { MAX_OPEN_FILE_BYTES } from "@/core/limits";
import type { BoardRecord } from "@/core/model";
import { openStorage } from "@/storage";
import { BOARDS_CHANGED_EVENT } from "@/ui/appEvents";
import { showNotice } from "@/ui/noticeStore";

export { BOARDS_CHANGED_EVENT };

export interface OpenFilesResult {
  /** The boards that were created, one per file that could be read. */
  readonly boards: readonly BoardRecord[];
  /** One sentence per file that could not be opened. Such a file creates nothing. */
  readonly errors: readonly string[];
}

/** Where dropped files go (TREE-10): a project or a folder in it, with its name for the message. */
export interface DropPlace {
  readonly projectId: string;
  readonly folderId: string | null;
  readonly name: string;
}

/**
 * The project or folder of the Explorer row that files were dropped on (TREE-10), as the row
 * names it in its `data-drop-*` attributes; a board's row stands for the place the board is in.
 * Undefined anywhere else.
 */
export function dropPlaceOf(target: Element | null): DropPlace | undefined {
  const row = target?.closest<HTMLElement>("[data-drop-project]");
  const projectId = row?.dataset.dropProject;
  if (!row || !projectId) return undefined;
  return { projectId, folderId: row.dataset.dropFolder || null, name: row.dataset.dropName ?? "" };
}

async function openOne(file: File, place?: DropPlace): Promise<BoardRecord> {
  if (file.size > MAX_OPEN_FILE_BYTES) {
    throw new ExcalidrawFileError("It is too large to open.");
  }
  const parsed = parseExcalidrawFile(await file.text());
  const files = parsed.files.flatMap((embedded) => {
    try {
      return [
        { id: embedded.id, blob: dataUrlToBlob(embedded.dataURL), mimeType: embedded.mimeType },
      ];
    } catch {
      // A picture that cannot be decoded is left out; the drawing still opens.
      return [];
    }
  });
  const storage = await openStorage();
  return storage.boards.importScene({
    title: titleFromFileName(file.name),
    elements: parsed.elements,
    appState: parsed.appState,
    files,
    ...(place ? { projectId: place.projectId, folderId: place.folderId } : {}),
  });
}

/**
 * Opens plain `.excalidraw` files (EXP-5). Each becomes a new board in Unfiled, or in the place
 * the files were dropped on in the Explorer (TREE-10), titled from the file's name, with no
 * sheets, number or revisions. A file that is not a drawing is reported and creates nothing.
 * Everything happens on this device; the files are only read.
 */
export async function openExcalidrawFiles(
  files: readonly File[],
  place?: DropPlace,
): Promise<OpenFilesResult> {
  const boards: BoardRecord[] = [];
  const errors: string[] = [];
  for (const file of files) {
    try {
      boards.push(await openOne(file, place));
    } catch (error) {
      if (!(error instanceof ExcalidrawFileError)) {
        console.error("A file could not be opened", error);
      }
      const reason =
        error instanceof ExcalidrawFileError ? error.message : "It could not be stored.";
      errors.push(`“${file.name}” could not be opened. ${reason}`);
    }
  }
  return { boards, errors };
}

/**
 * Opens files and shows the outcome: one new board is opened at once, several are announced and
 * listed on the home screen, and every file that failed is named with the reason. Files dropped
 * on a folder or project in the Explorer go there, and the Explorer stays: the person is
 * putting things in order, so the new boards are announced where they are (TREE-10).
 */
export async function openFilesAndShow(
  files: readonly File[],
  navigate: (path: string) => void,
  place?: DropPlace,
): Promise<void> {
  if (files.length === 0) return;
  const { boards, errors } = await openExcalidrawFiles(files, place);
  for (const error of errors) showNotice("error", error);
  if (place) {
    if (boards.length === 0) return;
    const [one] = boards;
    if (boards.length === 1 && one) {
      showNotice("info", `“${one.title}” was added to ${place.name}.`, {
        action: { label: "Open", run: () => navigate(`/b/${one.id}`) },
      });
    } else {
      showNotice("info", `${boards.length} boards were added to ${place.name}.`);
    }
    window.dispatchEvent(new Event(BOARDS_CHANGED_EVENT));
    return;
  }
  const [only] = boards;
  if (boards.length === 1 && only) {
    navigate(`/b/${only.id}`);
  } else if (boards.length > 1) {
    showNotice("info", `${boards.length} boards were added to Unfiled.`);
    window.dispatchEvent(new Event(BOARDS_CHANGED_EVENT));
    navigate("/");
  }
}
