import type { Page } from "@playwright/test";
import { drawShape, elementTypes, interactiveCanvas, openEditor, typeText } from "./canvas.ts";
import { closeDock, openDockTab } from "./dock.ts";
import { expect, press, test } from "./fixtures.ts";
import type { SheetOnCanvas } from "./sheets.ts";
import {
  fitToDrawing,
  openSheetList,
  sheetInView,
  sheetRow,
  sheetsOnCanvas,
  undo,
  zoomOutTo,
} from "./sheets.ts";
import { skipAuthorPrompt } from "./strip.ts";

const mm = (value: number) => (value * 96) / 25.4;
const A4 = { short: mm(210), long: mm(297) };
const A2 = { short: mm(420), long: mm(594) };
/** The clear band a fitted sheet keeps around its content, on paper. */
const MARGIN = mm(10);
/**
 * What a fitted sheet keeps free along its bottom edge for the title strip (TTL-1), on paper:
 * the strip's 5 mm from the edge, the strip's own 15 mm, and 3 mm between it and the content.
 */
const STRIP_ROOM = mm(5 + 15 + 3);

interface Shape {
  readonly id: string;
  readonly type: string;
  readonly frameId: string | null;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly fontSize?: number;
}

/** Everything on the canvas that is not a sheet or part of a sheet's title strip. */
async function shapes(page: Page): Promise<Shape[]> {
  return page.evaluate(() => {
    const canvas = window.__triyaCanvas;
    if (!canvas) throw new Error("The canvas test hook is missing");
    return canvas
      .getElements()
      .filter((element) => element.type !== "frame")
      .filter((element) => element.customData?.triya?.kind !== "titleStrip")
      .map((element) => ({
        id: element.id,
        type: element.type,
        frameId: element.frameId,
        x: element.x,
        y: element.y,
        width: element.width,
        height: element.height,
        fontSize: (element as { fontSize?: number }).fontSize,
      }));
  });
}

/** Runs "Fit to drawing" from the dock's Sheets tab. */
const fitFromMenu = fitToDrawing;

/**
 * Takes the selection away, so that a fit looks at the whole canvas: a click on a bare place,
 * low in the right half of the view, where these tests draw nothing.
 */
async function selectNothing(page: Page): Promise<void> {
  const box = await interactiveCanvas(page).boundingBox();
  if (!box) throw new Error("The canvas is not visible");
  await page.mouse.click(box.x + box.width * 0.52, box.y + box.height * 0.88);
  await expect
    .poll(() => page.evaluate(() => window.__triyaCanvas?.getSelectedElementIds()))
    .toEqual([]);
}

async function waitForSheets(page: Page, count: number): Promise<SheetOnCanvas[]> {
  // The first sheet on a device asks for the author's name (TTL-3); not what this is about.
  await skipAuthorPrompt(page);
  await expect.poll(async () => (await sheetsOnCanvas(page)).length).toBe(count);
  // Fit to drawing is in the dock, which lies over the canvas: out of the way of the checks.
  await closeDock(page);
  const sheets = await sheetsOnCanvas(page);
  // The newest sheet is the last one drawn, and it is brought into view.
  const newest = sheets.at(-1);
  if (newest) await sheetInView(page, newest);
  return sheets;
}

/** How far inside a sheet a shape lies, at its nearest edge. Negative when it sticks out. */
function clearance(sheet: SheetOnCanvas, shape: Shape): number {
  return Math.min(
    shape.x - sheet.x,
    shape.y - sheet.y,
    sheet.x + sheet.width - (shape.x + shape.width),
    sheet.y + sheet.height - (shape.y + shape.height),
  );
}

/**
 * The height at which a sheet's content is centred: the middle of the paper between the margin
 * at the top and the title strip's room at the bottom. `scale` is the sheet scale.
 */
function roomMiddle(sheet: SheetOnCanvas, scale = 1): number {
  return sheet.y + (MARGIN * scale + sheet.height - STRIP_ROOM * scale) / 2;
}

/** How far a shape's lower edge is from its sheet's. */
const roomBelow = (sheet: SheetOnCanvas, shape: Shape) =>
  sheet.y + sheet.height - (shape.y + shape.height);

const notices = (page: Page) => page.getByTestId("notice");

test.describe("SHT-5: fit a sheet around my content", () => {
  test("a small drawing gets an A4 sheet at full size, turned the way the drawing lies", async ({
    page,
  }) => {
    await openEditor(page);
    // Wider than tall.
    await drawShape(page, "rectangle", { x: 0.5, y: 0.4 }, { x: 0.8, y: 0.5 });
    await selectNothing(page);
    await fitFromMenu(page);

    const [sheet] = await waitForSheets(page, 1);
    const [shape] = await shapes(page);
    if (!sheet || !shape) throw new Error("Nothing was fitted");
    expect(sheet.name).toBe("Sheet 1 — A4 landscape");
    expect(sheet.width).toBeCloseTo(A4.long, 3);
    expect(sheet.height).toBeCloseTo(A4.short, 3);
    // The drawing is in the middle of the sheet's width and of the room above the title
    // strip, clear of the edges and of the strip, and on the sheet.
    expect(sheet.x + sheet.width / 2).toBeCloseTo(shape.x + shape.width / 2, 3);
    expect(roomMiddle(sheet)).toBeCloseTo(shape.y + shape.height / 2, 3);
    expect(clearance(sheet, shape)).toBeGreaterThanOrEqual(MARGIN);
    expect(roomBelow(sheet, shape)).toBeGreaterThanOrEqual(STRIP_ROOM);
    expect(shape.frameId).toBe(sheet.id);
    // Full size: the list says nothing about printing smaller.
    await openSheetList(page);
    await expect(sheetRow(page, 1).getByTestId("sheet-label")).toHaveText("A4 landscape");
    await expect(sheetRow(page, 1).getByTestId("sheet-scale")).toHaveCount(0);
    await expect(notices(page)).toHaveCount(0);

    // One undo takes the sheet away again.
    await undo(page);
    await expect.poll(() => elementTypes(page)).toEqual(["rectangle"]);
  });

  test("a tall drawing gets a portrait sheet", async ({ page }) => {
    await openEditor(page);
    await drawShape(page, "ellipse", { x: 0.55, y: 0.3 }, { x: 0.65, y: 0.7 });
    await selectNothing(page);
    await fitFromMenu(page);

    const [sheet] = await waitForSheets(page, 1);
    expect(sheet?.name).toBe("Sheet 1 — A4 portrait");
    expect(sheet?.width).toBeCloseTo(A4.short, 3);
  });

  test("with a selection, the sheet goes around the selection only", async ({ page }) => {
    await openEditor(page);
    await drawShape(page, "rectangle", { x: 0.5, y: 0.2 }, { x: 0.6, y: 0.3 });
    // The shape drawn last is the selection.
    await drawShape(page, "ellipse", { x: 0.75, y: 0.6 }, { x: 0.9, y: 0.7 });
    await openSheetList(page);
    await press(page, page.getByTestId("sheet-fit"));

    const [sheet] = await waitForSheets(page, 1);
    const [rectangle, ellipse] = await shapes(page);
    if (!sheet || !rectangle || !ellipse) throw new Error("Nothing was fitted");
    expect(sheet.x + sheet.width / 2).toBeCloseTo(ellipse.x + ellipse.width / 2, 3);
    expect(roomMiddle(sheet)).toBeCloseTo(ellipse.y + ellipse.height / 2, 3);
    expect(ellipse.frameId).toBe(sheet.id);
  });

  test("without a selection, the sheet goes around what is on no sheet yet", async ({ page }) => {
    await openEditor(page);
    // Zoomed out, so that the two shapes are further apart than a sheet is large.
    await zoomOutTo(page, 0.3);
    await drawShape(page, "rectangle", { x: 0.5, y: 0.15 }, { x: 0.55, y: 0.2 });
    // The ellipse, drawn last, is the selection: the first sheet goes around it.
    await drawShape(page, "ellipse", { x: 0.8, y: 0.7 }, { x: 0.9, y: 0.8 });
    await fitFromMenu(page);
    const [first] = await waitForSheets(page, 1);
    if (!first) throw new Error("The first sheet was not fitted");
    expect((await shapes(page)).map((shape) => shape.frameId)).toEqual([null, first.id]);

    // With nothing selected, the next one goes around the rectangle, which is on no sheet.
    await selectNothing(page);
    await fitFromMenu(page);
    const sheets = await waitForSheets(page, 2);
    const second = sheets.find((sheet) => sheet.id !== first.id);
    const [rectangle, ellipse] = await shapes(page);
    if (!second || !rectangle || !ellipse) throw new Error("The second sheet was not fitted");
    expect(second.name).toMatch(/^Sheet 2 — A4 /);
    expect(second.x + second.width / 2).toBeCloseTo(rectangle.x + rectangle.width / 2, 3);
    expect(roomMiddle(second)).toBeCloseTo(rectangle.y + rectangle.height / 2, 3);
    expect(rectangle.frameId).toBe(second.id);
    expect(ellipse.frameId).toBe(first.id);
  });

  test("with nothing to fit around, the app says so and places nothing", async ({ page }) => {
    await openEditor(page);
    // On a blank board "Fit to drawing" cannot be pressed, and says why (UI-12).
    await openDockTab(page, "sheets");
    await expect(page.getByTestId("sheet-fit")).toBeDisabled();
    await expect(page.getByTestId("sheet-fit-reason")).toHaveText(
      "Draw something first: Fit to drawing puts a sheet around it.",
    );
    expect(await elementTypes(page)).toEqual([]);
    await closeDock(page);

    // Once everything is on a sheet, there is nothing left over either.
    await drawShape(page, "rectangle", { x: 0.5, y: 0.4 }, { x: 0.6, y: 0.5 });
    await selectNothing(page);
    await fitFromMenu(page);
    await waitForSheets(page, 1);
    await fitFromMenu(page);
    await expect(notices(page)).toContainText("Everything on the canvas is on a sheet already");
    expect(await sheetsOnCanvas(page)).toHaveLength(1);
  });

  test("a large drawing gets a sheet that prints it smaller, and text under 7 pt is warned about", async ({
    page,
  }) => {
    await openEditor(page);
    await typeText(page, "Bracket, 4 off", { x: 0.6, y: 0.5 });
    // Zoom out as far as it goes, and draw across much of the view: far more than any paper.
    await zoomOutTo(page, 0.1);
    await drawShape(page, "rectangle", { x: 0.5, y: 0.25 }, { x: 0.95, y: 0.75 });
    await selectNothing(page);
    const [text, rectangle] = await shapes(page);
    if (!text?.fontSize || !rectangle) throw new Error("The drawing is not as expected");

    // Nothing is placed yet: the app asks first.
    await fitFromMenu(page);
    const dialog = page.getByTestId("small-text-dialog");
    await expect(dialog).toBeVisible();
    const message = (await page.getByTestId("small-text-message").textContent()) ?? "";
    const told = /would print at ([\d.]+) pt on (A2 (?:landscape|portrait))\. Text under 7 pt/.exec(
      message,
    );
    expect(told, message).not.toBeNull();
    const toldPoints = Number(told?.[1]);
    expect(toldPoints).toBeLessThan(7);
    expect(await sheetsOnCanvas(page)).toHaveLength(0);

    // Cancel: still nothing.
    await press(page, page.getByTestId("confirm-cancel"));
    await expect(dialog).toHaveCount(0);
    expect(await sheetsOnCanvas(page)).toHaveLength(0);

    // Ask again and go on.
    await fitFromMenu(page);
    await expect(dialog).toBeVisible();
    await press(page, page.getByTestId("confirm-ok"));
    await expect(dialog).toHaveCount(0);
    const [sheet] = await waitForSheets(page, 1);
    if (!sheet) throw new Error("The sheet was not placed");
    expect(sheet.name).toBe(`Sheet 1 — ${told?.[2]}`);

    // The largest paper, scaled up no further than the drawing needs.
    const paperWidth = sheet.orientation === "landscape" ? A2.long : A2.short;
    const paperHeight = sheet.orientation === "landscape" ? A2.short : A2.long;
    const scale = sheet.width / paperWidth;
    expect(scale).toBeGreaterThan(2);
    expect(sheet.height / paperHeight).toBeCloseTo(scale, 6);
    const tightest = clearance(sheet, {
      ...rectangle,
      // The text may reach further than the rectangle; the fit is around both.
      x: Math.min(rectangle.x, text.x),
      y: Math.min(rectangle.y, text.y),
      width:
        Math.max(rectangle.x + rectangle.width, text.x + text.width) -
        Math.min(rectangle.x, text.x),
      height:
        Math.max(rectangle.y + rectangle.height, text.y + text.height) -
        Math.min(rectangle.y, text.y),
    });
    expect(tightest).toBeCloseTo(MARGIN * scale, 3);
    // And under the drawing there is the room for the title strip, at the sheet's scale.
    const lowest = Math.max(rectangle.y + rectangle.height, text.y + text.height);
    expect(sheet.y + sheet.height - lowest).toBeGreaterThanOrEqual(STRIP_ROOM * scale - 0.001);

    // What the dialog said is what the text prints at: its size in points, over the scale.
    const printed = (text.fontSize * 72) / 96 / scale;
    expect(toldPoints).toBeCloseTo(printed, 1);
    // And the list says how much smaller the sheet prints.
    await openSheetList(page);
    await expect(sheetRow(page, 1).getByTestId("sheet-scale")).toHaveText(
      `Prints at ${Math.round(100 / scale)} % of its size on screen`,
    );
  });
});
