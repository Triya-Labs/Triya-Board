import {
  boardPath,
  drawShape,
  elementTypes,
  openEditor,
  openMainMenu,
  quickSketchByShortcut,
  waitForCanvas,
  waitForCanvasOnScreen,
} from "./canvas.ts";
import { expect, press, test } from "./fixtures.ts";
import { gotoHome } from "./home.ts";
import { minTarget } from "./touchAudit.ts";

test.describe("HOME-3: the very first launch opens a blank canvas", () => {
  test("first launch lands on a blank canvas, not an empty home", async ({ page }) => {
    await page.goto("/");
    await waitForCanvas(page);

    await expect(page).toHaveURL(/\/b\/[\w-]+$/);
    await expect(page.getByTestId("home")).toHaveCount(0);
    expect(await elementTypes(page)).toEqual([]);
    await expect(page.getByTestId("board-title")).toHaveText("Untitled sketch");
    // It can be drawn on at once.
    await drawShape(page, "rectangle");
    expect(await elementTypes(page)).toEqual(["rectangle"]);
  });

  test("the blank canvas does not wait for storage, and what is drawn before storage opens is kept", async ({
    page,
  }) => {
    // Hold the storage layer back, as a slow connection would.
    let releaseStorage: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      releaseStorage = resolve;
    });
    await page.route(/\/assets\/storageRuntime-[\w-]+\.js$/, async (route) => {
      await held;
      await route.continue();
    });

    await page.goto("/");
    await waitForCanvasOnScreen(page);
    await drawShape(page, "rectangle");
    // Nothing is stored yet: the board is not open, and nothing has been saved.
    await expect(page.getByTestId("editor")).not.toHaveAttribute("data-role");
    await expect(page.getByTestId("save-status")).toHaveAttribute("data-save-count", "0");

    releaseStorage();
    await expect(page.getByTestId("save-status")).toHaveAttribute("data-save-count", "1");
    await expect(page.getByTestId("save-status")).toHaveAttribute("data-state", "saved");

    const board = boardPath(page);
    await page.reload();
    await waitForCanvas(page);
    expect(boardPath(page)).toBe(board);
    expect(await elementTypes(page)).toEqual(["rectangle"]);
  });

  test("from the second launch on, the start screen is the home, with that board under Unfiled", async ({
    page,
  }) => {
    await openEditor(page);
    const first = boardPath(page);

    // The Explorer is in the left pane; on an upright iPad that is a drawer, opened here.
    await gotoHome(page);
    await expect(page.locator('[data-testid="tree-project"][data-name="Unfiled"]')).toBeVisible();
    const links = page.getByTestId("board-link");
    await expect(links).toHaveCount(1);
    await expect(links).toContainText("Untitled sketch");

    await press(page, links.first());
    await waitForCanvas(page);
    expect(boardPath(page)).toBe(first);
  });

  test("the back button on the first board does not bounce back to it", async ({ page }) => {
    await page.goto("about:blank");
    await page.goto("/");
    await waitForCanvas(page);
    // The first launch replaced `/` in the history instead of adding to it.
    await page.goBack();
    await expect(page).toHaveURL("about:blank");
  });
});

test.describe("HOME-2: Quick sketch opens a blank board at once, saved to Unfiled", () => {
  test("from the home screen", async ({ page }) => {
    await openEditor(page);
    const first = boardPath(page);
    await drawShape(page, "rectangle");
    await press(page, page.getByTestId("board-home"));

    await press(page, page.getByTestId("quick-sketch"));
    await waitForCanvas(page);

    const second = boardPath(page);
    expect(second).not.toBe(first);
    expect(await elementTypes(page)).toEqual([]);

    // Both boards are listed under Unfiled, the new one first.
    await press(page, page.getByTestId("board-home"));
    const links = page.getByTestId("board-link");
    await expect(links).toHaveCount(2);
    expect(await links.first().getAttribute("href")).toBe(second);
    expect(await links.nth(1).getAttribute("href")).toBe(first);
  });

  test("by keyboard shortcut, from the home screen and from a board", async ({ page }) => {
    await openEditor(page);
    const first = boardPath(page);
    await gotoHome(page);
    await expect(page.getByTestId("quick-sketch")).toHaveAttribute("aria-keyshortcuts", "Alt+N");

    await page.keyboard.press("Alt+KeyN");
    await waitForCanvas(page);
    const second = boardPath(page);
    expect(second).not.toBe(first);
    expect(await elementTypes(page)).toEqual([]);

    // From inside a board, with the canvas holding the keyboard.
    await drawShape(page, "ellipse");
    await quickSketchByShortcut(page);
    const third = boardPath(page);
    expect(await elementTypes(page)).toEqual([]);

    await page.goto("/");
    await expect(page.getByTestId("board-link")).toHaveCount(3);
    // The board that was left in a hurry kept its drawing.
    await openEditor(page, second);
    expect(await elementTypes(page)).toEqual(["ellipse"]);
    expect(third).not.toBe(first);
  });

  test("from the canvas menu, which works without a keyboard", async ({ page }) => {
    await openEditor(page);
    const first = boardPath(page);
    await openMainMenu(page);
    await press(page, page.getByTestId("menu-quick-sketch"));
    await expect(page).not.toHaveURL(new RegExp(`${first}$`));
    await waitForCanvas(page);
    expect(await elementTypes(page)).toEqual([]);
  });

  test("the home screen's controls are comfortable touch targets", async ({ page }) => {
    // 44 px by touch, 36 px with a mouse (UI-3, DECISIONS D-050).
    const target = await minTarget(page);
    await openEditor(page);
    await page.goto("/");
    for (const control of [page.getByTestId("quick-sketch"), page.getByTestId("board-link")]) {
      const box = await control.first().boundingBox();
      expect(box?.height).toBeGreaterThanOrEqual(target);
      expect(box?.width).toBeGreaterThanOrEqual(target);
    }
  });
});
