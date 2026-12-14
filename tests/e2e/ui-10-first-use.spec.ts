import { drawShape, openEditor, quickSketchByShortcut, waitForCanvas } from "./canvas.ts";
import { expect, press, test } from "./fixtures.ts";
import { insertDialog } from "./pdfInsert.ts";
import { paperDialog } from "./sheets.ts";

/*
 * UI-10: the first-use cue on a blank board: how to start, Add sheet and Insert PDF. It goes on
 * the first element, and for good once dismissed on this device.
 */

const cue = (page: import("@playwright/test").Page) => page.getByTestId("first-use-cue");

test.describe("UI-10: the first-use cue", () => {
  test("shows on a new blank board, and its buttons open Add sheet and Insert PDF", async ({
    page,
  }) => {
    await openEditor(page);
    await expect(cue(page)).toBeVisible();
    await expect(cue(page)).toContainText(
      "Start drawing anywhere. Add a sheet when you want a PDF.",
    );

    await press(page, page.getByTestId("cue-insert-pdf"));
    await expect(insertDialog(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(insertDialog(page)).toHaveCount(0);

    await press(page, page.getByTestId("cue-add-sheet"));
    await expect(paperDialog(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(paperDialog(page)).toHaveCount(0);
  });

  test("goes with the first element, and stays gone on that board", async ({ page }) => {
    await openEditor(page);
    await expect(cue(page)).toBeVisible();
    await drawShape(page, "rectangle");
    await expect(cue(page)).toHaveCount(0);
    // Undone, the board is blank again, but the cue has done its job here.
    await page.keyboard.press("ControlOrMeta+Z");
    await expect
      .poll(() => page.evaluate(() => window.__triyaCanvas?.getElements().length))
      .toBe(0);
    await expect(cue(page)).toHaveCount(0);
    // A new blank board shows it again: it was not dismissed.
    await quickSketchByShortcut(page);
    await expect(cue(page)).toBeVisible();
  });

  test("steps aside for Excalidraw's hint while another tool is chosen", async ({ page }) => {
    await openEditor(page);
    await expect(cue(page)).toBeVisible();
    await page.keyboard.press("r");
    await expect(cue(page)).toHaveCount(0);
    await page.keyboard.press("v");
    await expect(cue(page)).toBeVisible();
  });

  test("once dismissed it stays gone, on every board and after a reload", async ({ page }) => {
    await openEditor(page);
    await press(page, page.getByTestId("cue-dismiss"));
    await expect(cue(page)).toHaveCount(0);
    await page.reload();
    await waitForCanvas(page);
    // Give the setting time to be read: the cue would show at once otherwise.
    await expect(page.getByTestId("pdf-menu")).toBeEnabled();
    await page.waitForTimeout(500);
    await expect(cue(page)).toHaveCount(0);
    await quickSketchByShortcut(page);
    await page.waitForTimeout(500);
    await expect(cue(page)).toHaveCount(0);
  });
});
