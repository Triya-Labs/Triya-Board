import type { Page } from "@playwright/test";
import { boardPath, drawShape, elementTypes, openEditor, openMainMenu } from "./canvas.ts";
import { closeDock } from "./dock.ts";
import { expect, press, test } from "./fixtures.ts";
import { storedRows } from "./home.ts";
import type { Orientation, PaperSize } from "./sheets.ts";
import {
  clickInDrawing,
  dragInDrawing,
  drawnTypes,
  offeredPaper,
  openPaperChooser,
  openSheetList,
  paperDialog,
  placeSheet,
  sheetInView,
  sheetRow,
  sheetsOnCanvas,
  undo,
  viewCentre,
  waitForStoredSheets,
} from "./sheets.ts";
import { skipAuthorPrompt } from "./strip.ts";

/** Paper sizes in scene units: millimetres or inches at 96 units to the inch. */
const mm = (value: number) => (value * 96) / 25.4;
const PORTRAIT: Record<PaperSize, [number, number]> = {
  A4: [mm(210), mm(297)],
  A3: [mm(297), mm(420)],
  A2: [mm(420), mm(594)],
  Letter: [8.5 * 96, 11 * 96],
  Tabloid: [11 * 96, 17 * 96],
};
const A3_LANDSCAPE = { width: mm(420), height: mm(297) };

test.describe("SHT-1, SHT-2: placing sheets", () => {
  test("the first sheet is offered as A3 landscape and appears in the middle of the view", async ({
    page,
  }) => {
    await openEditor(page);
    await openPaperChooser(page);
    expect(await offeredPaper(page)).toBe("A3 landscape");
    await press(page, page.getByTestId("paper-confirm"));
    // The first sheet on a device asks for the author's name (TTL-3); not what this is about.
    await skipAuthorPrompt(page);

    await expect.poll(() => drawnTypes(page)).toEqual(["frame"]);
    const [sheet] = await sheetsOnCanvas(page);
    if (!sheet) throw new Error("The sheet was not placed");
    // It is brought to the middle of the view.
    await sheetInView(page, sheet);
    expect(sheet).toMatchObject({
      name: "Sheet 1 — A3 landscape",
      size: "A3",
      orientation: "landscape",
      order: 1,
    });
    expect(sheet?.width).toBeCloseTo(A3_LANDSCAPE.width, 3);
    expect(sheet?.height).toBeCloseTo(A3_LANDSCAPE.height, 3);

    // It is in the middle of the view, and all of it is in view.
    const centre = await viewCentre(page);
    expect(centre.x).toBeCloseTo((sheet?.x ?? 0) + A3_LANDSCAPE.width / 2, 0);
    expect(centre.y).toBeCloseTo((sheet?.y ?? 0) + A3_LANDSCAPE.height / 2, 0);
    const zoom = await page.evaluate(() => window.__triyaCanvas?.getAppState().zoom.value ?? 0);
    const viewport = page.viewportSize() ?? { width: 0, height: 0 };
    expect(A3_LANDSCAPE.width * zoom).toBeLessThan(viewport.width);
    expect(A3_LANDSCAPE.height * zoom).toBeLessThan(viewport.height);
  });

  test("the next sheet is offered as the last choice, also after a reload", async ({ page }) => {
    await openEditor(page);
    const first = await placeSheet(page);
    expect(first.name).toBe("Sheet 1 — A3 landscape");

    // A second one, of another size. The chooser still offers the first choice until then.
    await openPaperChooser(page);
    expect(await offeredPaper(page)).toBe("A3 landscape");
    await press(page, page.getByTestId("paper-cancel"));
    await expect(paperDialog(page)).toHaveCount(0);
    const second = await placeSheet(page, { size: "A4", orientation: "portrait" });
    expect(second.name).toBe("Sheet 2 — A4 portrait");
    expect(second.width).toBeCloseTo(PORTRAIT.A4[0], 3);
    expect(second.height).toBeCloseTo(PORTRAIT.A4[1], 3);
    // It does not land on top of the first.
    expect(second.x).toBeGreaterThanOrEqual(first.x + first.width);

    // The third placement offers the last choice.
    await openPaperChooser(page);
    expect(await offeredPaper(page)).toBe("A4 portrait");
    await press(page, page.getByTestId("paper-cancel"));

    // The choice is remembered on the device, not in the page.
    await waitForStoredSheets(page, ["Sheet 1 — A3 landscape", "Sheet 2 — A4 portrait"]);
    await expect
      .poll(async () => (await storedRows(page, "settings")).find((row) => row.key === "lastSheet"))
      .toMatchObject({ value: { size: "A4", orientation: "portrait" } });
    await openEditorAgain(page);
    await openPaperChooser(page);
    expect(await offeredPaper(page)).toBe("A4 portrait");
    await press(page, page.getByTestId("paper-confirm"));
    await expect
      .poll(async () => (await sheetsOnCanvas(page)).map((sheet) => sheet.name))
      .toEqual(["Sheet 1 — A3 landscape", "Sheet 2 — A4 portrait", "Sheet 3 — A4 portrait"]);
  });

  test("every paper size can be placed, upright and on its side", async ({ page }) => {
    await openEditor(page);
    const sizes = Object.keys(PORTRAIT) as PaperSize[];
    const orientations: Orientation[] = ["portrait", "landscape"];
    for (const size of sizes) {
      for (const orientation of orientations) {
        const sheet = await placeSheet(page, { size, orientation });
        const [short, long] = PORTRAIT[size];
        const [width, height] = orientation === "portrait" ? [short, long] : [long, short];
        expect(sheet.name, sheet.name).toMatch(new RegExp(`— ${size} ${orientation}$`));
        expect(sheet.width, sheet.name).toBeCloseTo(width, 3);
        expect(sheet.height, sheet.name).toBeCloseTo(height, 3);
      }
    }
    // Ten sheets, none on top of another.
    const sheets = await sheetsOnCanvas(page);
    expect(sheets).toHaveLength(10);
    for (const [index, sheet] of sheets.entries()) {
      for (const other of sheets.slice(index + 1)) {
        const apart =
          sheet.x + sheet.width <= other.x ||
          other.x + other.width <= sheet.x ||
          sheet.y + sheet.height <= other.y ||
          other.y + other.height <= sheet.y;
        expect(apart, `${sheet.name} and ${other.name}`).toBe(true);
      }
    }
  });

  test("a sheet can be placed from the canvas menu's Sheets (n), where the board bar is not shown", async ({
    page,
  }) => {
    await openEditor(page);
    await openMainMenu(page);
    await expect(page.getByTestId("menu-sheets")).toContainText("Sheets (0)");
    await press(page, page.getByTestId("menu-sheets"));
    await expect(page.getByTestId("sheet-panel")).toBeVisible();
    await press(page, page.getByTestId("sheet-add"));
    await expect(paperDialog(page)).toBeVisible();
    await press(page, page.getByTestId("paper-confirm"));
    await skipAuthorPrompt(page);
    await expect.poll(async () => (await sheetsOnCanvas(page)).length).toBe(1);
    await expect(page.getByTestId("sheet-item")).toHaveCount(1);
    await expect(page.getByTestId("dock-tab-sheets")).toContainText("Sheets (1)");

    await closeDock(page);
    await openMainMenu(page);
    await expect(page.getByTestId("menu-sheets")).toContainText("Sheets (1)");
  });

  test("the chooser can be left without placing anything", async ({ page }) => {
    await openEditor(page);
    await openPaperChooser(page);
    await press(page, page.getByTestId("paper-size-A2"));
    await press(page, page.getByTestId("paper-cancel"));
    await expect(paperDialog(page)).toHaveCount(0);
    expect(await elementTypes(page)).toEqual([]);
    // A choice that was not confirmed is not remembered.
    await openPaperChooser(page);
    expect(await offeredPaper(page)).toBe("A3 landscape");
  });

  test("sheets are saved with the board and are still sheets after a reload", async ({ page }) => {
    await openEditor(page);
    await placeSheet(page);
    await placeSheet(page, { size: "Letter", orientation: "landscape" });
    await waitForStoredSheets(page, ["Sheet 1 — A3 landscape", "Sheet 2 — Letter landscape"]);

    await openEditorAgain(page);
    expect((await sheetsOnCanvas(page)).map((sheet) => sheet.name)).toEqual([
      "Sheet 1 — A3 landscape",
      "Sheet 2 — Letter landscape",
    ]);
    await openSheetList(page);
    await expect(page.getByTestId("sheet-item")).toHaveCount(2);
  });

  test("a shape drawn where a sheet is placed moves with the sheet", async ({ page }) => {
    await openEditor(page);
    // The sheet is placed around the middle of the view, where this rectangle is.
    await drawShape(page, "rectangle", { x: 0.5, y: 0.45 }, { x: 0.6, y: 0.55 });
    const sheet = await placeSheet(page);
    const shape = await page.evaluate(() => {
      const [first] = window.__triyaCanvas?.getElements() ?? [];
      return { frameId: first?.frameId, x: first?.x ?? 0 };
    });
    expect(shape.frameId).toBe(sheet.id);
  });
});

test.describe("SHT-1: the sheet keeps its paper's shape", () => {
  test("a sheet resized by a corner keeps the paper's aspect ratio", async ({ page }) => {
    await openEditor(page);
    const sheet = await placeSheet(page);
    const corner = { x: sheet.x + sheet.width, y: sheet.y + sheet.height };

    // Select the sheet by its left edge, then drag the bottom-right handle out: far to the
    // right and only a little down, which pulls the frame out of shape.
    await clickInDrawing(page, { x: sheet.x, y: sheet.y + sheet.height / 2 });
    await expect
      .poll(() => page.evaluate(() => window.__triyaCanvas?.getSelectedElementIds()))
      .toEqual([sheet.id]);
    await dragInDrawing(page, corner, { x: corner.x + 300, y: corner.y + 20 }, { x: 4, y: 4 });

    await expect
      .poll(async () => {
        const [resized] = await sheetsOnCanvas(page);
        return resized ? resized.width / resized.height : 0;
      })
      .toBeCloseTo(A3_LANDSCAPE.width / A3_LANDSCAPE.height, 6);
    const [resized] = await sheetsOnCanvas(page);
    // It grew with the drag, and its top-left corner stayed where it was.
    expect(resized?.width).toBeGreaterThan(sheet.width + 250);
    expect(resized?.x).toBeCloseTo(sheet.x, 6);
    expect(resized?.y).toBeCloseTo(sheet.y, 6);
    // Still an A3 landscape sheet: the paper is the same, the drawing on it prints smaller.
    expect(resized?.name).toBe("Sheet 1 — A3 landscape");

    await openSheetList(page);
    await expect(sheetRow(page, 1).getByTestId("sheet-scale")).toContainText("Prints at");
  });

  test("a sheet cannot be made smaller than its paper", async ({ page }) => {
    await openEditor(page);
    const sheet = await placeSheet(page);
    const corner = { x: sheet.x + sheet.width, y: sheet.y + sheet.height };
    await clickInDrawing(page, { x: sheet.x, y: sheet.y + sheet.height / 2 });
    await expect
      .poll(() => page.evaluate(() => window.__triyaCanvas?.getSelectedElementIds()))
      .toEqual([sheet.id]);
    await dragInDrawing(page, corner, { x: corner.x - 500, y: corner.y - 400 }, { x: 4, y: 4 });

    await expect
      .poll(async () => (await sheetsOnCanvas(page))[0]?.width)
      .toBeCloseTo(A3_LANDSCAPE.width, 3);
    expect((await sheetsOnCanvas(page))[0]?.height).toBeCloseTo(A3_LANDSCAPE.height, 3);
  });
});

test.describe("ANN-3: the reconciler stays out of the undo history", () => {
  test("undo after placing a sheet removes it", async ({ page }) => {
    await openEditor(page);
    await drawShape(page, "rectangle", { x: 0.75, y: 0.2 }, { x: 0.85, y: 0.3 });
    await placeSheet(page);
    expect(await drawnTypes(page)).toEqual(["rectangle", "frame"]);

    // The sheet goes, and its title strip with it: nothing but the rectangle is left.
    await undo(page);
    await expect.poll(() => elementTypes(page)).toEqual(["rectangle"]);
  });

  test("undo after a resize goes back to the size before it, in one step", async ({ page }) => {
    await openEditor(page);
    const sheet = await placeSheet(page);
    const corner = { x: sheet.x + sheet.width, y: sheet.y + sheet.height };
    await clickInDrawing(page, { x: sheet.x, y: sheet.y + sheet.height / 2 });
    await expect
      .poll(() => page.evaluate(() => window.__triyaCanvas?.getSelectedElementIds()))
      .toEqual([sheet.id]);
    await dragInDrawing(page, corner, { x: corner.x + 300, y: corner.y + 20 }, { x: 4, y: 4 });
    // The reconciler has put the frame back into the paper's shape.
    await expect
      .poll(async () => {
        const [resized] = await sheetsOnCanvas(page);
        return resized && resized.width > sheet.width + 250 ? resized.width / resized.height : 0;
      })
      .toBeCloseTo(sheet.width / sheet.height, 6);

    // One undo takes back the resize, correction and all. Had the correction been a step of
    // its own, this would only have taken the frame back out of shape.
    await undo(page);
    await expect
      .poll(async () => (await sheetsOnCanvas(page))[0]?.width)
      .toBeCloseTo(sheet.width, 3);
    expect((await sheetsOnCanvas(page))[0]?.height).toBeCloseTo(sheet.height, 3);

    // The step before that is the selection, and the one before that the placement.
    await undo(page);
    await undo(page);
    await expect.poll(() => elementTypes(page)).toEqual([]);
  });
});

/** Loads the board afresh, as a reload does, and waits until it is open. */
async function openEditorAgain(page: Page): Promise<void> {
  await openEditor(page, boardPath(page));
}
