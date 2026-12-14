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
import { minTarget } from "./touchAudit.ts";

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

  test("the preview goes from page to page and enlarges the page being looked at", async ({
    page,
  }) => {
    // 44 px by touch, 36 px with a mouse (UI-3, DECISIONS D-050).
    const target = await minTarget(page);
    await openEditor(page);
    await drawShape(page, "rectangle", { x: 0.5, y: 0.45 }, { x: 0.6, y: 0.55 });
    await placeSheet(page, { size: "A4", orientation: "landscape" });
    await placeSheet(page, { size: "A3", orientation: "portrait" });
    await placeSheet(page, { size: "A4", orientation: "portrait" });
    await waitForRevisions(page);
    await startIssue(page);
    await fillIssueDetails(page);
    expect(await previewShown(page)).toBe(3);

    const preview = page.getByTestId("pdf-preview");
    const indicator = page.getByTestId("preview-page-indicator");
    const previous = page.getByTestId("preview-prev-page");
    const next = page.getByTestId("preview-next-page");
    const zoomIn = page.getByTestId("preview-zoom-in");
    const zoomOut = page.getByTestId("preview-zoom-out");
    const zoomReset = page.getByTestId("preview-zoom-reset");
    const canvas = (number: number) => page.getByTestId("preview-canvas").nth(number - 1);
    const pixelWidth = (number: number) =>
      canvas(number).evaluate((element) => (element as HTMLCanvasElement).width);
    const pixels = (number: number) =>
      canvas(number).evaluate((element) => {
        const { width, height } = element as HTMLCanvasElement;
        return width * height;
      });
    /** How far the page's own window is scrolled, and how far it can be. */
    const view = (number: number) =>
      page
        .getByTestId("preview-view")
        .nth(number - 1)
        .evaluate((element) => ({
          left: element.scrollLeft,
          top: element.scrollTop,
          width: element.clientWidth,
          height: element.clientHeight,
          fullWidth: element.scrollWidth,
          fullHeight: element.scrollHeight,
          touch: getComputedStyle(element).touchAction,
        }));

    // The row with "Issue" is at the bottom of the dialog, whatever the length of the document.
    const dialogBox = await previewDialog(page).boundingBox();
    const confirmBox = await page.getByTestId("preview-confirm").boundingBox();
    if (!dialogBox || !confirmBox) throw new Error("The preview is not on the screen");
    const dialogBottom = dialogBox.y + dialogBox.height;
    expect(confirmBox.y + confirmBox.height).toBeLessThanOrEqual(dialogBottom);
    expect(confirmBox.y).toBeGreaterThan(dialogBottom - 80);

    // The bar: where one is, and controls a finger can hit.
    await expect(indicator).toHaveText("Page 1 of 3");
    await expect(previous).toBeDisabled();
    await expect(zoomOut).toBeDisabled();
    await expect(zoomReset).toBeDisabled();
    await expect(zoomReset).toHaveText("100 %");
    for (const control of [previous, next, zoomIn, zoomOut, zoomReset]) {
      const box = await control.boundingBox();
      expect(box?.height).toBeGreaterThanOrEqual(target);
      expect(box?.width).toBeGreaterThanOrEqual(target);
    }

    // To the next page: it comes into view under the bar, and the bar says so.
    await press(page, next);
    await expect(indicator).toHaveText("Page 2 of 3");
    await expect(preview).toHaveAttribute("data-current-page", "2");
    const bar = await page.getByRole("toolbar", { name: "The preview" }).boundingBox();
    const second = await page.getByTestId("preview-page").nth(1).boundingBox();
    const frame = await previewDialog(page).boundingBox();
    if (!bar || !second || !frame) throw new Error("The preview is not on the screen");
    expect(second.y).toBeGreaterThanOrEqual(bar.y + bar.height - 2);
    expect(second.y).toBeLessThan(frame.y + frame.height / 2);
    await press(page, next);
    await expect(indicator).toHaveText("Page 3 of 3");
    await expect(next).toBeDisabled();
    await press(page, previous);
    await press(page, previous);
    await expect(indicator).toHaveText("Page 1 of 3");
    await expect(previous).toBeDisabled();

    // Zoom in on page 1: it is drawn again with more pixels, in a window of its own that
    // scrolls both ways. The other pages stay as they were.
    const fitted = { first: await pixelWidth(1), second: await pixelWidth(2) };
    expect((await view(1)).fullWidth).toBe((await view(1)).width);
    await press(page, zoomIn);
    await expect(preview).toHaveAttribute("data-zoom", "1.5");
    await expect(zoomReset).toHaveText("150 %");
    await expect(canvas(1)).toHaveAttribute("data-drawn-zoom", "1.5");
    expect(Math.abs((await pixelWidth(1)) - fitted.first * 1.5)).toBeLessThanOrEqual(2);
    expect(await pixelWidth(2)).toBe(fitted.second);
    await expect(canvas(2)).toHaveAttribute("data-drawn-zoom", "1");
    const zoomed = await view(1);
    expect(Math.abs(zoomed.fullWidth - zoomed.width * 1.5)).toBeLessThanOrEqual(2);
    expect(zoomed.fullHeight).toBeGreaterThanOrEqual(zoomed.height);
    // What was in the middle is still in the middle.
    expect(Math.abs(zoomed.left - (zoomed.fullWidth - zoomed.width) / 2)).toBeLessThanOrEqual(2);
    // The window is moved by the browser's own scrolling, which a finger does on a tablet.
    expect(zoomed.touch).toBe("auto");
    await page
      .getByTestId("preview-view")
      .first()
      .evaluate((element) => element.scrollTo(element.scrollWidth, 0));
    expect((await view(1)).left).toBeGreaterThan(zoomed.left);
    // The page being looked at is still page 1.
    await expect(indicator).toHaveText("Page 1 of 3");

    // All the way in: the picture stays within what a tablet's canvas can be.
    await press(page, zoomIn);
    await press(page, zoomIn);
    await press(page, zoomIn);
    await expect(preview).toHaveAttribute("data-zoom", "4");
    await expect(zoomIn).toBeDisabled();
    await expect(canvas(1)).toHaveAttribute("data-drawn-zoom", "4");
    expect(await pixelWidth(1)).toBeGreaterThan(fitted.first * 2);
    expect(await pixels(1)).toBeLessThanOrEqual(4096 * 4096);

    // On to page 2: now that one is the sharp one, and page 1 gives its pixels back.
    await press(page, next);
    await expect(indicator).toHaveText("Page 2 of 3");
    await expect(canvas(2)).toHaveAttribute("data-drawn-zoom", "4");
    await expect(canvas(1)).toHaveAttribute("data-drawn-zoom", "1");
    expect(await pixelWidth(1)).toBe(fitted.first);
    expect(await pixels(2)).toBeLessThanOrEqual(4096 * 4096);

    // Back to the whole page.
    await press(page, zoomReset);
    await expect(preview).toHaveAttribute("data-zoom", "1");
    await expect(canvas(2)).toHaveAttribute("data-drawn-zoom", "1");
    expect(await pixelWidth(2)).toBe(fitted.second);
    expect((await view(2)).fullWidth).toBe((await view(2)).width);
    await expect(indicator).toHaveText("Page 2 of 3");

    // Looking closely changed nothing about what is issued.
    await press(page, page.getByTestId("preview-confirm"));
    await expect(previewDialog(page)).toHaveCount(0, { timeout: 30_000 });
    await expect.poll(async () => (await storedRevisions(page)).length).toBe(1);
    const [issued] = await storedRevisions(page);
    expect((await readPdf(await storedBlob(page, issued?.pdfBlob ?? ""))).pageCount).toBe(3);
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
