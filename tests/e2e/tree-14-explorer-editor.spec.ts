import type { Page } from "@playwright/test";
import {
  andWaitForSave,
  boardPath,
  drawShape,
  elementTypes,
  interactiveCanvas,
  openEditor,
  openMainMenu,
  selectTool,
  typeText,
  waitForCanvas,
} from "./canvas.ts";
import {
  currentRow,
  explorerPanel,
  openExplorerPanel,
  openFromPanel,
  panelRow,
  quickOpen,
  quickOpenOptions,
} from "./editorExplorer.ts";
import { expect, press, test } from "./fixtures.ts";
import {
  createBoard,
  createFolder,
  createProject,
  gotoHome,
  keepInlineName,
  newItemField,
  startAtHome,
} from "./home.ts";

/*
 * TREE-14 (REDESIGN.md §4.2, phase 21): the Explorer opens beside the canvas, boards open from
 * it without going Home, the breadcrumb shows the board's place in it, and Ctrl+P (or the
 * panel's search, by touch) jumps to any board.
 */

/**
 * A project "Pump Station" (numbers PS-001 …) with a folder "Drawings" holding two boards,
 * "PS-001 Inlet manifold" and "PS-002 Outlet header". Leaves the page on the second.
 */
const INLET = "PS-001 Inlet manifold";
const OUTLET = "PS-002 Outlet header";

async function pumpStation(page: Page): Promise<{ inlet: string; outlet: string }> {
  await startAtHome(page);
  await createProject(page, { name: "Pump Station", prefix: "PS-" });
  await createFolder(page, "project", "Pump Station", "Drawings");
  const inlet = await createBoard(page, "folder", "Drawings", { title: "Inlet manifold" });
  await gotoHome(page);
  const outlet = await createBoard(page, "folder", "Drawings", { title: "Outlet header" });
  return { inlet, outlet };
}

test.describe("TREE-14: the Explorer in the editor", () => {
  test("a board opened from the panel saves the one before; the panel stays, on the new board", async ({
    page,
  }) => {
    await openEditor(page);
    const sketch = boardPath(page);
    await openExplorerPanel(page);
    await expect.poll(() => currentRow(page)).toBe("Untitled sketch");

    // "New board" starts next to the open board: in Unfiled, the board opens, the panel stays.
    await press(page, explorerPanel(page).getByTestId("explorer-new-board"));
    await expect(explorerPanel(page).getByTestId("tree-new")).toContainText("in Unfiled");
    await keepInlineName(page, newItemField(page), "Pump room");
    await expect.poll(() => page.url()).not.toContain(sketch);
    await waitForCanvas(page);
    const pumpRoom = boardPath(page);
    await expect(explorerPanel(page)).toBeVisible();
    await expect.poll(() => currentRow(page)).toBe("Pump room");

    // A stroke, and at once another board: nothing waits for the autosave first.
    // Right of the panel and of Excalidraw's shape properties beside it, also on an upright iPad.
    await drawShape(page, "rectangle", { x: 0.66, y: 0.5 }, { x: 0.86, y: 0.65 });
    expect(await elementTypes(page)).toEqual(["rectangle"]);
    expect(await openFromPanel(page, "Untitled sketch")).toBe(sketch);
    await expect(explorerPanel(page)).toBeVisible();
    await expect.poll(() => currentRow(page)).toBe("Untitled sketch");
    expect(await elementTypes(page)).toEqual([]);

    // Back on the first board, read from storage: the stroke is there.
    expect(await openFromPanel(page, "Pump room")).toBe(pumpRoom);
    await expect.poll(() => elementTypes(page)).toEqual(["rectangle"]);
    await expect.poll(() => currentRow(page)).toBe("Pump room");
  });

  test("New board in the panel goes into the open board's folder", async ({ page }) => {
    await pumpStation(page);
    await openExplorerPanel(page);
    await expect.poll(() => currentRow(page)).toBe(OUTLET);
    await press(page, explorerPanel(page).getByTestId("explorer-new-board"));
    const field = explorerPanel(page).getByTestId("tree-new");
    await expect(field).toContainText("in Pump Station / Drawings");
    await expect(field.getByTestId("new-board-number")).toHaveText("PS-003");
    await keepInlineName(page, newItemField(page), "Wet well");
    await waitForCanvas(page);
    await expect.poll(() => currentRow(page)).toBe("PS-003 Wet well");
    await expect(page.getByTestId("board-number")).toHaveText("PS-003");
    await expect(panelRow(page, "board", "PS-003 Wet well")).toHaveAttribute("data-depth", "2");
  });

  test("a board open in another window opens read-only from the panel (STO-6)", async ({
    page,
    context,
  }) => {
    const { inlet } = await pumpStation(page);
    const other = await context.newPage();
    await openEditor(other, inlet);
    await expect(other.getByTestId("editor")).toHaveAttribute("data-role", "editor");

    await openExplorerPanel(page);
    expect(await openFromPanel(page, INLET)).toBe(inlet);
    await expect(page.getByTestId("editor")).toHaveAttribute("data-role", "viewer");
    await expect(page.getByTestId("save-status")).toHaveText("Read-only");
    await expect(page.getByTestId("take-over")).toBeVisible();
    // The other window keeps editing.
    await expect(other.getByTestId("editor")).toHaveAttribute("data-role", "editor");
  });

  test("the breadcrumb opens the panel on the board's folder", async ({ page }) => {
    // Wide enough for the breadcrumb beside the title (UI-5).
    await page.setViewportSize({ width: 1440, height: 900 });
    await pumpStation(page);
    await expect(explorerPanel(page)).toHaveCount(0);
    const crumb = page.getByTestId("board-project");
    await expect(crumb).toHaveText("Pump Station");
    await press(page, crumb);
    const folder = panelRow(page, "folder", "Drawings");
    await expect(folder).toBeVisible();
    await expect(folder).toHaveAttribute("aria-selected", "true");
    await expect(folder).toBeFocused();
    await expect.poll(() => currentRow(page)).toBe(OUTLET);
  });

  test("the panel is remembered open or closed on this device; Escape closes it", async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === "webkit-ipad", "Escape is a keyboard's");
    await openEditor(page);
    await openExplorerPanel(page);
    // The keyboard is on the open board's row.
    await expect(panelRow(page, "board", "Untitled sketch")).toBeFocused();

    await page.reload();
    await waitForCanvas(page);
    await expect(explorerPanel(page).getByTestId("explorer")).toBeVisible();
    await expect.poll(() => currentRow(page)).toBe("Untitled sketch");

    await panelRow(page, "board", "Untitled sketch").focus();
    await page.keyboard.press("Escape");
    await expect(explorerPanel(page)).toHaveCount(0);
    await expect(page.getByTestId("board-explorer")).toBeFocused();
    await expect(page.getByTestId("board-explorer")).toHaveAttribute("aria-pressed", "false");

    await page.reload();
    await waitForCanvas(page);
    await page.waitForTimeout(500);
    await expect(explorerPanel(page)).toHaveCount(0);
  });

  test("the menu opens and hides the panel; letters typed in the tree pick no drawing tool", async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === "webkit-ipad", "Typing is a keyboard's");
    await openEditor(page);
    await openMainMenu(page);
    await press(page, page.getByTestId("menu-explorer"));
    await expect(explorerPanel(page).getByTestId("explorer")).toBeVisible();

    // "r" on a row is the tree's type-ahead, not Excalidraw's rectangle.
    await panelRow(page, "board", "Untitled sketch").focus();
    await page.keyboard.press("r");
    await page.keyboard.press("4");
    await expect(page.locator('[data-testid="toolbar-selection"]')).toBeChecked();

    await openMainMenu(page);
    await expect(page.getByTestId("menu-explorer")).toHaveText(/Hide the Explorer/);
    await press(page, page.getByTestId("menu-explorer"));
    await expect(explorerPanel(page)).toHaveCount(0);
  });

  test("the panel is not part of the editor's first download (PERF-1)", async ({ page }) => {
    const fetched: string[] = [];
    page.on("request", (request) => fetched.push(new URL(request.url()).pathname));
    await openEditor(page);
    await page.waitForTimeout(500);
    expect(fetched.filter((path) => /ExplorerPanel/.test(path))).toEqual([]);
    await openExplorerPanel(page);
    expect(fetched.filter((path) => /ExplorerPanel/.test(path)).length).toBeGreaterThan(0);
  });
});

test.describe("TREE-14: quick open", () => {
  test("Ctrl+P, a number, Enter opens that board", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === "webkit-ipad", "By touch, the panel's search does it");
    const { inlet, outlet } = await pumpStation(page);
    expect(boardPath(page)).toBe(outlet);

    await page.keyboard.press("ControlOrMeta+p");
    await expect(quickOpen(page)).toBeVisible();
    await expect(page.getByTestId("quick-open-input")).toBeFocused();
    // Nothing typed: the boards opened before, without this one.
    await expect(quickOpenOptions(page).first()).toHaveAttribute("data-number", "PS-001");
    await expect(quickOpenOptions(page)).toHaveCount(2);
    await expect(quickOpen(page).locator(`[data-board="${outlet.slice(3)}"]`)).toHaveCount(0);

    await page.keyboard.type("PS-001");
    await expect(quickOpenOptions(page)).toHaveCount(1);
    await expect(quickOpenOptions(page).first().getByTestId("search-mark")).toHaveText("PS-001");
    await page.keyboard.press("Enter");
    await expect.poll(() => page.url()).toContain(inlet);
    await waitForCanvas(page);
    await expect(quickOpen(page)).toHaveCount(0);

    // Escape closes it, and Ctrl+P again opens it.
    await page.keyboard.press("ControlOrMeta+p");
    await expect(quickOpen(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(quickOpen(page)).toHaveCount(0);
  });

  test("words on the drawing find a board, marked as found on the drawing", async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === "webkit-ipad", "Typing on the canvas is a keyboard's");
    const { inlet } = await pumpStation(page);
    await andWaitForSave(page, () => typeText(page, "Flowmeter FT-204"));
    await openEditor(page, inlet);

    // Typed at once: what comes before the field is there is kept for it.
    await page.keyboard.press("ControlOrMeta+p");
    await page.keyboard.type("ft-204");
    await expect(page.getByTestId("quick-open-input")).toHaveValue("ft-204");
    await expect(quickOpenOptions(page)).toHaveCount(1);
    const found = quickOpenOptions(page).first();
    await expect(found).toContainText("Outlet header");
    await expect(found.getByTestId("quick-open-snippet")).toContainText("On the drawing:");
    await expect(found.getByTestId("quick-open-snippet").getByTestId("search-mark")).toHaveText(
      /ft-204/i,
    );
  });

  test("Ctrl+P does nothing while a text on the canvas is being typed", async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === "webkit-ipad", "Typing is a keyboard's");
    await openEditor(page);
    await selectTool(page, "text");
    const box = await interactiveCanvas(page).boundingBox();
    if (!box) throw new Error("No canvas");
    await page.mouse.click(box.x + box.width * 0.6, box.y + box.height * 0.5);
    await page.keyboard.type("Pump");
    await expect(page.locator(".excalidraw-wysiwyg")).toBeFocused();
    await page.keyboard.press("ControlOrMeta+p");
    await page.waitForTimeout(400);
    await expect(quickOpen(page)).toHaveCount(0);
  });

  test("by touch: the panel's search, a number, a tap on the board", async ({ page }) => {
    const { inlet } = await pumpStation(page);
    await openExplorerPanel(page);
    await press(page, explorerPanel(page).getByTestId("explorer-quick-open"));
    await expect(quickOpen(page)).toBeVisible();
    await page.getByTestId("quick-open-input").fill("ps-001");
    await expect(quickOpenOptions(page)).toHaveCount(1);
    await press(page, quickOpenOptions(page).first());
    await expect.poll(() => page.url()).toContain(inlet);
    await waitForCanvas(page);
    await expect(quickOpen(page)).toHaveCount(0);
    await expect.poll(() => currentRow(page)).toBe(INLET);
  });
});
