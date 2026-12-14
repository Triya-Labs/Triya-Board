import type { Page } from "@playwright/test";
import { boardPath, drawShape, openEditor, openMainMenu } from "./canvas.ts";
import { closeDock } from "./dock.ts";
import { expect, press, test } from "./fixtures.ts";
import {
  drawnTypes,
  drawnValues,
  offeredPaper,
  openSheetList,
  paperDialog,
  placeSheet,
  sheetInView,
  sheetListRows,
  sheetNames,
  sheetRow,
  sheetsOnCanvas,
  undo,
  viewCentre,
  waitForStoredSheets,
} from "./sheets.ts";
import { skipAuthorPrompt } from "./strip.ts";

const mm = (value: number) => (value * 96) / 25.4;

/** Three sheets of three papers, so that every row of the list can be told apart. */
async function placeThreeSheets(page: Page): Promise<void> {
  await placeSheet(page);
  await placeSheet(page, { size: "A4", orientation: "portrait" });
  await placeSheet(page, { size: "Letter", orientation: "landscape" });
}

/** What a screen reader hears for each row: "Sheet 2 of 3, A4 portrait. Show it". */
const spokenRows = (page: Page) =>
  page
    .getByTestId("sheet-jump")
    .evaluateAll((buttons) => buttons.map((button) => button.getAttribute("aria-label")));

test.describe("SHT-4: the sheet list", () => {
  test("an empty list says what a sheet is, and a sheet can be added from it", async ({ page }) => {
    await openEditor(page);
    const panel = await openSheetList(page);
    await expect(page.getByTestId("sheet-list-empty")).toContainText("No sheets yet");
    await expect(page.getByTestId("sheet-item")).toHaveCount(0);

    await press(page, page.getByTestId("sheet-add"));
    await expect(paperDialog(page)).toBeVisible();
    await press(page, page.getByTestId("paper-confirm"));
    // The first sheet on a device asks for the author's name (TTL-3); not what this is about.
    await skipAuthorPrompt(page);
    await expect(page.getByTestId("sheet-item")).toHaveCount(1);
    expect(await sheetListRows(page)).toEqual(["1 A3 landscape"]);
    await expect(page.getByTestId("sheet-list-empty")).toHaveCount(0);

    await closeDock(page);
    await expect(panel).toHaveCount(0);
  });

  test("the list shows the sheets in order, and which is which of how many", async ({ page }) => {
    await openEditor(page);
    await placeThreeSheets(page);
    await openSheetList(page);
    expect(await sheetListRows(page)).toEqual([
      "1 A3 landscape",
      "2 A4 portrait",
      "3 Letter landscape",
    ]);
    expect(await spokenRows(page)).toEqual([
      "Sheet 1 of 3, A3 landscape. Show it",
      "Sheet 2 of 3, A4 portrait. Show it",
      "Sheet 3 of 3, Letter landscape. Show it",
    ]);
    // The ends of the list cannot be moved past them.
    await expect(sheetRow(page, 1).getByTestId("sheet-up")).toBeDisabled();
    await expect(sheetRow(page, 1).getByTestId("sheet-down")).toBeEnabled();
    await expect(sheetRow(page, 3).getByTestId("sheet-down")).toBeDisabled();
    await expect(sheetRow(page, 3).getByTestId("sheet-up")).toBeEnabled();
  });

  test("moving a sheet in the list renames the sheets, and the order survives a reload", async ({
    page,
  }) => {
    await openEditor(page);
    await placeThreeSheets(page);
    const before = await sheetsOnCanvas(page);
    await openSheetList(page);

    // The last sheet goes up one place.
    await press(page, sheetRow(page, 3).getByTestId("sheet-up"));
    await expect
      .poll(() => sheetListRows(page))
      .toEqual(["1 A3 landscape", "2 Letter landscape", "3 A4 portrait"]);
    expect(await sheetNames(page)).toEqual([
      "Sheet 1 — A3 landscape",
      "Sheet 2 — Letter landscape",
      "Sheet 3 — A4 portrait",
    ]);
    expect(await spokenRows(page)).toEqual([
      "Sheet 1 of 3, A3 landscape. Show it",
      "Sheet 2 of 3, Letter landscape. Show it",
      "Sheet 3 of 3, A4 portrait. Show it",
    ]);

    // And the first goes down one: it is now the second of three.
    await press(page, sheetRow(page, 1).getByTestId("sheet-down"));
    await expect
      .poll(() => sheetListRows(page))
      .toEqual(["1 Letter landscape", "2 A3 landscape", "3 A4 portrait"]);
    const names = ["Sheet 1 — Letter landscape", "Sheet 2 — A3 landscape", "Sheet 3 — A4 portrait"];
    expect(await sheetNames(page)).toEqual(names);

    // Only the order changed: every sheet is where it was, and as large.
    const after = await sheetsOnCanvas(page);
    for (const sheet of before) {
      const now = after.find((other) => other.id === sheet.id);
      expect(now, sheet.name).toMatchObject({
        x: sheet.x,
        y: sheet.y,
        width: sheet.width,
        height: sheet.height,
        size: sheet.size,
      });
    }

    await waitForStoredSheets(page, names);
    await openEditor(page, boardPath(page));
    expect(await sheetNames(page)).toEqual(names);
    await openSheetList(page);
    expect(await sheetListRows(page)).toEqual([
      "1 Letter landscape",
      "2 A3 landscape",
      "3 A4 portrait",
    ]);
  });

  test("moving a sheet in the list is one step to undo", async ({ page }) => {
    await openEditor(page);
    await placeThreeSheets(page);
    await openSheetList(page);
    await press(page, sheetRow(page, 1).getByTestId("sheet-down"));
    await expect
      .poll(() => sheetListRows(page))
      .toEqual(["1 A4 portrait", "2 A3 landscape", "3 Letter landscape"]);

    await undo(page);
    // The canvas's Undo is outside the dock, which closes over the canvas on a tap outside it.
    await openSheetList(page);
    await expect
      .poll(() => sheetListRows(page))
      .toEqual(["1 A3 landscape", "2 A4 portrait", "3 Letter landscape"]);
    expect(await sheetNames(page)).toEqual([
      "Sheet 1 — A3 landscape",
      "Sheet 2 — A4 portrait",
      "Sheet 3 — Letter landscape",
    ]);
  });

  test("tapping a sheet in the list brings it into view", async ({ page }) => {
    await openEditor(page);
    await placeThreeSheets(page);
    const [first, second] = await sheetsOnCanvas(page);
    if (!first || !second) throw new Error("The sheets were not placed");
    await openSheetList(page);

    for (const sheet of [first, second]) {
      await press(page, page.locator(`[data-sheet-id="${sheet.id}"]`).getByTestId("sheet-jump"));
      await sheetInView(page, sheet);
      const centre = await viewCentre(page);
      expect(centre.y).toBeCloseTo(sheet.y + sheet.height / 2, 0);
      // All of it is in view.
      const zoom = await page.evaluate(() => window.__triyaCanvas?.getAppState().zoom.value ?? 0);
      const viewport = page.viewportSize() ?? { width: 0, height: 0 };
      expect(sheet.width * zoom).toBeLessThan(viewport.width);
      expect(sheet.height * zoom).toBeLessThan(viewport.height);
    }
  });

  test("removing a sheet leaves what was on it, renumbers the rest, and can be undone", async ({
    page,
  }) => {
    await openEditor(page);
    // The first sheet is placed around this rectangle.
    await drawShape(page, "rectangle", { x: 0.5, y: 0.45 }, { x: 0.6, y: 0.55 });
    const first = await placeSheet(page);
    await placeSheet(page, { size: "A4", orientation: "portrait" });
    await placeSheet(page, { size: "Letter", orientation: "landscape" });
    expect((await drawnValues(page, "frameId"))[0]).toBe(first.id);
    await openSheetList(page);

    await press(page, sheetRow(page, 1).getByTestId("sheet-remove"));
    await expect.poll(() => sheetListRows(page)).toEqual(["1 A4 portrait", "2 Letter landscape"]);
    expect(await sheetNames(page)).toEqual(["Sheet 1 — A4 portrait", "Sheet 2 — Letter landscape"]);
    // The rectangle is still there, on no sheet.
    expect(await drawnTypes(page)).toEqual(["rectangle", "frame", "frame"]);
    expect((await drawnValues(page, "frameId"))[0]).toBeNull();

    // One undo puts the sheet back where it was in the list, with the rectangle on it.
    await undo(page);
    // The canvas's Undo is outside the dock, which closes over the canvas on a tap outside it.
    await openSheetList(page);
    await expect
      .poll(() => sheetListRows(page))
      .toEqual(["1 A3 landscape", "2 A4 portrait", "3 Letter landscape"]);
    expect(await sheetNames(page)).toEqual([
      "Sheet 1 — A3 landscape",
      "Sheet 2 — A4 portrait",
      "Sheet 3 — Letter landscape",
    ]);
    const frameIds = await drawnValues(page, "frameId");
    const types = await drawnTypes(page);
    expect(frameIds[types.indexOf("rectangle")]).toBe(first.id);
  });

  test("the paper of a sheet can be changed from the list", async ({ page }) => {
    await openEditor(page);
    const sheet = await placeSheet(page);
    await openSheetList(page);

    await press(page, sheetRow(page, 1).getByTestId("sheet-change"));
    await expect(paperDialog(page)).toContainText("Paper for sheet 1");
    // The chooser starts from the paper the sheet has.
    expect(await offeredPaper(page)).toBe("A3 landscape");
    await press(page, page.getByTestId("paper-size-A2"));
    await press(page, page.getByTestId("paper-orientation-portrait"));
    await press(page, page.getByTestId("paper-confirm"));

    await expect.poll(() => sheetListRows(page)).toEqual(["1 A2 portrait"]);
    const [changed] = await sheetsOnCanvas(page);
    expect(changed).toMatchObject({
      id: sheet.id,
      name: "Sheet 1 — A2 portrait",
      size: "A2",
      orientation: "portrait",
    });
    expect(changed?.width).toBeCloseTo(mm(420), 3);
    expect(changed?.height).toBeCloseTo(mm(594), 3);
    // Its top-left corner stays where it was.
    expect(changed?.x).toBeCloseTo(sheet.x, 6);
    expect(changed?.y).toBeCloseTo(sheet.y, 6);

    // Changing a sheet's paper is not a choice for the next new sheet.
    await press(page, page.getByTestId("sheet-add"));
    expect(await offeredPaper(page)).toBe("A3 landscape");
    await press(page, page.getByTestId("paper-cancel"));

    // One undo brings the old paper back.
    await undo(page);
    // The canvas's Undo is outside the dock, which closes over the canvas on a tap outside it.
    await openSheetList(page);
    await expect.poll(() => sheetListRows(page)).toEqual(["1 A3 landscape"]);
    expect((await sheetsOnCanvas(page))[0]?.width).toBeCloseTo(sheet.width, 3);
  });

  test("a read-only window shows the list and cannot change it", async ({ page, context }) => {
    await openEditor(page);
    await placeSheet(page);
    await placeSheet(page, { size: "A4", orientation: "portrait" });
    const names = ["Sheet 1 — A3 landscape", "Sheet 2 — A4 portrait"];
    await waitForStoredSheets(page, names);

    const second = await context.newPage();
    await openEditor(second, boardPath(page));
    await expect(second.getByTestId("editor")).toHaveAttribute("data-role", "viewer");
    await openMainMenu(second);
    await expect(second.getByTestId("menu-insert-pdf")).toHaveCount(0);
    await second.keyboard.press("Escape");
    await openSheetList(second);
    await expect.poll(() => sheetListRows(second)).toEqual(["1 A3 landscape", "2 A4 portrait"]);
    for (const control of ["sheet-add", "sheet-fit", "sheet-up", "sheet-down", "sheet-change"]) {
      await expect(second.getByTestId(control), control).toHaveCount(0);
    }
    await expect(second.getByTestId("sheet-remove")).toHaveCount(0);

    // It can still be used to look around.
    const [, other] = await sheetsOnCanvas(second);
    if (!other) throw new Error("The second window does not show the sheets");
    await press(second, sheetRow(second, 2).getByTestId("sheet-jump"));
    await sheetInView(second, other);
    // And nothing was changed by looking.
    expect(await sheetNames(second)).toEqual(names);
  });
});
