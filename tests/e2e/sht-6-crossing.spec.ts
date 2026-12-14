import type { Page } from "@playwright/test";
import { drawShape, openEditor, openMainMenu, selectTool } from "./canvas.ts";
import { expect, press, test } from "./fixtures.ts";
import type { SheetOnCanvas } from "./sheets.ts";
import {
  clickInDrawing,
  dragInDrawing,
  onScreen,
  openSheetList,
  overlayAlphaAt,
  placeSheet,
  sheetInView,
  sheetRow,
  sheetsOnCanvas,
  undo,
  viewAtRest,
} from "./sheets.ts";

interface Box {
  readonly id: string;
  readonly frameId: string | null;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Everything on the canvas that is not a sheet or part of its title strip, in drawing order. */
async function shapes(page: Page): Promise<Box[]> {
  return page.evaluate(() =>
    (window.__triyaCanvas?.getElements() ?? [])
      .filter((element) => element.type !== "frame")
      .filter((element) => element.customData?.triya?.kind !== "titleStrip")
      .map((element) => ({
        id: element.id,
        frameId: element.frameId,
        x: element.x,
        y: element.y,
        width: element.width,
        height: element.height,
      })),
  );
}

const overlay = (page: Page) => page.getByTestId("sheet-overlay");

/** The wash is the canvas colour at 65 %: about 166 of 255. */
const DIMMED = { min: 150, max: 180 };

/** Zooms out one step with the canvas's own button. */
async function zoomOutOnce(page: Page): Promise<void> {
  const zoom = () => page.evaluate(() => window.__triyaCanvas?.getAppState().zoom.value ?? 0);
  const before = await zoom();
  await press(page, page.getByLabel("Zoom out", { exact: true }));
  await expect.poll(zoom).toBeLessThan(before);
  await viewAtRest(page);
}

/**
 * A sheet with a rectangle on it, and the rectangle then dragged so that it sits half over the
 * sheet's right edge. Returns the sheet and the rectangle where it ended up.
 */
async function rectangleAcrossTheEdge(page: Page): Promise<{ sheet: SheetOnCanvas; shape: Box }> {
  // The sheet is placed around the middle of the view, where this rectangle is.
  await drawShape(page, "rectangle", { x: 0.5, y: 0.45 }, { x: 0.6, y: 0.55 });
  const sheet = await placeSheet(page);
  const [drawn] = await shapes(page);
  if (!drawn) throw new Error("The rectangle was not drawn");
  expect(drawn.frameId).toBe(sheet.id);
  await expect(overlay(page)).toHaveAttribute("data-dimmed", "0");

  // The rectangle is still selected from being drawn, and a selected shape is resized by its
  // edges. Select nothing first, with a click on a bare part of the sheet.
  await clickInDrawing(page, { x: sheet.x + sheet.width * 0.75, y: sheet.y + sheet.height * 0.2 });
  await expect
    .poll(() => page.evaluate(() => window.__triyaCanvas?.getSelectedElementIds()))
    .toEqual([]);

  // Take it by its left edge and pull it right, until its middle is about on the sheet's edge.
  const hold = { x: drawn.x, y: drawn.y + drawn.height / 2 };
  const by = sheet.x + sheet.width - (drawn.x + drawn.width / 2);
  await dragInDrawing(page, hold, { x: hold.x + by, y: hold.y });
  await expect
    .poll(async () => Math.abs(((await shapes(page))[0]?.x ?? 0) - (drawn.x + by)))
    .toBeLessThan(drawn.width / 4);
  const [shape] = await shapes(page);
  if (!shape) throw new Error("The rectangle is gone");
  return { sheet, shape };
}

/** Points on the rectangle's outline: one on the part off the sheet, one on the part on it. */
function partsOf(sheet: SheetOnCanvas, shape: Box) {
  const edge = sheet.x + sheet.width;
  const y = shape.y + shape.height / 2;
  return {
    outside: { x: (edge + shape.x + shape.width) / 2, y },
    inside: { x: (shape.x + edge) / 2, y },
    // Off the sheet as well, but nowhere near the rectangle.
    elsewhere: { x: (edge + shape.x + shape.width) / 2, y: shape.y - shape.height },
  };
}

test.describe("SHT-6: what crosses a sheet's edge", () => {
  test("a shape dragged across the edge is reported in the list and dimmed outside the sheet", async ({
    page,
  }) => {
    await openEditor(page);
    const { sheet, shape } = await rectangleAcrossTheEdge(page);

    // The overlay dims it, and only the part that is off the sheet.
    await expect(overlay(page)).toHaveAttribute("data-dimmed", "1");
    const parts = partsOf(sheet, shape);
    const outside = await overlayAlphaAt(page, parts.outside);
    expect(outside).toBeGreaterThan(DIMMED.min);
    expect(outside).toBeLessThan(DIMMED.max);
    expect(await overlayAlphaAt(page, parts.inside)).toBe(0);
    expect(await overlayAlphaAt(page, parts.elsewhere)).toBe(0);

    // The list says so.
    await openSheetList(page);
    await expect(sheetRow(page, 1)).toHaveAttribute("data-crossing", "1");
    await expect(sheetRow(page, 1).getByTestId("sheet-crossing")).toHaveText(
      "1 shape crosses the edge and will be cut off there",
    );

    // Nothing is cut off on the canvas: all of the shape stays in view while sketching.
    const clip = await page.evaluate(() => window.__triyaCanvas?.getAppState().frameRendering.clip);
    expect(clip).toBe(false);

    // Back on the sheet, it is neither reported nor dimmed.
    await undo(page);
    await expect(overlay(page)).toHaveAttribute("data-dimmed", "0");
    // The canvas's Undo is outside the dock, which closes over the canvas on a tap outside it.
    await openSheetList(page);
    await expect(sheetRow(page, 1)).toHaveAttribute("data-crossing", "0");
    await expect(sheetRow(page, 1).getByTestId("sheet-crossing")).toHaveCount(0);
    expect(await overlayAlphaAt(page, parts.outside)).toBe(0);
  });

  test("the dimming stays on the shape when the view is zoomed and moved", async ({ page }) => {
    await openEditor(page);
    const { sheet, shape } = await rectangleAcrossTheEdge(page);
    await expect(overlay(page)).toHaveAttribute("data-dimmed", "1");
    const parts = partsOf(sheet, shape);
    const before = await onScreen(page, parts.outside);

    // Zooming out moves everything towards the middle of the view.
    await zoomOutOnce(page);
    await zoomOutOnce(page);
    const after = await onScreen(page, parts.outside);
    expect(Math.abs(after.x - before.x)).toBeGreaterThan(20);
    await expect.poll(() => overlayAlphaAt(page, parts.outside)).toBeGreaterThan(DIMMED.min);
    expect(await overlayAlphaAt(page, parts.inside)).toBe(0);
    expect(await overlayAlphaAt(page, parts.elsewhere)).toBe(0);
    // Where it was dimmed on the screen before, it no longer is.
    const stale = await overlay(page).evaluate((element, at) => {
      const canvas = element as HTMLCanvasElement;
      const box = canvas.getBoundingClientRect();
      const ratio = canvas.width / box.width;
      const pixel = canvas
        .getContext("2d")
        ?.getImageData(
          Math.round((at.x - box.left) * ratio),
          Math.round((at.y - box.top) * ratio),
          1,
          1,
        ).data;
      return pixel?.[3] ?? 0;
    }, before);
    expect(stale).toBe(0);

    // Bringing the sheet back into view from the list moves and zooms the view again.
    await openSheetList(page);
    await press(page, sheetRow(page, 1).getByTestId("sheet-jump"));
    await expect
      .poll(async () => Math.round((await onScreen(page, parts.outside)).x))
      .toBe(Math.round(before.x));
    await sheetInView(page, sheet);
    await expect.poll(() => overlayAlphaAt(page, parts.outside)).toBeGreaterThan(DIMMED.min);
    expect(await overlayAlphaAt(page, parts.inside)).toBe(0);
  });

  test("the dimming is taken away while the shape is dragged, and comes back where it lands", async ({
    page,
  }) => {
    await openEditor(page);
    const { sheet, shape } = await rectangleAcrossTheEdge(page);
    await expect(overlay(page)).toHaveAttribute("data-dimmed", "1");

    const hold = await onScreen(page, { x: shape.x, y: shape.y + shape.height / 2 });
    await page.mouse.move(hold.x, hold.y);
    await page.mouse.down();
    await page.mouse.move(hold.x, hold.y - 20, { steps: 4 });
    await page.mouse.move(hold.x, hold.y - 40, { steps: 4 });
    await expect(overlay(page)).toHaveAttribute("data-dimmed", "0");
    await page.mouse.up();

    await expect(overlay(page)).toHaveAttribute("data-dimmed", "1");
    const [moved] = await shapes(page);
    if (!moved) throw new Error("The rectangle is gone");
    expect(moved.y).toBeLessThan(shape.y);
    const parts = partsOf(sheet, moved);
    await expect.poll(() => overlayAlphaAt(page, parts.outside)).toBeGreaterThan(DIMMED.min);
    expect(await overlayAlphaAt(page, parts.inside)).toBe(0);
  });

  test("a shape that reaches onto a sheet from outside is reported, without being on the sheet", async ({
    page,
  }) => {
    await openEditor(page);
    const sheet = await placeSheet(page);
    // Make room around the sheet to draw in.
    await zoomOutOnce(page);
    await zoomOutOnce(page);
    const edge = sheet.x + sheet.width;
    const middle = sheet.y + sheet.height / 2;

    // Drawn from off the sheet onto it.
    await selectTool(page, "rectangle");
    await dragInDrawing(page, { x: edge + 150, y: middle - 80 }, { x: edge - 250, y: middle + 80 });
    await expect.poll(async () => (await shapes(page)).length).toBe(1);
    const [across] = await shapes(page);
    if (!across) throw new Error("The rectangle was not drawn");
    await expect(overlay(page)).toHaveAttribute("data-dimmed", "1");
    await expect
      .poll(() => overlayAlphaAt(page, { x: edge + 75, y: middle }))
      .toBeGreaterThan(DIMMED.min);
    expect(await overlayAlphaAt(page, { x: edge - 125, y: middle })).toBe(0);

    // A second shape, wholly off the sheet, is scratch: not reported, not dimmed.
    await selectTool(page, "ellipse");
    await dragInDrawing(
      page,
      { x: edge + 60, y: sheet.y + 40 },
      { x: edge + 200, y: sheet.y + 140 },
    );
    await expect.poll(async () => (await shapes(page)).length).toBe(2);
    await expect(overlay(page)).toHaveAttribute("data-dimmed", "1");
    expect(await overlayAlphaAt(page, { x: edge + 130, y: sheet.y + 90 })).toBe(0);

    await openSheetList(page);
    await expect(sheetRow(page, 1)).toHaveAttribute("data-crossing", "1");
    // What prints is a matter of where a shape lies, not of which frame it belongs to.
    const frameIds = (await shapes(page)).map((shape) => shape.frameId);
    expect(frameIds[1]).toBeNull();
    expect((await sheetsOnCanvas(page))[0]?.id).toBe(sheet.id);
  });

  test("the overlay never takes the pointer, and follows the canvas into dark mode", async ({
    page,
  }) => {
    await openEditor(page);
    await rectangleAcrossTheEdge(page);
    await expect(overlay(page)).toHaveAttribute("data-dimmed", "1");

    const styles = () =>
      page.evaluate(() => {
        const layer = document.querySelector<HTMLElement>('[data-testid="sheet-overlay"]');
        const drawing = document.querySelector<HTMLElement>("canvas.excalidraw__canvas.static");
        if (!layer || !drawing) throw new Error("The canvases are missing");
        return {
          pointerEvents: getComputedStyle(layer).pointerEvents,
          filter: getComputedStyle(layer).filter,
          drawingFilter: getComputedStyle(drawing).filter,
          insideExcalidraw: layer.closest(".excalidraw") !== null,
        };
      });
    const light = await styles();
    expect(light.pointerEvents).toBe("none");
    expect(light.insideExcalidraw).toBe(true);
    expect(light.filter).toBe(light.drawingFilter);

    await openMainMenu(page);
    await press(page, page.getByTestId("menu-toggle-theme"));
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    const dark = await styles();
    // The drawing is shown through a colour filter in dark mode; the wash goes through the same.
    expect(dark.drawingFilter).not.toBe("none");
    expect(dark.filter).toBe(dark.drawingFilter);
    expect(dark.pointerEvents).toBe("none");
  });
});
