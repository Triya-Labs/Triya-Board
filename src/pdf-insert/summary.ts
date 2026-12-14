import type { InsertMode } from "@/core/pdfInsert";

/**
 * The words of the PDF insert dialog that depend on the choice (UI-14): how many pages are
 * chosen, and what inserting them will do. Kept apart from the dialog, so unit tests pin them.
 */

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** "2 of 12 pages chosen". */
export function chosenCount(chosen: number, pages: number): string {
  return `${chosen} of ${plural(pages, "page")} chosen`;
}

/**
 * What inserting will put on the board: where, and how many, before anything is written. Null
 * while there is nothing to insert.
 */
export function placementSummary(
  chosen: number,
  mode: InsertMode | undefined,
  sheetsOnBoard: number,
): string | null {
  if (chosen === 0 || mode === undefined) return null;
  if (mode === "reference") {
    return `${chosen === 1 ? "1 picture goes" : `${chosen} pictures go`} in the middle of the view, side by side. ${chosen === 1 ? "It prints" : "They print"} only where a sheet covers ${chosen === 1 ? "it" : "them"}.`;
  }
  const first = sheetsOnBoard + 1;
  const last = sheetsOnBoard + chosen;
  const where = chosen === 1 ? `Sheet ${first}` : `Sheets ${first} to ${last}`;
  return `${where} ${chosen === 1 ? "is" : "are"} added after the board's ${plural(sheetsOnBoard, "sheet")}, each the size of its page, with the page locked behind it.`;
}
