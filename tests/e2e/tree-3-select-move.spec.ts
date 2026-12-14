import type { Page } from "@playwright/test";
import { ctrlClickRow, selectedRows, toast, undoFromToast } from "./explorer.ts";
import { expect, press, test } from "./fixtures.ts";
import {
  createBoard,
  createFolder,
  createProject,
  leaveBoard,
  moveDestination,
  rowAction,
  startAtHome,
  treeOutline,
  treeRow,
} from "./home.ts";

/*
 * TREE-3, TREE-4, TREE-13 (REDESIGN.md §6.2, §6.3): several items are selected by mouse,
 * keyboard or touch and moved in one go, by "Move to…" or by cut and paste; every move can be
 * undone; a board can be duplicated.
 */

async function plant(page: Page): Promise<void> {
  await startAtHome(page);
  await createProject(page, { name: "Plant", prefix: "PL-" });
  await createFolder(page, "project", "Plant", "Incoming");
  for (const title of ["Alpha", "Beta", "Gamma"]) {
    await createBoard(page, "project", "Plant", { title });
    await leaveBoard(page);
  }
}

const BEFORE = [
  "Unfiled",
  "  Untitled sketch",
  "Plant",
  "  [Incoming]",
  "  PL-001 Alpha",
  "  PL-002 Beta",
  "  PL-003 Gamma",
];
const MOVED = [
  "Unfiled",
  "  Untitled sketch",
  "Plant",
  "  [Incoming]",
  "    PL-001 Alpha",
  "    PL-002 Beta",
  "    PL-003 Gamma",
];

const BOARDS = ["PL-001 Alpha", "PL-002 Beta", "PL-003 Gamma"];

/** Selects the three boards: Ctrl-click with a mouse, select mode by touch. */
async function selectThree(page: Page, touch: boolean): Promise<void> {
  if (touch) {
    await press(page, page.getByTestId("explorer-select"));
    await expect(page.getByTestId("selection-bar")).toBeVisible();
    for (const name of BOARDS) await press(page, treeRow(page, "board", name));
  } else {
    for (const name of BOARDS) await ctrlClickRow(page, "board", name);
  }
  expect(await selectedRows(page)).toEqual(BOARDS);
  await expect(page.getByTestId("selection-count")).toHaveText("3 items selected");
}

test.describe("TREE-3, TREE-4: select several and move them in one go", () => {
  test("three boards with Move to…, then Undo puts them back", async ({ page }, testInfo) => {
    const touch = testInfo.project.name === "webkit-ipad";
    await plant(page);
    await expect.poll(() => treeOutline(page)).toEqual(BEFORE);

    await selectThree(page, touch);
    await press(page, page.getByTestId("selection-move"));
    const dialog = page.getByTestId("move-dialog");
    await expect(dialog.locator(".tb-dialog__title")).toHaveText("Move 3 boards to…");
    await press(page, moveDestination(page, "Incoming"));
    await press(page, page.getByTestId("move-confirm"));
    await expect(dialog).toHaveCount(0);
    await expect.poll(() => treeOutline(page)).toEqual(MOVED);
    await expect(toast(page)).toContainText("Moved 3 items to Plant / Incoming.");

    await undoFromToast(page, (target) => press(page, target));
    await expect.poll(() => treeOutline(page)).toEqual(BEFORE);
    await expect(toast(page)).toContainText("Undone");
  });

  test("cut and paste moves them too", async ({ page }, testInfo) => {
    const touch = testInfo.project.name === "webkit-ipad";
    await plant(page);
    if (touch) {
      // By touch: Cut in a row's menu, Paste in the destination's menu.
      await selectThree(page, true);
      await rowAction(page, "board", "PL-002 Beta", "cut");
      await rowAction(page, "folder", "Incoming", "paste");
    } else {
      await selectThree(page, false);
      await page.keyboard.press("ControlOrMeta+x");
      await expect(treeRow(page, "board", "PL-001 Alpha")).toHaveAttribute("data-cut", "true");
      await treeRow(page, "folder", "Incoming").click();
      await page.keyboard.press("ControlOrMeta+v");
    }
    await expect.poll(() => treeOutline(page)).toEqual(MOVED);
    if (!touch) {
      // Ctrl+Z in the tree undoes it.
      await page.keyboard.press("ControlOrMeta+z");
      await expect.poll(() => treeOutline(page)).toEqual(BEFORE);
    }
  });

  test("a move into another project lists the numbers taken there (ORG-3)", async ({ page }) => {
    await plant(page);
    await createProject(page, { name: "Yard", prefix: "PL-" });
    await createBoard(page, "project", "Yard", { title: "Gate" });
    await leaveBoard(page);
    await rowAction(page, "board", "PL-001 Alpha", "move");
    await press(page, moveDestination(page, "Yard"));
    await expect(page.getByTestId("move-warning")).toContainText("PL-001 is already used in Yard");
    await press(page, page.getByTestId("move-confirm"));
    await expect(toast(page)).toContainText("PL-001 is already used in Yard; it keeps its number.");
    await expect(treeRow(page, "board", "PL-001 Alpha")).toHaveCount(1);
    await expect(treeRow(page, "board", "PL-001 Gate")).toHaveCount(1);
  });
});

test.describe("TREE-13: duplicate a board", () => {
  test("a copy with the next free number beside it, which Undo takes to the Trash", async ({
    page,
  }) => {
    await plant(page);
    await rowAction(page, "board", "PL-002 Beta", "duplicate");
    await expect(treeRow(page, "board", "PL-004 Beta (copy)")).toBeVisible();
    await expect(toast(page)).toContainText("Made “PL-004 Beta (copy)”.");
    await undoFromToast(page, (target) => press(page, target));
    await expect(treeRow(page, "board", "PL-004 Beta (copy)")).toHaveCount(0);
    await expect(page.getByTestId("trash-count")).toHaveText("1");
  });
});

test.describe("TREE-15: Move to… with nowhere to go", () => {
  test.skip(({ browserName }) => browserName === "webkit", "The keyboard path is for a desktop");

  test("offers New folder, which works by keyboard, and Escape backs out one step at a time", async ({
    page,
  }) => {
    await startAtHome(page);
    await rowAction(page, "board", "Untitled sketch", "move");
    const dialog = page.getByTestId("move-dialog");
    await expect(dialog.getByTestId("move-nowhere")).toBeVisible();
    await expect(dialog.getByTestId("move-new-folder")).toBeFocused();

    // Escape in the name field drops the name, not the dialog.
    await page.keyboard.press("Enter");
    const name = dialog.getByTestId("move-new-name").getByTestId("inline-edit-input");
    await expect(name).toBeFocused();
    await page.keyboard.type("Drafts");
    await page.keyboard.press("Escape");
    await expect(name).toHaveCount(0);
    await expect(dialog).toBeVisible();

    await dialog.getByTestId("move-new-folder").focus();
    await page.keyboard.press("Enter");
    await expect(name).toBeFocused();
    await page.keyboard.type("Drafts");
    await page.keyboard.press("Enter");
    // The new folder is chosen and the keyboard is on "Move here".
    await expect(dialog.getByTestId("move-confirm")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(dialog).toHaveCount(0);
    await expect
      .poll(() => treeOutline(page))
      .toEqual(["Unfiled", "  [Drafts]", "    Untitled sketch"]);
  });
});
