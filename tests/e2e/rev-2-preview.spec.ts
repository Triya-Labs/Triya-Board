import type { Page } from "@playwright/test";
import { drawShape, openEditor } from "./canvas.ts";
import { expect, press, test } from "./fixtures.ts";
import {
  fillIssueDetails,
  issueDialog,
  previewDialog,
  previewPagePixels,
  previewShown,
  readPdf,
  startIssue,
  storedBlob,
  storedRevisions,
  waitForRevisions,
} from "./revisions.ts";
import type { SheetOnCanvas } from "./sheets.ts";
import { clickInDrawing, dragInDrawing, placeSheet } from "./sheets.ts";

interface Box {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** The rectangles on the canvas that a person drew. */
async function rectangles(page: Page): Promise<Box[]> {
  return page.evaluate(() =>
    (window.__triyaCanvas?.getElements() ?? [])
      .filter((element) => element.type === "rectangle")
      .filter((element) => element.customData?.triya?.kind !== "titleStrip")
      .map(({ id, x, y, width, height }) => ({ id, x, y, width, height })),
  );
}

/**
 * A sheet with a rectangle on it, and the rectangle then dragged so that it sits about half
 * over the sheet's right edge.
 */
async function rectangleAcrossTheEdge(page: Page): Promise<{ sheet: SheetOnCanvas; shape: Box }> {
  await drawShape(page, "rectangle", { x: 0.5, y: 0.45 }, { x: 0.6, y: 0.55 });
  const sheet = await placeSheet(page, { size: "A4", orientation: "landscape" });
  const [drawn] = await rectangles(page);
  if (!drawn) throw new Error("The rectangle was not drawn");

  // A shape that was just drawn is selected, and a selected shape is resized by its edges.
  // Select nothing first, with a click on a bare part of the sheet.
  await clickInDrawing(page, { x: sheet.x + sheet.width * 0.75, y: sheet.y + sheet.height * 0.2 });
  await expect
    .poll(() => page.evaluate(() => window.__triyaCanvas?.getSelectedElementIds()))
    .toEqual([]);

  const hold = { x: drawn.x, y: drawn.y + drawn.height / 2 };
  const by = sheet.x + sheet.width - (drawn.x + drawn.width / 2);
  await dragInDrawing(page, hold, { x: hold.x + by, y: hold.y });
  await expect
    .poll(async () => Math.abs(((await rectangles(page))[0]?.x ?? 0) - (drawn.x + by)))
    .toBeLessThan(drawn.width / 4);
  const [shape] = await rectangles(page);
  if (!shape) throw new Error("The rectangle is gone");
  return { sheet, shape };
}

test.describe("REV-2, SHT-6: the preview of the PDF that is about to be issued", () => {
  test("an element that crosses the sheet's edge is listed, outlined, and cut off on the page", async ({
    page,
  }) => {
    await openEditor(page);
    const { sheet, shape } = await rectangleAcrossTheEdge(page);
    await waitForRevisions(page);

    await startIssue(page);
    await fillIssueDetails(page);
    expect(await previewShown(page)).toBe(1);

    // The preview says what is cut off, on the page it is on.
    await expect(page.getByTestId("preview-crossing-note")).toContainText(
      "1 shape crosses the edge of its sheet and is cut off there.",
    );
    const items = page.getByTestId("crossing-item");
    await expect(items).toHaveCount(1);
    await expect(items.first()).toContainText("A rectangle crosses the edge of this sheet");
    await expect(page.getByTestId("crossing-flag")).toHaveCount(1);

    // On the page of the PDF the rectangle runs up to the paper's edge and ends there: its top
    // and bottom lines reach the last pixels of the page, and its right side is not on it.
    const top = (shape.y - sheet.y) / sheet.height;
    const bottom = (shape.y + shape.height - sheet.y) / sheet.height;
    const left = (shape.x - sheet.x) / sheet.width;
    const slack = 0.012;
    const pixels = await previewPagePixels(
      page,
      1,
      [],
      [
        // The left side of the rectangle, well inside the page.
        { x0: left - slack, x1: left + slack, y0: top + 0.02, y1: bottom - 0.02 },
        // The top and the bottom line, in the last hundredth of the page's width.
        { x0: 0.99, x1: 1, y0: top - slack, y1: top + slack },
        { x0: 0.99, x1: 1, y0: bottom - slack, y1: bottom + slack },
        // Between them, at the page's edge, there is no line: the right side was cut away.
        { x0: 0.97, x1: 1, y0: top + 0.03, y1: bottom - 0.03 },
      ],
    );
    expect(pixels.inkIn).toEqual([true, true, true, false]);

    // The page is the sheet's paper and nothing more.
    await press(page, page.getByTestId("preview-confirm"));
    await expect(previewDialog(page)).toHaveCount(0, { timeout: 30_000 });
    await expect.poll(async () => (await storedRevisions(page)).length).toBe(1);
    const [issued] = await storedRevisions(page);
    const pdf = await readPdf(await storedBlob(page, issued?.pdfBlob ?? ""));
    expect(pdf.pageCount).toBe(1);
    expect(pdf.pageSizes[0]?.width).toBeCloseTo(841.89, 1);
    expect(pdf.pageSizes[0]?.height).toBeCloseTo(595.28, 1);
  });

  test('"Show on canvas" leaves the preview with nothing stored and selects the element', async ({
    page,
  }) => {
    await openEditor(page);
    const { shape } = await rectangleAcrossTheEdge(page);
    await waitForRevisions(page);

    await startIssue(page);
    await fillIssueDetails(page);
    await previewShown(page);
    await press(page, page.getByTestId("crossing-show"));

    await expect(previewDialog(page)).toHaveCount(0);
    await expect(issueDialog(page)).toHaveCount(0);
    await expect
      .poll(() => page.evaluate(() => window.__triyaCanvas?.getSelectedElementIds()))
      .toEqual([shape.id]);
    expect(await storedRevisions(page)).toEqual([]);
  });

  test("a board with nothing across an edge has nothing flagged", async ({ page }) => {
    await openEditor(page);
    await drawShape(page, "rectangle", { x: 0.5, y: 0.45 }, { x: 0.6, y: 0.55 });
    await placeSheet(page, { size: "A4", orientation: "landscape" });
    await waitForRevisions(page);
    await startIssue(page);
    await fillIssueDetails(page);
    await previewShown(page);
    await expect(page.getByTestId("preview-crossing-note")).toHaveCount(0);
    await expect(page.getByTestId("crossing-item")).toHaveCount(0);
    await expect(page.getByTestId("crossing-flag")).toHaveCount(0);
  });
});
