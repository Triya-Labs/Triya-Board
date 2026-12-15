import type { Page } from "@playwright/test";
import { pickTool } from "./annotations.ts";
import { chooseFromMainMenu, drawShape, openEditor } from "./canvas.ts";
import { closeDock, dockMode, openDockTab, pinDock } from "./dock.ts";
import { openExplorerPanel } from "./editorExplorer.ts";
import { expect, press, test } from "./fixtures.ts";
import type { Box } from "./ui.ts";
import { boxes, overlaps, VIEWPORTS } from "./ui.ts";

/*
 * UI-4 (REDESIGN.md §5.3): each part of the screen has one job, and nothing collides. Phase 13
 * started the test with toasts; Phase 14 adds the top, bottom and rail zones: the document
 * island, the PDF menu, the bottom row (backup status and view group), the annotation rail, the
 * first-use cue and the instruction line. Phases 15 and 21 add the dock and the Explorer.
 *
 * Every viewport runs on `chromium` (a mouse); the iPad ones also on `webkit-ipad` (a finger).
 */

/** Excalidraw's own surfaces. */
const EXCALIDRAW = {
  toolbar: ".App-toolbar",
  hint: ".HintViewer",
  "main menu": "[data-testid=main-menu-trigger]",
  "sidebar button": ".default-sidebar-trigger",
  "zoom and undo": ".layer-ui__wrapper__footer-left",
};

/** Triya Board's own surfaces in the editor. */
const OWN = {
  "document island": "[data-testid=document-island]",
  "PDF menu": "[data-testid=pdf-menu]",
  "backup status": "[data-testid=backup-status]",
  "view group": "[data-testid=view-group]",
  // In the place of Excalidraw's own "?", which is hidden while it is there (HELP-2).
  help: "[data-testid=help-button]",
  "annotation rail": "[data-testid=annotation-tools]",
  "first-use cue": "[data-testid=first-use-cue]",
  "instruction line": "[data-testid=annotation-instruction]",
  toast: "[data-testid=notice]",
};

const LONG_TITLE = "Ground floor general arrangement, north wing, with services and drainage";

async function measure(page: Page, selectors: Record<string, string>): Promise<Box[]> {
  return (
    await Promise.all(
      Object.entries(selectors).map(([name, selector]) => boxes(page, name, selector)),
    )
  ).flat();
}

const names = (found: readonly Box[]) => found.map((box) => box.name.replace(/#\d+$/, ""));

/** Pairs of different own surfaces that overlap. */
function ownOverlaps(own: readonly Box[]): string[] {
  return own.flatMap((one, index) => overlaps([one], own.slice(index + 1)));
}

/** Every box lies inside the window. */
function outside(found: readonly Box[], width: number, height: number): string[] {
  return found
    .filter(
      (box) =>
        box.x < -0.5 ||
        box.y < -0.5 ||
        box.x + box.width > width + 0.5 ||
        box.y + box.height > height + 0.5,
    )
    .map((box) => `${box.name} runs off the window`);
}

/** Gives the open board a 70-character title (audit B) and waits until the island shows it. */
async function longTitle(page: Page): Promise<void> {
  await press(page, page.getByTestId("board-title"));
  await page.getByTestId("rename-input").fill(LONG_TITLE);
  await press(page, page.getByTestId("rename-save"));
  await expect(page.getByTestId("board-title")).toContainText("Ground floor");
  // The island fits itself after the title has changed.
  await page.waitForTimeout(250);
}

test.describe("UI-4: no surface covers another", () => {
  for (const viewport of VIEWPORTS) {
    test(`the top, bottom and rail zones stay apart, sidebar closed and open: ${viewport.name}`, async ({
      page,
    }, testInfo) => {
      test.skip(
        testInfo.project.name === "webkit-ipad" && !viewport.ipad,
        "Desktop sizes are checked with a mouse",
      );
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await openEditor(page);
      await longTitle(page);

      // A blank board: the cue is there, under the toolbar and its hint.
      await expect(page.getByTestId("first-use-cue")).toBeVisible();
      let own = await measure(page, OWN);
      let theirs = await measure(page, EXCALIDRAW);
      expect(names(own)).toEqual(
        expect.arrayContaining([
          "document island",
          "PDF menu",
          "backup status",
          "view group",
          "help",
          "annotation rail",
          "first-use cue",
        ]),
      );
      expect(names(theirs)).toEqual(
        expect.arrayContaining(["toolbar", "main menu", "zoom and undo"]),
      );
      expect(overlaps(own, theirs)).toEqual([]);
      expect(ownOverlaps(own)).toEqual([]);
      expect(outside(own, viewport.width, viewport.height)).toEqual([]);

      // An annotation tool: the instruction line above the bottom row, Excalidraw's tool hint.
      await pickTool(page, "dimension");
      await expect(page.getByTestId("annotation-instruction")).toBeVisible();
      own = await measure(page, OWN);
      theirs = await measure(page, EXCALIDRAW);
      expect(names(own)).toContain("instruction line");
      expect(overlaps(own, theirs)).toEqual([]);
      expect(ownOverlaps(own)).toEqual([]);
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("annotation-instruction")).toHaveCount(0);

      // The dock open over the right of the canvas, on every tab (Phase 15). Like Excalidraw's
      // own toolbar and help, what is on the right goes under it; the island, the backup status
      // and the cue do not, and the rail and the cue step aside.
      for (const tab of ["library", "sheets", "revisions", "search"] as const) {
        await openDockTab(page, tab);
        if (tab !== "search") expect(await dockMode(page), tab).toBe("overlay");
        const sidebar = page.locator(".sidebar");
        await expect(sidebar).toBeVisible();
        const panel = await boxes(page, "sidebar", ".sidebar");
        if ((await dockMode(page)) === "overlay") {
          await expect(page.getByTestId("first-use-cue")).toHaveCount(0);
          await expect(page.getByTestId("annotation-tools")).toHaveCount(0);
        } else {
          // Find docks by itself where it fits (Excalidraw's choice): nothing goes under it.
          expect(overlaps(await measure(page, OWN), panel), tab).toEqual([]);
        }
        const left = await measure(page, {
          "document island": OWN["document island"],
          "backup status": OWN["backup status"],
        });
        expect(overlaps(left, panel), tab).toEqual([]);
        expect(overlaps(left, await measure(page, EXCALIDRAW)), tab).toEqual([]);
      }
      await closeDock(page);

      // Pinned: beside the canvas where it fits, with the rail 12 px to its left. Where it
      // does not fit (every iPad), Excalidraw offers no pin and the dock stays over the canvas.
      await openDockTab(page, "sheets");
      if (viewport.width <= 1229) {
        await expect(page.locator(".sidebar.triya-dock .sidebar__dock")).toHaveCount(0);
        return;
      }
      await pinDock(page, true);
      await expect.poll(() => dockMode(page)).toBe("docked");
      await page.waitForTimeout(250);
      const pinnedPanel = await boxes(page, "dock", ".sidebar");
      const [dockBox] = pinnedPanel;
      if (!dockBox) throw new Error("No dock");
      own = await measure(page, OWN);
      expect(names(own)).toContain("annotation rail");
      expect(overlaps(own, pinnedPanel)).toEqual([]);
      expect(ownOverlaps(own)).toEqual([]);
      const [rail] = await boxes(page, "rail", OWN["annotation rail"]);
      if (!rail) throw new Error("No rail");
      expect(dockBox.x - (rail.x + rail.width)).toBeCloseTo(12, 0);
    });
  }

  test("with the library kept open beside the canvas, nothing covers anything", async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === "webkit-ipad", "Docking is a desktop width");
    await page.setViewportSize({ width: 1440, height: 900 });
    await openEditor(page);
    await longTitle(page);
    await press(page, page.locator(".default-sidebar-trigger"));
    await press(page, page.locator(".sidebar__dock"));
    // The canvas narrows: Excalidraw's toolbar moves left, and the island fits itself again.
    await expect
      .poll(async () => (await page.locator(".layer-ui__wrapper").boundingBox())?.width)
      .toBeLessThan(1200);
    await page.waitForTimeout(250);
    const own = await measure(page, OWN);
    const theirs = [
      ...(await measure(page, EXCALIDRAW)),
      ...(await boxes(page, "sidebar", ".sidebar")),
    ];
    expect(names(own)).toEqual(
      expect.arrayContaining(["document island", "PDF menu", "backup status", "view group"]),
    );
    expect(overlaps(own, theirs)).toEqual([]);
    expect(ownOverlaps(own)).toEqual([]);
    // The number is still whole.
    await expect(page.getByTestId("board-title")).toBeVisible();
  });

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
      await longTitle(page);

      // "Download draft PDF" on an empty board raises a toast, as "Fit a sheet" did before
      // Phase 15 disabled it there: the message that used to cover the drawing toolbar (audit B).
      await chooseFromMainMenu(page, "export-pdf");
      const toast = page.getByTestId("notice");
      await expect(toast).toBeVisible();
      await page.waitForTimeout(250);

      const toasts = await boxes(page, "toast", "[data-testid=notice]");
      expect(toasts).toHaveLength(1);
      const { toast: _toast, ...surfaces } = OWN;
      const others = [...(await measure(page, EXCALIDRAW)), ...(await measure(page, surfaces))];
      expect(names(others)).toEqual(
        expect.arrayContaining(["toolbar", "main menu", "zoom and undo", "document island"]),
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

  for (const viewport of VIEWPORTS) {
    test(`the Explorer beside the canvas covers nothing, and the menu and island stay reachable: ${viewport.name}`, async ({
      page,
    }, testInfo) => {
      test.skip(
        testInfo.project.name === "webkit-ipad" && !viewport.ipad,
        "Desktop sizes are checked with a mouse",
      );
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await openEditor(page);
      await longTitle(page);
      await openExplorerPanel(page);
      await page.waitForTimeout(250);

      const panel = await boxes(page, "Explorer", "[data-testid=editor-explorer]");
      expect(panel).toHaveLength(1);
      // The blank board's cue steps aside, as it does for the library.
      await expect(page.getByTestId("first-use-cue")).toBeHidden();
      let own = await measure(page, OWN);
      let theirs = await measure(page, EXCALIDRAW);
      expect(names(own)).toEqual(expect.arrayContaining(["document island", "view group"]));
      expect(overlaps(panel, own)).toEqual([]);
      expect(overlaps(panel, theirs)).toEqual([]);
      expect(ownOverlaps(own)).toEqual([]);
      expect(outside(panel, viewport.width, viewport.height)).toEqual([]);

      // Excalidraw's menu button and the island are on top where they are pressed.
      for (const testId of ["main-menu-trigger", "board-explorer", "board-title"]) {
        const reachable = await page.getByTestId(testId).evaluate((element) => {
          const box = element.getBoundingClientRect();
          const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
          return hit !== null && element.contains(hit);
        });
        expect(reachable, testId).toBe(true);
      }

      // A toast: centred on what the panel leaves, clear of the panel.
      await chooseFromMainMenu(page, "export-pdf");
      await expect(page.getByTestId("notice")).toBeVisible();
      await page.waitForTimeout(250);
      own = await measure(page, OWN);
      theirs = await measure(page, EXCALIDRAW);
      expect(names(own)).toContain("toast");
      expect(overlaps(panel, own)).toEqual([]);
      expect(overlaps(panel, theirs)).toEqual([]);
      expect(outside(own, viewport.width, viewport.height)).toEqual([]);

      // A shape selected: Excalidraw's shape properties stand beside the panel.
      await drawShape(page, "rectangle", { x: 0.7, y: 0.45 }, { x: 0.85, y: 0.6 });
      const properties = await boxes(page, "shape properties", ".App-menu__left");
      expect(properties).toHaveLength(1);
      expect(overlaps(panel, properties)).toEqual([]);
    });
  }

  test("a toast is announced politely and goes by itself", async ({ page }) => {
    await openEditor(page);
    await chooseFromMainMenu(page, "export-pdf");
    await expect(page.getByTestId("notice")).toHaveCount(1);
    await expect(page.getByTestId("notices")).toHaveAttribute("aria-live", "polite");
    await expect(page.getByTestId("notice").first()).toHaveAttribute("role", "status");
    // An info toast goes by itself (6 s).
    await expect(page.getByTestId("notice")).toHaveCount(0, { timeout: 9_000 });
  });
});
