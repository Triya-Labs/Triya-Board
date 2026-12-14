import type { Locator, Page } from "@playwright/test";
import { openEditor } from "./canvas.ts";
import { openDockTab } from "./dock.ts";
import { expect, press, test } from "./fixtures.ts";
import { leaveBoard, treeRow } from "./home.ts";
import { dialogFitProblems } from "./touchAudit.ts";

/*
 * UI-14 (REDESIGN.md §5.4): one dialog layout. Every dialog is the shared <Dialog>, so each
 * gets a title that names it, a × in its header, Escape wherever the keyboard is, focus that
 * goes in and comes back to its opener, and a footer on one row where the window allows.
 * Audit B's Move dialog (every control disabled, Escape ignored) is the regression case.
 */

interface Opened {
  readonly dialog: Locator;
  readonly opener: Locator;
}

/** The dialog's own title, from its header. */
async function title(dialog: Locator): Promise<string> {
  return (await dialog.locator(".tb-dialog__title").textContent()) ?? "";
}

/** Escape with the keyboard nowhere: focus taken off every control first. */
async function escapeFromThePage(page: Page): Promise<void> {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
  await page.keyboard.press("Escape");
}

/** Checks one dialog all the ways it can be closed. `open` opens it again each time. */
async function checkDialog(page: Page, open: () => Promise<Opened>): Promise<void> {
  // A named dialog with a × in its header.
  let { dialog, opener } = await open();
  const heading = await title(dialog);
  expect(heading.length).toBeGreaterThan(0);
  await expect(page.getByRole("dialog", { name: heading })).toBeVisible();
  await expect(dialog.getByTestId("dialog-close")).toBeVisible();
  // The keyboard went in.
  expect(await dialog.evaluate((element) => element.contains(document.activeElement))).toBe(true);

  // Escape with the keyboard inside closes it, and the keyboard goes back to the opener.
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();

  // Escape with the keyboard nowhere closes it too.
  ({ dialog, opener } = await open());
  await escapeFromThePage(page);
  await expect(dialog).toHaveCount(0);

  // The × closes it.
  ({ dialog, opener } = await open());
  await press(page, dialog.getByTestId("dialog-close"));
  await expect(dialog).toHaveCount(0);
}

/** Every button of the footer is on one row, and the dialog fits the window. */
async function expectOneRowFooter(page: Page, dialog: Locator): Promise<void> {
  const tops = await dialog
    .locator(".tb-dialog__actions > *")
    .evaluateAll((buttons) =>
      buttons.map((button) => Math.round(button.getBoundingClientRect().top)),
    );
  expect(tops.length).toBeGreaterThan(0);
  expect(new Set(tops).size, `footer rows at ${tops.join(", ")}`).toBe(1);
  expect(await dialogFitProblems(page, dialog)).toEqual([]);
}

test.describe("UI-14: every dialog has one layout and closes the same ways", () => {
  test.beforeEach(async ({ page }, testInfo) => {
    // 1024 × 768 with a mouse; the iPad held upright by touch (its own viewport, 810 × 1080).
    if (testInfo.project.name !== "webkit-ipad")
      await page.setViewportSize({ width: 1024, height: 768 });
  });

  test("on a board: Title and number, Add sheet, Backup and storage, About", async ({ page }) => {
    await openEditor(page);
    const fromBar = (openerId: string, dialogId: string) => async () => {
      const opener = page.getByTestId(openerId);
      await press(page, opener);
      const dialog = page.getByTestId(dialogId);
      await expect(dialog).toBeVisible();
      return { dialog, opener };
    };
    // Add sheet is in the dock's Sheets tab (UI-12): the keyboard goes back to it.
    const fromDock = (itemId: string, dialogId: string) => async () => {
      await openDockTab(page, "sheets");
      const opener = page.getByTestId(itemId);
      await press(page, opener);
      const dialog = page.getByTestId(dialogId);
      await expect(dialog).toBeVisible();
      return { dialog, opener };
    };
    for (const opens of [
      fromBar("board-title", "rename-dialog"),
      fromDock("sheet-add", "paper-dialog"),
      fromBar("backup-status", "backup-dialog"),
    ]) {
      await checkDialog(page, opens);
      const { dialog } = await opens();
      await expectOneRowFooter(page, dialog);
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
    }
  });

  test("on the home screen: New project, Move to…, Title and number, Delete; the row menu", async ({
    page,
  }) => {
    await openEditor(page);
    await leaveBoard(page);
    const boardActions = () =>
      treeRow(page, "board", "Untitled sketch").getByTestId("tree-actions");
    /** Opens a dialog from an item of the board's row menu. */
    const fromMenu = (item: string, dialogId: string) => async () => {
      const opener = boardActions();
      await press(page, opener);
      await press(page, page.getByTestId("tree-menu").getByTestId(`menu-${item}`));
      const dialog = page.getByTestId(dialogId);
      await expect(dialog).toBeVisible();
      return { dialog, opener };
    };

    await checkDialog(page, async () => {
      const opener = page.getByTestId("new-project");
      await press(page, opener);
      const dialog = page.getByTestId("project-dialog");
      await expect(dialog).toBeVisible();
      return { dialog, opener };
    });
    // A dialog that replaces the row menu gives the keyboard back to the row's button.
    await checkDialog(page, fromMenu("move", "move-dialog"));
    await checkDialog(page, fromMenu("details", "rename-dialog"));
    await checkDialog(page, fromMenu("delete", "delete-dialog"));

    // The row menu itself closes with Escape and gives the keyboard back to its button.
    await press(page, boardActions());
    await expect(page.getByTestId("tree-menu")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("tree-menu")).toHaveCount(0);
    await expect(boardActions()).toBeFocused();

    const { dialog } = await fromMenu("delete", "delete-dialog")();
    await expectOneRowFooter(page, dialog);
    await page.keyboard.press("Escape");
    await press(page, page.getByTestId("new-project"));
    await expectOneRowFooter(page, page.getByTestId("project-dialog"));
  });

  test("regression (audit B): the Move dialog with nowhere to go closes with Escape and the ×", async ({
    page,
  }) => {
    await openEditor(page);
    await leaveBoard(page);
    const opener = treeRow(page, "board", "Untitled sketch").getByTestId("tree-actions");
    const openMove = async () => {
      await press(page, opener);
      await press(page, page.getByTestId("menu-move"));
      const dialog = page.getByTestId("move-dialog");
      await expect(dialog).toBeVisible();
      return { dialog, opener };
    };

    // Unfiled is the only place, and the board is already there: nothing can be chosen.
    const { dialog } = await openMove();
    await expect(dialog.getByTestId("move-confirm")).toBeDisabled();
    await expect(dialog.locator("input[type=radio]:not([disabled])")).toHaveCount(0);
    // It says so, and the keyboard lands on an enabled way out of it (TREE-15).
    await expect(dialog.getByTestId("move-nowhere")).toBeVisible();
    await expect(dialog.getByTestId("move-new-folder")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);

    await checkDialog(page, openMove);
  });
});
