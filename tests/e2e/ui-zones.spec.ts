import { openEditor, openMainMenu } from "./canvas.ts";
import { expect, press, test } from "./fixtures.ts";
import { boxes, overlaps, VIEWPORTS } from "./ui.ts";

/*
 * UI-4 (REDESIGN.md §5.3): each part of the screen has one job, and nothing collides. Phase 13
 * starts the test with what it moved: toasts. Phases 14, 15 and 21 add each surface they fix.
 *
 * Every viewport runs on `chromium` (a mouse); the iPad ones also on `webkit-ipad` (a finger).
 */

/** Excalidraw's own surfaces, and the board's controls in its bottom row. */
const EXCALIDRAW = {
  toolbar: ".App-toolbar",
  "main menu": "[data-testid=main-menu-trigger]",
  "sidebar button": ".default-sidebar-trigger",
  "zoom and undo": ".layer-ui__wrapper__footer-left",
  help: ".layer-ui__wrapper__footer-right",
  "board bar": ".tb-board-bar",
  "annotation tools": "[data-testid=annotation-tools]",
};

const LONG_TITLE = "Ground floor general arrangement, north wing, with services and drainage";

test.describe("UI-4: no surface covers another", () => {
  for (const viewport of VIEWPORTS) {
    test(`a toast stays clear of the toolbar, the bottom row and the tools: ${viewport.name}`, async ({
      page,
    }, testInfo) => {
      test.skip(
        testInfo.project.name === "webkit-ipad" && !viewport.ipad,
        "Desktop sizes are checked with a mouse",
      );
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await openEditor(page);
      // A long title fills the bottom row as far as it goes (70 characters, audit B).
      await press(page, page.getByTestId("board-title"));
      await page.getByTestId("rename-input").fill(LONG_TITLE);
      await press(page, page.getByTestId("rename-save"));
      await expect(page.getByTestId("board-title")).toContainText("Ground floor");

      // "Fit a sheet" on an empty board raises a toast: the message that used to cover the
      // drawing toolbar (audit B).
      await openMainMenu(page);
      await press(page, page.getByTestId("menu-fit-sheet"));
      const toast = page.getByTestId("notice");
      await expect(toast).toBeVisible();
      await page.waitForTimeout(250);

      const toasts = await boxes(page, "toast", "[data-testid=notice]");
      expect(toasts).toHaveLength(1);
      const others = (
        await Promise.all(
          Object.entries(EXCALIDRAW).map(([name, selector]) => boxes(page, name, selector)),
        )
      ).flat();
      expect(others.map((box) => box.name.replace(/#\d+$/, ""))).toEqual(
        expect.arrayContaining(["toolbar", "main menu", "zoom and undo", "board bar"]),
      );
      expect(overlaps(toasts, others)).toEqual([]);

      // The toast sits in the lower half, centred, above the bottom row.
      const [box] = toasts;
      if (!box) throw new Error("No toast");
      expect(box.y).toBeGreaterThan(viewport.height / 2);
      expect(Math.abs(box.x + box.width / 2 - viewport.width / 2)).toBeLessThan(2);
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
    });
  }

  test("a toast is announced politely and goes by itself", async ({ page }) => {
    await openEditor(page);
    await openMainMenu(page);
    await press(page, page.getByTestId("menu-fit-sheet"));
    await expect(page.getByTestId("notice")).toHaveCount(1);
    await expect(page.getByTestId("notices")).toHaveAttribute("aria-live", "polite");
    await expect(page.getByTestId("notice").first()).toHaveAttribute("role", "status");
    // An info toast goes by itself (6 s).
    await expect(page.getByTestId("notice")).toHaveCount(0, { timeout: 9_000 });
  });
});
