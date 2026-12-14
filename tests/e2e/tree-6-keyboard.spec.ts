import type { Page } from "@playwright/test";
import { waitForCanvas } from "./canvas.ts";
import { focusedRow, tabTo, toast } from "./explorer.ts";
import { expect, press, test } from "./fixtures.ts";
import {
  createBoard,
  createFolder,
  createProject,
  gotoHome,
  startAtHome,
  treeOutline,
  treeRow,
} from "./home.ts";

/*
 * TREE-6 (REDESIGN.md §6.6): the Explorer is a real tree for the keyboard. Arrows walk it,
 * Home and End jump, Left and Right fold, typing jumps to a name, Enter opens, Delete trashes.
 * TREE-1: the filter and the order.
 */

/** Unfiled with its first sketch, and a project with two folders that each hold a board. */
async function makePlant(page: Page): Promise<void> {
  await startAtHome(page);
  await createProject(page, { name: "Plant" });
  await createFolder(page, "project", "Plant", "Alpha");
  await createFolder(page, "project", "Plant", "Beta");
  await createBoard(page, "folder", "Alpha", { title: "Intake" });
  await gotoHome(page);
  await createBoard(page, "folder", "Beta", { title: "Outlet" });
  await gotoHome(page);
}

const PLANT = [
  "Unfiled",
  "  Untitled sketch",
  "Plant",
  "  [Alpha]",
  "    Intake",
  "  [Beta]",
  "    Outlet",
];

/** Moves the keyboard into the tree, onto the row that holds its tab stop. */
async function enterTree(page: Page): Promise<void> {
  await tabTo(page, page.locator('[data-testid="project-tree"] [role=treeitem][tabindex="0"]'));
}

test.describe("TREE-6: the keyboard walks the tree", () => {
  test.skip(({ browserName }) => browserName === "webkit", "The keyboard walk is for a desktop");

  test("arrows, Home and End, folding, type-ahead and Enter", async ({ page }) => {
    await makePlant(page);
    await expect.poll(() => treeOutline(page)).toEqual(PLANT);

    await enterTree(page);
    expect(await focusedRow(page)).toBe("project:Unfiled");
    await page.keyboard.press("ArrowDown");
    expect(await focusedRow(page)).toBe("board:Untitled sketch");
    await page.keyboard.press("End");
    expect(await focusedRow(page)).toBe("board:Outlet");
    await page.keyboard.press("Home");
    expect(await focusedRow(page)).toBe("project:Unfiled");

    // Left folds an open row, Right opens it again.
    await page.keyboard.press("ArrowLeft");
    await expect(treeRow(page, "board", "Untitled sketch")).toHaveCount(0);
    await page.keyboard.press("ArrowRight");
    await expect(treeRow(page, "board", "Untitled sketch")).toBeVisible();

    // Typing jumps to the next row whose name starts with the letters.
    await page.keyboard.type("pl");
    await expect.poll(() => focusedRow(page)).toBe("project:Plant");
    await page.waitForTimeout(800);
    await page.keyboard.type("b");
    await expect.poll(() => focusedRow(page)).toBe("folder:Beta");

    // Left on an open folder folds it; Left again goes up to its parent.
    await page.keyboard.press("ArrowLeft");
    await expect(treeRow(page, "board", "Outlet")).toHaveCount(0);
    await page.keyboard.press("ArrowLeft");
    expect(await focusedRow(page)).toBe("project:Plant");

    // Right on an open row steps into its first child. Enter on a folder folds it.
    await page.keyboard.press("ArrowRight");
    expect(await focusedRow(page)).toBe("folder:Alpha");
    await page.keyboard.press("Enter");
    await expect(treeRow(page, "board", "Intake")).toHaveCount(0);
    await page.keyboard.press("Enter");
    await page.keyboard.press("ArrowDown");
    expect(await focusedRow(page)).toBe("board:Intake");

    // Enter on a board opens it.
    await page.keyboard.press("Enter");
    await waitForCanvas(page);
    await expect(page.getByTestId("board-title")).toHaveText("Intake");
  });

  test("Delete asks, Enter confirms, and Ctrl+Z brings the folder back", async ({ page }) => {
    await makePlant(page);
    await enterTree(page);
    await page.keyboard.type("al");
    await expect.poll(() => focusedRow(page)).toBe("folder:Alpha");

    await page.keyboard.press("Delete");
    const dialog = page.getByTestId("delete-dialog");
    await expect(dialog).toBeVisible();
    await expect(page.getByTestId("delete-text")).toContainText(
      "“Alpha” to the Trash, with the 1 board in it.",
    );
    await page.keyboard.press("Enter");
    await expect(dialog).toHaveCount(0);
    await expect(treeRow(page, "folder", "Alpha")).toHaveCount(0);
    await expect(toast(page)).toContainText("30 days");

    // The keyboard stays in the tree, so the undo key works straight away.
    await expect.poll(() => focusedRow(page)).not.toBe("");
    await page.keyboard.press("ControlOrMeta+z");
    await expect(treeRow(page, "folder", "Alpha")).toBeVisible();
    await expect.poll(() => treeOutline(page)).toEqual(PLANT);
  });

  test("Escape in a menu or the filter gives the keyboard back to the tree", async ({ page }) => {
    await makePlant(page);
    await enterTree(page);
    await page.keyboard.type("b");
    await expect.poll(() => focusedRow(page)).toBe("folder:Beta");
    await page.keyboard.press("Shift+F10");
    await expect(page.getByTestId("tree-menu")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("tree-menu")).toHaveCount(0);
    expect(await focusedRow(page)).toBe("folder:Beta");

    // F2 renames in place; Escape leaves the name as it was.
    await page.keyboard.press("F2");
    const field = page.getByTestId("tree-rename-field").getByTestId("inline-edit-input");
    await expect(field).toBeFocused();
    await page.keyboard.type("Gamma");
    await page.keyboard.press("Escape");
    await expect(treeRow(page, "folder", "Beta")).toBeVisible();
    await expect.poll(() => focusedRow(page)).toBe("folder:Beta");
  });
});

test.describe("TREE-1: filter and order", () => {
  test("the filter keeps the way to each match; the order is kept after a reload", async ({
    page,
  }) => {
    await makePlant(page);

    await press(page, page.getByTestId("explorer-filter"));
    const input = page.getByTestId("explorer-filter-input");
    await expect(input).toBeVisible();
    await input.fill("INT");
    await expect.poll(() => treeOutline(page)).toEqual(["Plant", "  [Alpha]", "    Intake"]);
    await input.fill("zzz");
    await expect(page.getByTestId("explorer-no-match")).toBeVisible();
    await press(page, page.getByTestId("explorer-filter-close"));
    await expect(input).toHaveCount(0);
    await expect.poll(() => treeOutline(page)).toEqual(PLANT);

    // "Last changed" puts the folder with the newest board first.
    await press(page, page.getByTestId("explorer-sort"));
    await press(page, page.getByTestId("explorer-sort-menu").getByTestId("menu-sort-changed"));
    // Unfiled stays on top under every order.
    const changedFirst = [
      "Unfiled",
      "  Untitled sketch",
      "Plant",
      "  [Beta]",
      "    Outlet",
      "  [Alpha]",
      "    Intake",
    ];
    await expect.poll(() => treeOutline(page)).toEqual(changedFirst);
    await page.waitForTimeout(300);
    await page.reload();
    await expect(page.getByTestId("home")).toBeVisible();
    await expect.poll(() => treeOutline(page)).toEqual(changedFirst);
  });
});
