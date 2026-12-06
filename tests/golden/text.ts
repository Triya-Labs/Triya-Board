import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import type { TextFinding } from "./report.ts";

/**
 * The text half of the fidelity suite (OUT-1; docs/TESTING.md): every line of text on a sheet
 * must be in the PDF as text, with the same characters and line breaks, starting where the
 * canvas starts it.
 */

/** One line of text as the canvas places it, in PDF points from the page's bottom-left corner. */
export interface ExpectedLine {
  readonly elementId: string;
  readonly text: string;
  /** The left end of the line on its baseline. */
  readonly x: number;
  readonly y: number;
  /** True when the line runs over the sheet's edge: the PDF need only hold what is on the page. */
  readonly cutAtEdge?: boolean;
}

/** A piece of text as pdf.js reads it from a page. */
export interface PdfTextItem {
  readonly text: string;
  readonly x: number;
  readonly y: number;
}

/** The text pieces of each page of a PDF, in the order the PDF holds them. */
export async function pdfTextItems(bytes: Buffer): Promise<PdfTextItem[][]> {
  const task = getDocument({
    data: new Uint8Array(bytes),
    useWorkerFetch: false,
    useSystemFonts: false,
    verbosity: 0,
  });
  const document = await task.promise;
  try {
    const pages: PdfTextItem[][] = [];
    for (let number = 1; number <= document.numPages; number += 1) {
      const page = await document.getPage(number);
      // As the PDF holds the characters: "µ" stays "µ", "½" stays "½".
      const content = await page.getTextContent({ disableNormalization: true });
      const items: PdfTextItem[] = [];
      for (const item of content.items) {
        if (!("str" in item) || item.str === "") continue;
        items.push({ text: item.str, x: item.transform[4] ?? 0, y: item.transform[5] ?? 0 });
      }
      pages.push(items);
    }
    return pages;
  } finally {
    await task.destroy();
  }
}

/** Text that runs right to left: a reader hands its letters back in an order of its own. */
const RIGHT_TO_LEFT = /[\p{Script=Arabic}\p{Script=Hebrew}]/u;

const letters = (text: string) => [...text.replace(/\s/gu, "")].sort().join("");

/**
 * Looks one line up in a page's text. The line is found when a piece of text that begins it
 * starts within reach, and the pieces from there on spell the whole line.
 */
export function findLine(
  line: ExpectedLine,
  items: readonly PdfTextItem[],
): TextFinding & { readonly ok: boolean } {
  const wanted = line.text;
  const rightToLeft = RIGHT_TO_LEFT.test(wanted);
  let best: { index: number; distance: number } | undefined;
  items.forEach((item, index) => {
    const begins = rightToLeft || wanted.startsWith(item.text);
    if (!begins) return;
    const distance = Math.hypot(item.x - line.x, item.y - line.y);
    if (!best || distance < best.distance) best = { index, distance };
  });
  if (!best) {
    return { elementId: line.elementId, line: wanted, offsetPt: null, found: null, ok: false };
  }
  let found = "";
  for (let index = best.index; index < items.length && found.length < wanted.length; index += 1) {
    const piece = items[index]?.text ?? "";
    if (!rightToLeft && !wanted.startsWith(found + piece)) break;
    found += piece;
  }
  const ok = rightToLeft
    ? letters(found) === letters(wanted)
    : found === wanted || (line.cutAtEdge === true && found !== "" && wanted.startsWith(found));
  return { elementId: line.elementId, line: wanted, offsetPt: best.distance, found, ok };
}
