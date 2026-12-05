/**
 * Which dropped files are drawings. Kept apart from the reader in `drawingFile.ts`: the app
 * shell needs only this to decide who gets a drop, and should not carry the reader with it.
 */

/**
 * True for a file the app opens as a new board when it is dropped onto a board, instead of
 * leaving it to the canvas: a `.excalidraw` file, or JSON that may be one. Everything else
 * dropped on a board (a picture, for example) belongs to the canvas.
 */
export function isExcalidrawFileName(fileName: string): boolean {
  return /\.(excalidraw|json)$/i.test(fileName);
}
