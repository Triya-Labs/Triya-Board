import type { Locator, Page } from "@playwright/test";
import { openEditor } from "./canvas.ts";
import { dragGhost, dragHand, pointOn } from "./drag.ts";
import { openExplorerPanel } from "./editorExplorer.ts";
import { expect, press, test } from "./fixtures.ts";
import {
  createFolder,
  keepInlineName,
  newItemField,
  startAtHome,
  treeOutline,
  treeRow,
} from "./home.ts";
import { touchOnly } from "./touch.ts";

/*
 * The Explorer as a desktop file explorer (DECISIONS D-048), from what Shubham found on staging
 * (gate U2): New folder made only nested folders, a board moved next to an empty folder looked as
 * if it were inside it, and a folder could not be dragged out of its parent onto the open space.
 * Each spec runs with the mouse on the desktop and with a finger on the iPad.
 */

const isTouch = (projectName: string) => projectName === "webkit-ipad";

/** Presses the toolbar's New folder and names the folder. Returns where the field said it goes. */
async function newFolderFromToolbar(page: Page, name: string): Promise<string> {
  await press(page, page.getByTestId("explorer-new-folder"));
  await expect(newItemField(page)).toBeFocused();
  const where = (await page.getByTestId("new-folder-hint").textContent()) ?? "";
  await keepInlineName(page, newItemField(page), name);
  await expect(page.getByTestId("tree-new")).toHaveCount(0);
  await expect(treeRow(page, "folder", name)).toBeVisible();
  return where;
}

/** The left edge of a row's name area: rows at one level line up there. */
async function mainLeft(row: Locator): Promise<number> {
  const box = await row.locator(".tb-explorer__main").boundingBox();
  if (!box) throw new Error("The row is not on screen");
  return box.x;
}

/** Where each guide line of a row is drawn, left to right, in window pixels. */
async function guideLines(row: Locator): Promise<number[]> {
  return row.locator(".tb-explorer__guide").evaluateAll((guides) =>
    guides.map((guide) => {
      const box = guide.getBoundingClientRect();
      return box.left + Number.parseFloat(getComputedStyle(guide, "::before").left);
    }),
  );
}

/** The middle of a row's chevron, in window pixels. */
async function chevronMiddle(row: Locator): Promise<number> {
  const box = await row.locator(".tb-explorer__chevron").first().boundingBox();
  if (!box) throw new Error("The row has no chevron on screen");
  return box.x + box.width / 2;
}

test.describe("TREE-2: New folder goes where you chose, and stays there", () => {
  test("New folder twice makes two folders side by side; a chosen folder takes the next one inside", async ({
    page,
  }, testInfo) => {
    const forbidden = isTouch(testInfo.project.name) ? await touchOnly(page) : null;
    await startAtHome(page);

    // Nothing chosen: Unfiled. The field says where the folder goes.
    expect(await newFolderFromToolbar(page, "Area 1")).toBe("in Unfiled");
    // The place it went into stays chosen, and the new folder is marked for a moment.
    await expect(treeRow(page, "project", "Unfiled")).toHaveAttribute("aria-selected", "true");
    await expect(treeRow(page, "folder", "Area 1")).toHaveAttribute("aria-selected", "false");
    // So the next one goes beside it, not inside it (the bug found on staging).
    expect(await newFolderFromToolbar(page, "Area 2")).toBe("in Unfiled");
    await expect
      .poll(() => treeOutline(page))
      .toEqual(["Unfiled", "  [Area 1]", "  [Area 2]", "  Untitled sketch"]);

    // Choosing a folder sends the next New into it, and it stays the chosen place.
    await press(page, treeRow(page, "folder", "Area 1").getByTestId("tree-toggle"));
    await expect(treeRow(page, "folder", "Area 1")).toHaveAttribute("aria-selected", "true");
    expect(await newFolderFromToolbar(page, "Piping")).toBe("in Unfiled / Area 1");
    expect(await newFolderFromToolbar(page, "Valves")).toBe("in Unfiled / Area 1");
    await expect
      .poll(() => treeOutline(page))
      .toEqual([
        "Unfiled",
        "  [Area 1]",
        "    [Piping]",
        "    [Valves]",
        "  [Area 2]",
        "  Untitled sketch",
      ]);
    if (forbidden) expect((await forbidden()).keys).toEqual([]);
  });

  test("beside the canvas too: New folder twice in the Explorer panel makes siblings", async ({
    page,
  }) => {
    await openEditor(page);
    await openExplorerPanel(page);
    // The panel shows the open board chosen; New goes into its folder, here Unfiled.
    expect(await newFolderFromToolbar(page, "projevt B")).toBe("in Unfiled");
    expect(await newFolderFromToolbar(page, "Project C")).toBe("in Unfiled");
    await expect
      .poll(() => treeOutline(page))
      .toEqual(["Unfiled", "  [Project C]", "  [projevt B]", "  Untitled sketch"]);
  });
});

test.describe("TREE-1: what is inside what reads at a glance", () => {
  test("a click chooses a folder and never folds it; the chevron folds, and a double-click", async ({
    page,
  }, testInfo) => {
    await startAtHome(page);
    await createFolder(page, "project", "Unfiled", "Drawings");
    await createFolder(page, "folder", "Drawings", "Old");
    const drawings = treeRow(page, "folder", "Drawings");

    // A click on an open folder chooses it and leaves it open.
    await press(page, drawings.getByTestId("tree-toggle"));
    await expect(drawings).toHaveAttribute("aria-selected", "true");
    await expect(drawings).toHaveAttribute("aria-expanded", "true");
    await expect(treeRow(page, "folder", "Old")).toBeVisible();

    // The chevron folds and unfolds, and leaves the choice alone.
    await press(page, treeRow(page, "project", "Unfiled").getByTestId("tree-fold"));
    await expect(drawings).toHaveCount(0);
    await press(page, treeRow(page, "project", "Unfiled").getByTestId("tree-fold"));
    await press(page, drawings.getByTestId("tree-fold"));
    await expect(drawings).toHaveAttribute("aria-expanded", "false");
    await expect(drawings).toHaveAttribute("aria-selected", "true");
    await expect(treeRow(page, "folder", "Old")).toHaveCount(0);

    // A click on a folded folder opens it.
    await press(page, drawings.getByTestId("tree-toggle"));
    await expect(drawings).toHaveAttribute("aria-expanded", "true");
    await expect(treeRow(page, "folder", "Old")).toBeVisible();

    if (isTouch(testInfo.project.name)) return;
    // A double-click folds an open folder; on a folded one its first click has opened it.
    await drawings.getByTestId("tree-toggle").dblclick();
    await expect(drawings).toHaveAttribute("aria-expanded", "false");
    await drawings.getByTestId("tree-toggle").dblclick();
    await expect(drawings).toHaveAttribute("aria-expanded", "true");
  });

  test("an empty folder has no chevron; guides show the levels; a board beside it is drawn at its level", async ({
    page,
  }) => {
    await startAtHome(page);
    // The tree Shubham had on staging: a board in "projevt B", beside the empty "Project C".
    await createFolder(page, "project", "Unfiled", "projevt B");
    await createFolder(page, "folder", "projevt B", "Project C");
    await createFolder(page, "folder", "projevt B", "Full");
    await createFolder(page, "folder", "Full", "Inner");
    const projectC = treeRow(page, "folder", "Project C");
    const full = treeRow(page, "folder", "Full");

    // Empty: no chevron, nothing to unfold, drawn shut; a folder with something in it has one.
    await expect(projectC.getByTestId("tree-fold")).toHaveCount(0);
    await expect(projectC).not.toHaveAttribute("aria-expanded");
    await expect(projectC).toHaveAttribute("data-empty", "true");
    await expect(full.getByTestId("tree-fold")).toHaveCount(1);
    await expect(full).toHaveAttribute("aria-expanded", "true");

    // Rows at one level line up; one level in is a full step further right.
    const inner = treeRow(page, "folder", "Inner");
    expect(Math.abs((await mainLeft(full)) - (await mainLeft(projectC)))).toBeLessThan(1);
    expect((await mainLeft(inner)) - (await mainLeft(projectC))).toBeGreaterThanOrEqual(20);

    // Each row has a guide line per level it is inside, under the chevrons of its places.
    const unfiled = treeRow(page, "project", "Unfiled");
    const projevtB = treeRow(page, "folder", "projevt B");
    const lines = await guideLines(inner);
    expect(lines).toHaveLength(3);
    const chevrons = [
      await chevronMiddle(unfiled),
      await chevronMiddle(projevtB),
      await chevronMiddle(full),
    ];
    for (const [level, line] of lines.entries()) {
      expect(Math.abs(line - (chevrons[level] ?? 0))).toBeLessThan(1.5);
    }
    expect(await guideLines(projectC)).toHaveLength(2);
  });
});

test.describe("TREE-9: the open space under the tree", () => {
  test("a folder dropped on the empty space goes to the top of its project; what moved is chosen and marked", async ({
    page,
  }, testInfo) => {
    const touch = isTouch(testInfo.project.name);
    const forbidden = touch ? await touchOnly(page) : null;
    await startAtHome(page);
    await createFolder(page, "project", "Unfiled", "projevt B");
    await createFolder(page, "folder", "projevt B", "Project C");
    await expect
      .poll(() => treeOutline(page))
      .toEqual(["Unfiled", "  [projevt B]", "    [Project C]", "  Untitled sketch"]);

    const hand = dragHand(page, touch);
    await hand.start(treeRow(page, "folder", "Project C"));
    await hand.to(await pointOn(page.getByTestId("tree-tail")));
    await expect(dragGhost(page).getByTestId("tree-drag-hint")).toHaveText("To Unfiled");
    await expect(page.getByTestId("tree-tail")).toHaveAttribute("data-drop", "into");
    // The project it goes to is drawn as the target, with what is in it.
    await expect(treeRow(page, "project", "Unfiled")).toHaveAttribute("data-drop", "into");
    await hand.drop();

    await expect
      .poll(() => treeOutline(page))
      .toEqual(["Unfiled", "  [Project C]", "  [projevt B]", "  Untitled sketch"]);
    const moved = treeRow(page, "folder", "Project C");
    await expect(moved).toHaveAttribute("aria-selected", "true");
    await expect(moved).toHaveAttribute("data-flash", "true");
    await expect(page.getByTestId("notice").last()).toContainText("Moved “Project C” to Unfiled.");
    if (forbidden) expect((await forbidden()).keys).toEqual([]);
  });

  test("a folder let go over its own row stays where it is, without a complaint", async ({
    page,
  }, testInfo) => {
    const touch = isTouch(testInfo.project.name);
    await startAtHome(page);
    await createFolder(page, "project", "Unfiled", "Area 1");
    const before = await treeOutline(page);
    const area = treeRow(page, "folder", "Area 1");
    const hand = dragHand(page, touch);
    await hand.start(area);
    // Off the row and back onto it, as a hand that changed its mind.
    await hand.to(await pointOn(treeRow(page, "board", "Untitled sketch")));
    await hand.to(await pointOn(area));
    await expect(dragGhost(page)).toHaveAttribute("data-state", "here");
    await expect(dragGhost(page).getByTestId("tree-drag-hint")).toHaveText("In Unfiled");
    await hand.drop();
    await expect(dragGhost(page)).toHaveCount(0);
    expect(await treeOutline(page)).toEqual(before);
    await expect(page.getByTestId("notice").filter({ hasText: "Nothing was moved" })).toHaveCount(
      0,
    );
  });

  test("a click on the empty space chooses nothing; New then goes to Unfiled", async ({ page }) => {
    await startAtHome(page);
    await createFolder(page, "project", "Unfiled", "Area 1");
    await press(page, treeRow(page, "folder", "Area 1").getByTestId("tree-toggle"));
    await expect(treeRow(page, "folder", "Area 1")).toHaveAttribute("aria-selected", "true");
    await press(page, page.getByTestId("tree-tail"));
    await expect(page.locator('[role=treeitem][aria-selected="true"]')).toHaveCount(0);
    expect(await newFolderFromToolbar(page, "Area 2")).toBe("in Unfiled");
  });
});

test.describe("TREE-7: right-click as on a desktop", () => {
  test("the empty space offers New; a row's menu opens where the pointer is", async ({
    page,
  }, testInfo) => {
    test.skip(isTouch(testInfo.project.name), "A right-click is a mouse's");
    await startAtHome(page);
    await createFolder(page, "project", "Unfiled", "Area 1");

    await page.getByTestId("tree-tail").click({ button: "right", position: { x: 40, y: 20 } });
    const tailMenu = page.getByTestId("tree-tail-menu");
    await expect(tailMenu).toBeVisible();
    await expect(tailMenu.getByTestId("menu-new-project")).toHaveText(/New project/);
    await expect(tailMenu.getByTestId("menu-new-board")).toHaveText(/New board in Unfiled/);
    await tailMenu.getByTestId("menu-new-folder").click();
    await expect(page.getByTestId("new-folder-hint")).toHaveText("in Unfiled");
    await keepInlineName(page, newItemField(page), "Area 2");
    await expect(treeRow(page, "folder", "Area 2")).toBeVisible();

    const row = treeRow(page, "folder", "Area 1");
    const box = await row.boundingBox();
    if (!box) throw new Error("The row is not on screen");
    const at = { x: box.x + 60, y: box.y + box.height / 2 };
    await page.mouse.click(at.x, at.y, { button: "right" });
    const menu = page.getByTestId("tree-menu");
    await expect(menu).toBeVisible();
    const placed = await menu.boundingBox();
    if (!placed) throw new Error("The menu is not on screen");
    // Its top left corner is at the pointer (a few pixels below, as for a button).
    expect(Math.abs(placed.x - at.x)).toBeLessThan(2);
    expect(placed.y - at.y).toBeGreaterThanOrEqual(0);
    expect(placed.y - at.y).toBeLessThan(10);
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
  });
});
