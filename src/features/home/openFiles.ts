import { dataUrlToBlob } from "@/core/dataUrl";
import { ExcalidrawFileError, parseExcalidrawFile, titleFromFileName } from "@/core/drawingFile";
import { MAX_OPEN_FILE_BYTES } from "@/core/limits";
import type { BoardRecord } from "@/core/model";
import { openStorage } from "@/storage";
import { showNotice } from "@/ui/noticeStore";

/** Sent on `window` when boards were added outside the home screen's own actions. */
export const BOARDS_CHANGED_EVENT = "triya:boards-changed";

export interface OpenFilesResult {
  /** The boards that were created, one per file that could be read. */
  readonly boards: readonly BoardRecord[];
  /** One sentence per file that could not be opened. Such a file creates nothing. */
  readonly errors: readonly string[];
}

async function openOne(file: File): Promise<BoardRecord> {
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
  });
}

/**
 * Opens plain `.excalidraw` files (EXP-5). Each becomes a new board in Unfiled, titled from the
 * file's name, with no sheets, number or revisions. A file that is not a drawing is reported and
 * creates nothing. Everything happens on this device; the files are only read.
 */
export async function openExcalidrawFiles(files: readonly File[]): Promise<OpenFilesResult> {
  const boards: BoardRecord[] = [];
  const errors: string[] = [];
  for (const file of files) {
    try {
      boards.push(await openOne(file));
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
 * listed on the home screen, and every file that failed is named with the reason.
 */
export async function openFilesAndShow(
  files: readonly File[],
  navigate: (path: string) => void,
): Promise<void> {
  if (files.length === 0) return;
  const { boards, errors } = await openExcalidrawFiles(files);
  for (const error of errors) showNotice("error", error);
  const [only] = boards;
  if (boards.length === 1 && only) {
    navigate(`/b/${only.id}`);
  } else if (boards.length > 1) {
    showNotice("info", `${boards.length} boards were added to Unfiled.`);
    window.dispatchEvent(new Event(BOARDS_CHANGED_EVENT));
    navigate("/");
  }
}
