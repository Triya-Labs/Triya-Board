import type { Page } from "@playwright/test";
import { andWaitForSave, drawShape, interactiveCanvas, openEditor, selectTool } from "./canvas.ts";
import { expect, test } from "./fixtures.ts";
import {
  exportCurrentPdf,
  issueRevision,
  pageOperations,
  readPdf,
  storedBlob,
  textOnPage,
  waitForRevisions,
} from "./revisions.ts";
import type { SheetOnCanvas } from "./sheets.ts";
import { placeSheet } from "./sheets.ts";

interface Note {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly fontSize: number;
  readonly lineHeight: number;
  readonly text: string;
}

/** The notes on the canvas that a person wrote, in drawing order. */
async function notes(page: Page): Promise<Note[]> {
  return page.evaluate(() =>
    (window.__triyaCanvas?.getElements() ?? [])
      .filter((element) => element.type === "text" && !element.customData?.triya)
      .map((element) => {
        const { x, y, width, height } = element;
        const { fontSize, lineHeight, text } = element as unknown as {
          fontSize: number;
          lineHeight: number;
          text: string;
        };
        return { x, y, width, height, fontSize, lineHeight, text };
      }),
  );
}

/** Writes lines of text on the canvas with the text tool, at a place given as fractions. */
async function writeLines(
  page: Page,
  lines: readonly string[],
  at: { x: number; y: number },
): Promise<void> {
  await selectTool(page, "text");
  const box = await interactiveCanvas(page).boundingBox();
  if (!box) throw new Error("The canvas is not visible");
  await page.mouse.click(box.x + box.width * at.x, box.y + box.height * at.y);
  for (const [index, line] of lines.entries()) {
    if (index > 0) await page.keyboard.press("Enter");
    await page.keyboard.type(line);
  }
  await page.keyboard.press("Escape");
}

/** A rectangle and a note of two lines on an A4 landscape sheet, stored. */
async function boardWithNote(page: Page, lines: readonly string[]): Promise<SheetOnCanvas> {
  await openEditor(page);
  let sheet: SheetOnCanvas | undefined;
  await andWaitForSave(page, async () => {
    await drawShape(page, "rectangle", { x: 0.42, y: 0.4 }, { x: 0.52, y: 0.5 });
    await writeLines(page, lines, { x: 0.55, y: 0.52 });
    sheet = await placeSheet(page, { size: "A4", orientation: "landscape" });
  });
  if (!sheet) throw new Error("The sheet was not placed");
  await waitForRevisions(page);
  return sheet;
}

test.describe("OUT-1, OUT-5: the PDF is vector shapes and real text", () => {
  test("an issued PDF holds its text as text, line for line where the canvas has it, and no picture", async ({
    page,
  }) => {
    const sheet = await boardWithNote(page, ["Pump P-101", "2 x 100 % duty"]);
    const [note] = await notes(page);
    if (!note) throw new Error("The note was not written");
    expect(note.text).toBe("Pump P-101\n2 x 100 % duty");

    const issued = await issueRevision(page);
    expect(issued.pdfEngine).toBe("vector-1");
    const bytes = await storedBlob(page, issued.pdfBlob);

    // Both lines can be read out of the PDF, each as a line of its own (OUT-1).
    const texts = await textOnPage(bytes);
    const first = texts.find((item) => item.text === "Pump P-101");
    const second = texts.find((item) => item.text === "2 x 100 % duty");
    expect(first, "the first line is real text").toBeDefined();
    expect(second, "the second line is real text").toBeDefined();
    if (!first || !second) return;

    // They are where the canvas has them (OUT-5): a scene unit is three quarters of a point.
    const points = 0.75 / (sheet.width / 1122.52);
    expect(first.size).toBeCloseTo(note.fontSize * points, 1);
    expect(second.size).toBeCloseTo(first.size, 3);
    expect(first.x).toBeCloseTo((note.x - sheet.x) * points, 0);
    expect(second.x).toBeCloseTo(first.x, 1);
    // One line of the canvas below the other.
    expect(first.y - second.y).toBeCloseTo(note.fontSize * note.lineHeight * points, 1);
    // The baseline of the first line lies inside the first line's share of the note's box.
    const pageHeight = 595.28;
    const boxTop = pageHeight - (note.y - sheet.y) * points;
    expect(first.y).toBeLessThan(boxTop);
    expect(first.y).toBeGreaterThan(boxTop - note.fontSize * note.lineHeight * points);

    // The title strip's text is text as well, and the page holds shapes and no picture at all.
    const pdf = await readPdf(bytes);
    expect(pdf.pageTexts[0]).toContain("Untitled sketch");
    const operations = await pageOperations(bytes);
    expect(operations.constructPath ?? 0).toBeGreaterThan(0);
    expect(operations.showText ?? 0).toBeGreaterThanOrEqual(3);
    expect(operations.paintImageXObject ?? 0).toBe(0);
    expect(operations.paintInlineImageXObject ?? 0).toBe(0);
  });

  test("text that no bundled font can draw becomes a picture of that text alone, and can still be found", async ({
    page,
  }) => {
    await boardWithNote(page, ["Checked \u{1F44D}"]);
    const [note] = await notes(page);
    expect(note?.text).toBe("Checked \u{1F44D}");

    // An unissued board: its PDF is a draft, made by the same engine.
    const file = await exportCurrentPdf(page);
    const pdf = await readPdf(file.bytes);
    expect(pdf.pageCount).toBe(1);
    // The words are in the PDF for a search to find (OUT-1) …
    expect(pdf.pageTexts[0]).toContain("Checked");
    expect(pdf.pageTexts[0]).toContain("\u{1F44D}");
    // … under one picture, of the note and of nothing else: the rectangle and the title strip
    // are shapes and text as before (OUT-5, "only that element").
    const operations = await pageOperations(file.bytes);
    expect(operations.paintImageXObject ?? 0).toBe(1);
    expect(operations.constructPath ?? 0).toBeGreaterThan(0);
    const strip = (await textOnPage(file.bytes)).find((item) => item.text === "Untitled sketch");
    expect(strip, "the title strip is still real text").toBeDefined();
  });
});
