import type { Page } from "@playwright/test";
import { andWaitForSave, dragPointer, drawShape, openEditor, selectTool } from "./canvas.ts";
import { expect, test } from "./fixtures.ts";
import {
  imagesOnCanvas,
  insertFromPdf,
  PAGE,
  samplePdf,
  stampFrame,
  stampParts,
  stampTexts,
  storedBlobCount,
} from "./pdfInsert.ts";
import { issueRevision, pageOperations, readPdf, storedBlob, textOnPage } from "./revisions.ts";
import type { SheetOnCanvas } from "./sheets.ts";
import { onScreen, sheetInView, sheetsOnCanvas } from "./sheets.ts";
import { stripParts } from "./strip.ts";

/** The sheets' papers in points, as their metadata keeps them. */
async function sheetPapers(page: Page) {
  return page.evaluate(() => {
    const canvas = window.__triyaCanvas;
    if (!canvas) throw new Error("The canvas test hook is missing");
    return canvas
      .getElements()
      .filter((element) => element.customData?.triya?.kind === "sheet")
      .map((element) => ({
        id: element.id,
        paper: element.customData?.triya?.paper as
          | { widthPt: number; heightPt: number }
          | undefined,
        source: element.customData?.triya?.source as string | undefined,
      }));
  });
}

/** Inserts one page of the given size as a sheet background, and waits for its stamp. */
async function pageAsSheet(
  page: Page,
  size: { width: number; height: number },
): Promise<SheetOnCanvas> {
  await insertFromPdf(page, samplePdf([size]), { pageCount: 1, pages: [1], mode: "background" });
  await expect.poll(async () => (await sheetsOnCanvas(page)).length).toBe(1);
  const [sheet] = await sheetsOnCanvas(page);
  if (!sheet) throw new Error("no sheet");
  await expect.poll(async () => (await stampParts(page)).length).toBeGreaterThan(0);
  await sheetInView(page, sheet);
  return sheet;
}

test.describe("IN-3, TTL-4: PDF pages as sheet backgrounds", () => {
  test("a page becomes a sheet of its size, with the page locked behind it and a stamp", async ({
    page,
  }) => {
    await openEditor(page);
    const sheet = await pageAsSheet(page, PAGE.A4);

    const [paper] = await sheetPapers(page);
    expect(paper?.source).toBe("pdf");
    expect(Math.abs((paper?.paper?.widthPt ?? 0) - PAGE.A4.width)).toBeLessThanOrEqual(1);
    expect(Math.abs((paper?.paper?.heightPt ?? 0) - PAGE.A4.height)).toBeLessThanOrEqual(1);
    expect(sheet.name).toBe("Sheet 1 — A4 portrait");

    const [background] = await imagesOnCanvas(page);
    expect(background).toMatchObject({
      locked: true,
      frameId: sheet.id,
      kind: "sheetBackground",
      sheetId: sheet.id,
      x: sheet.x,
      y: sheet.y,
    });
    expect(background?.width).toBeCloseTo(sheet.width, 3);
    expect(background?.height).toBeCloseTo(sheet.height, 3);

    // A stamp, and no title strip on this sheet.
    expect(await stampTexts(page, sheet.id)).toMatchObject({
      mark: "MARKED-UP",
      "field:revision": "–",
    });
    expect((await stripParts(page)).filter((part) => part.sheetId === sheet.id)).toEqual([]);
    // No question for the author's name: the stamp does not show one.
    await expect(page.getByTestId("author-dialog")).toHaveCount(0);
  });

  test("a page of no named size makes a sheet, and a PDF page, of exactly that size", async ({
    page,
  }) => {
    await openEditor(page);
    const sheet = await pageAsSheet(page, PAGE.ODD);
    expect(sheet.name).toBe("Sheet 1 — 500 × 300 mm");
    const [paper] = await sheetPapers(page);
    expect(Math.abs((paper?.paper?.widthPt ?? 0) - PAGE.ODD.width)).toBeLessThanOrEqual(1);
    expect(Math.abs((paper?.paper?.heightPt ?? 0) - PAGE.ODD.height)).toBeLessThanOrEqual(1);

    const issued = await issueRevision(page, { label: "A" });
    const pdf = await readPdf(await storedBlob(page, issued.pdfBlob));
    expect(pdf.pageCount).toBe(1);
    expect(Math.abs((pdf.pageSizes[0]?.width ?? 0) - PAGE.ODD.width)).toBeLessThanOrEqual(1);
    expect(Math.abs((pdf.pageSizes[0]?.height ?? 0) - PAGE.ODD.height)).toBeLessThanOrEqual(1);
  });

  test("issuing a marked-up sheet gives a page with the background, the mark-up and the stamp", async ({
    page,
  }) => {
    await openEditor(page);
    const sheet = await pageAsSheet(page, PAGE.A4);
    // Mark-up: a box drawn over the page.
    await andWaitForSave(page, () =>
      drawShape(page, "rectangle", { x: 0.45, y: 0.3 }, { x: 0.55, y: 0.45 }),
    );
    const issued = await issueRevision(page, { label: "B" });
    await expect.poll(() => stampTexts(page, sheet.id)).toMatchObject({ "field:revision": "B" });

    const bytes = await storedBlob(page, issued.pdfBlob);
    const operations = await pageOperations(bytes);
    // The page's picture, embedded as it is stored, once.
    expect(operations.paintImageXObject).toBe(1);
    // The mark-up and the stamp's lines are vector shapes, the stamp's text real text.
    expect(operations.constructPath ?? 0).toBeGreaterThan(0);
    const texts = (await textOnPage(bytes)).map((piece) => piece.text);
    expect(texts).toContain("MARKED-UP");
    expect(texts).toContain("B");
    expect(texts).toContain(issued.date);
  });

  test("the stamp can be dragged within its sheet, snaps back when dropped outside, and puts back edited text", async ({
    page,
  }) => {
    await openEditor(page);
    const sheet = await pageAsSheet(page, PAGE.A4);
    await selectTool(page, "selection");
    const start = await stampFrame(page, sheet.id);

    // Drag it up and to the left, by its "MARKED-UP" cell.
    const grab = await onScreen(page, {
      x: start.x + start.width * 0.85,
      y: start.y + start.height / 2,
    });
    const into = await onScreen(page, {
      x: sheet.x + sheet.width * 0.3,
      y: sheet.y + sheet.height * 0.2,
    });
    await dragPointer(page, grab, into, 8);
    await expect
      .poll(async () => (await stampFrame(page, sheet.id)).y, { message: "the stamp moved" })
      .toBeLessThan(start.y - sheet.height * 0.3);
    const moved = await stampFrame(page, sheet.id);
    expect(moved.x).toBeGreaterThanOrEqual(sheet.x);
    // All of it moved: its text is still in its outline.
    const mark = (await stampParts(page)).find((part) => part.part === "mark");
    expect(mark?.x).toBeGreaterThan(moved.x);
    expect((mark?.x ?? 0) + (mark?.width ?? 0)).toBeLessThan(moved.x + moved.width);

    // Dropped far outside the sheet, to the right: it comes back onto the sheet.
    const again = await onScreen(page, {
      x: moved.x + moved.width * 0.85,
      y: moved.y + moved.height / 2,
    });
    const outside = await onScreen(page, {
      x: sheet.x + sheet.width * 1.4,
      y: sheet.y + sheet.height * 0.2,
    });
    await dragPointer(page, again, outside, 8);
    await expect
      .poll(
        async () => {
          const frame = await stampFrame(page, sheet.id);
          return frame.x + frame.width <= sheet.x + sheet.width + 0.01 && frame.x > moved.x;
        },
        { message: "the stamp is back on its sheet, at its right edge" },
      )
      .toBe(true);

    // Its text is put back when edited.
    await page.evaluate((sheetId) => {
      const canvas = window.__triyaCanvas;
      if (!canvas) throw new Error("The canvas test hook is missing");
      const edited = canvas
        .getElements()
        .map((element) =>
          element.id === `${sheetId}:stamp:mark`
            ? { ...element, text: "APPROVED", originalText: "APPROVED" }
            : element,
        );
      canvas.applyElements(edited, { undoable: true });
    }, sheet.id);
    await expect.poll(() => stampTexts(page, sheet.id)).toMatchObject({ mark: "MARKED-UP" });
  });

  test("inserting the same page twice stores one picture (IN-5)", async ({ page }) => {
    await openEditor(page);
    const pdf = samplePdf([PAGE.A4]);
    await insertFromPdf(page, pdf, { pageCount: 1, pages: [1], mode: "reference" });
    await expect.poll(() => storedBlobCount(page)).toBe(1);
    await andWaitForSave(page, () =>
      insertFromPdf(page, pdf, { pageCount: 1, pages: [1], mode: "background" }),
    );
    const images = await imagesOnCanvas(page);
    expect(images).toHaveLength(2);
    expect(images[1]?.fileId).toBe(images[0]?.fileId);
    expect(await storedBlobCount(page)).toBe(1);
  });
});
