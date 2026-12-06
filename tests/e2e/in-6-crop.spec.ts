import type { Page } from "@playwright/test";
import { dragPointer, openEditor } from "./canvas.ts";
import { expect, press, test } from "./fixtures.ts";
import {
  chooseMode,
  imagesOnCanvas,
  insertDialog,
  openInsertDialog,
  openPdfInDialog,
  PAGE,
  pictureFacts,
  RED_BOX,
  samplePdf,
  stampParts,
} from "./pdfInsert.ts";
import { sheetsOnCanvas } from "./sheets.ts";

/**
 * Draws a region on the large page in the crop view, from one place on the page to another,
 * both in points from its top-left corner. Returns the region in points, as drawn.
 */
async function drawRegion(
  page: Page,
  from: { x: number; y: number },
  to: { x: number; y: number },
): Promise<{ x: number; y: number; width: number; height: number }> {
  const surface = page.getByTestId("insert-crop-surface");
  await expect(page.getByTestId("insert-crop-canvas")).toHaveAttribute("data-drawn", "true");
  const box = await surface.boundingBox();
  if (!box) throw new Error("The page is not on screen");
  const widthPt = Number(await surface.getAttribute("data-page-width-pt"));
  const heightPt = Number(await surface.getAttribute("data-page-height-pt"));
  const toScreen = (point: { x: number; y: number }) => ({
    x: box.x + (point.x / widthPt) * box.width,
    y: box.y + (point.y / heightPt) * box.height,
  });
  await dragPointer(page, toScreen(from), toScreen(to), 6);
  await expect(page.getByTestId("insert-region")).toBeVisible();
  return { x: from.x, y: from.y, width: to.x - from.x, height: to.y - from.y };
}

test.describe("IN-6: inserting a region of a page", () => {
  test("only the region goes in, at no less than 290 DPI of the source page", async ({ page }) => {
    await openEditor(page);
    await openInsertDialog(page);
    await openPdfInDialog(page, samplePdf([PAGE.A4, PAGE.A4]), 2);
    await press(page, page.getByTestId("insert-crop-1"));
    await expect(page.getByTestId("insert-crop-view")).toBeVisible();
    // A region well inside the red box on page 1.
    const region = await drawRegion(
      page,
      { x: RED_BOX.x + 30, y: RED_BOX.y + 30 },
      { x: RED_BOX.x + RED_BOX.width - 30, y: RED_BOX.y + RED_BOX.height - 30 },
    );
    await press(page, page.getByTestId("insert-crop-confirm"));
    await expect(insertDialog(page)).toHaveCount(0, { timeout: 30_000 });

    const images = await imagesOnCanvas(page);
    expect(images).toHaveLength(1);
    const [image] = images;
    if (!image) throw new Error("no image");
    const facts = await pictureFacts(page, image.fileId);
    // Nothing but the red box: the rest of the page is not in the picture.
    expect(facts.red).toBeGreaterThan(0.95);
    expect(facts.white).toBe(0);
    // Sharp for its own area: pixels per inch of the source page.
    expect(facts.width / (region.width / 72)).toBeGreaterThanOrEqual(290);
    expect(facts.height / (region.height / 72)).toBeGreaterThanOrEqual(290);
    // The picture has the region's shape.
    expect(image.width / image.height).toBeCloseTo(region.width / region.height, 1);
  });

  test("a region of a large page is as sharp as a region of a small one, with no warning", async ({
    page,
  }) => {
    await openEditor(page);
    await openInsertDialog(page);
    await openPdfInDialog(page, samplePdf([PAGE.A1]), 1);
    // A whole A1 page warns that small text may be soft (IN-7) …
    await expect(page.getByTestId("insert-soft-warning")).toBeVisible();
    await press(page, page.getByTestId("insert-crop-1"));
    const region = await drawRegion(
      page,
      { x: 40, y: PAGE.A1.height - 120 },
      { x: 640, y: PAGE.A1.height - 20 },
    );
    // … a region of it does not.
    await expect(page.getByTestId("insert-soft-warning")).toHaveCount(0);
    await press(page, page.getByTestId("insert-crop-confirm"));
    await expect(insertDialog(page)).toHaveCount(0, { timeout: 30_000 });
    const [image] = await imagesOnCanvas(page);
    if (!image) throw new Error("no image");
    const facts = await pictureFacts(page, image.fileId);
    expect(facts.width / (region.width / 72)).toBeGreaterThanOrEqual(290);
    await expect(
      page.getByTestId("notice").filter({ hasText: "Inserted 1 page" }),
    ).not.toContainText("soft");
  });

  test("a region can be a sheet background of the region's size", async ({ page }) => {
    await openEditor(page);
    await openInsertDialog(page);
    await openPdfInDialog(page, samplePdf([PAGE.A4]), 1);
    await chooseMode(page, "background");
    await press(page, page.getByTestId("insert-crop-1"));
    const region = await drawRegion(page, { x: 100, y: 100 }, { x: 500, y: 400 });
    await press(page, page.getByTestId("insert-crop-confirm"));
    await expect(insertDialog(page)).toHaveCount(0, { timeout: 30_000 });
    await expect.poll(async () => (await sheetsOnCanvas(page)).length).toBe(1);
    const [sheet] = await sheetsOnCanvas(page);
    // 96 scene units to 72 points; the region was drawn on screen, to a screen pixel or two.
    expect(Math.abs((sheet?.width ?? 0) - (region.width * 96) / 72)).toBeLessThan(8);
    expect(Math.abs((sheet?.height ?? 0) - (region.height * 96) / 72)).toBeLessThan(8);
    await expect.poll(async () => (await stampParts(page)).length).toBeGreaterThan(0);
  });
});
