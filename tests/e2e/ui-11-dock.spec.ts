import type { Page } from "@playwright/test";
import { chooseFromMainMenu, drawShape, openEditor } from "./canvas.ts";
import type { DockTab } from "./dock.ts";
import { closeDock, dock, dockLauncher, dockMode, dockTab, openDockTab, pinDock } from "./dock.ts";
import { expect, press, test } from "./fixtures.ts";
import { storedRows } from "./home.ts";
import { addSelection, itemNames, libraryPanel, openLibrary, selectAll } from "./library.ts";
import { placeSheet, waitForStoredSheets } from "./sheets.ts";

/*
 * UI-11 (Phase 15, REDESIGN.md §5.3–5.4): one dock on the right with the tabs Library,
 * Sheets (n), Revisions and Find. One body is visible at a time, and only it can be reached by
 * keyboard; Escape closes the dock unless it is pinned, and focus goes back to where it was.
 * UI-13: the Library tab leads with the starter grid while My library is empty, and "Add
 * selection" needs a selection.
 */

const OWN_TABS = ["library", "sheets", "revisions"] as const;

/** The dock's own panel for a tab. */
const panel = (page: Page, tab: (typeof OWN_TABS)[number]) =>
  dock(page).locator(`[data-dock-panel="${tab}"]`);

/**
 * Only `tab`'s body shows, and pressing Tab from its trigger never lands in another tab's body.
 * Find is Excalidraw's own: its search field shows, and none of our panels.
 */
async function onlyShown(page: Page, tab: DockTab): Promise<void> {
  await expect(dockTab(page, tab)).toHaveAttribute("data-state", "active");
  for (const own of OWN_TABS) {
    if (own === tab) await expect(panel(page, own)).toBeVisible();
    else await expect(panel(page, own)).toBeHidden();
  }
  if (tab === "search") await expect(dock(page).locator("input").first()).toBeVisible();

  await dockTab(page, tab).focus();
  const visited: { inside: string | null; inHidden: boolean }[] = [];
  for (let step = 0; step < 12; step += 1) {
    await page.keyboard.press("Tab");
    visited.push(
      await page.evaluate(() => {
        const active = document.activeElement;
        const owner = active?.closest<HTMLElement>("[data-dock-panel]");
        return {
          inside: owner?.dataset.dockPanel ?? null,
          inHidden: owner ? owner.getAttribute("data-state") !== "active" : false,
        };
      }),
    );
  }
  expect(visited.filter((stop) => stop.inHidden)).toEqual([]);
  if (tab !== "search") expect(visited.some((stop) => stop.inside === tab)).toBe(true);
}

/** Selects the rectangles on the board and nothing else. */
async function selectRectangles(page: Page): Promise<void> {
  await page.evaluate(() => {
    const canvas = window.__triyaCanvas;
    if (!canvas) throw new Error("The canvas test hook is missing");
    canvas.selectElements(
      canvas
        .getElements()
        .filter((element) => element.type === "rectangle")
        .map((element) => element.id),
    );
  });
}

/** Cycles Sheets → Library → Revisions → Find, as audit B asked. */
async function cycle(page: Page): Promise<void> {
  // "Sheets (n)" in the canvas menu opens the dock on the Sheets tab.
  await chooseFromMainMenu(page, "sheets");
  await expect(dock(page)).toBeVisible();
  await onlyShown(page, "sheets");
  for (const tab of ["library", "revisions", "search"] as const) {
    await press(page, dockTab(page, tab));
    await onlyShown(page, tab);
  }
}

test.describe("UI-11: the dock shows one view at a time", () => {
  test("over the canvas: the cycle, then Escape closes it and focus goes back", async ({
    page,
  }, testInfo) => {
    if (testInfo.project.name !== "webkit-ipad") {
      // Too narrow to dock: Excalidraw lays the sidebar over the canvas, as on an iPad.
      await page.setViewportSize({ width: 1180, height: 820 });
    }
    await openEditor(page);
    await cycle(page);
    expect(await dockMode(page)).toBe("overlay");
    // Back to a tab of ours; Escape closes the dock.
    await press(page, dockTab(page, "sheets"));
    await page.keyboard.press("Escape");
    await expect(dock(page)).toHaveCount(0);

    // The launcher opens the tab shown last (Excalidraw's launcher is a checkbox, named by its
    // title).
    const launcher = page.locator("label:has(> .default-sidebar-trigger) input");
    await expect(launcher).toHaveAttribute("aria-label", "Open Sheets");

    // By keyboard from the PDF menu: opening moves focus into the tab, and closing it puts
    // focus back where it was.
    const pdfMenu = page.getByTestId("pdf-menu");
    await pdfMenu.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("menu-pdf-sheets")).toBeVisible();
    await page.getByTestId("menu-pdf-sheets").focus();
    await page.keyboard.press("Enter");
    await expect(dockTab(page, "sheets")).toHaveAttribute("data-state", "active");
    await expect(page.getByTestId("sheet-add")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(dock(page)).toHaveCount(0);
    await expect(pdfMenu).toBeFocused();
  });

  test("pinned beside a wide canvas: the cycle, and Escape leaves it open", async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === "webkit-ipad", "Docking is a desktop width");
    await page.setViewportSize({ width: 1440, height: 900 });
    await openEditor(page);
    const wide = (await page.locator(".layer-ui__wrapper").boundingBox())?.width ?? 0;
    await openDockTab(page, "library");
    await pinDock(page, true);
    expect(await dockMode(page)).toBe("docked");
    // The canvas narrows by the dock's width.
    await expect
      .poll(async () => (await page.locator(".layer-ui__wrapper").boundingBox())?.width ?? 0)
      .toBeLessThan(wide - 300);
    await closeDock(page);

    await cycle(page);
    await press(page, dockTab(page, "library"));
    await page.keyboard.press("Escape");
    await expect(dock(page)).toBeVisible();
    expect(await dockMode(page)).toBe("docked");

    // The pin and the tab are remembered: a reload opens the dock where it was. The device
    // stores them a moment after the press, so the reload waits for that write; reloading
    // before it lands reopens the dock on the tab stored before (Find).
    await expect
      .poll(
        async () => (await storedRows(page, "settings")).find((row) => row.key === "dock")?.value,
        { message: "the dock's tab and pin are stored" },
      )
      .toEqual({ tab: "library", pinned: true });
    await page.reload();
    await openEditor(page, new URL(page.url()).pathname);
    await press(page, dockLauncher(page));
    await expect(dockTab(page, "library")).toHaveAttribute("data-state", "active");
    await expect(dock(page)).toHaveClass(/sidebar--docked/);
  });

  test("pinned on a canvas too narrow to dock, it lies over the canvas and Escape closes it", async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === "webkit-ipad", "Pinning is checked with a mouse");
    await page.setViewportSize({ width: 1440, height: 900 });
    await openEditor(page);
    await openDockTab(page, "revisions");
    await pinDock(page, true);
    await page.setViewportSize({ width: 1024, height: 768 });
    await expect.poll(() => dockMode(page)).toBe("overlay");
    await page.keyboard.press("Escape");
    await expect(dock(page)).toHaveCount(0);
  });

  test("Escape closes a menu opened over the dock first, then the dock", async ({ page }) => {
    await page.setViewportSize({ width: 1180, height: 820 });
    await openEditor(page);
    await openDockTab(page, "sheets");
    await press(page, page.getByTestId("sheet-add"));
    await expect(page.getByTestId("paper-dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("paper-dialog")).toHaveCount(0);
    await expect(dock(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dock(page)).toHaveCount(0);
  });

  test("a tab keeps its scroll and the board keeps its selection when switching tabs", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1180, height: 820 });
    await openEditor(page);
    for (let index = 0; index < 4; index += 1) await placeSheet(page);
    await waitForStoredSheets(page, [
      "Sheet 1 — A3 landscape",
      "Sheet 2 — A3 landscape",
      "Sheet 3 — A3 landscape",
      "Sheet 4 — A3 landscape",
    ]);
    await drawShape(page, "rectangle", { x: 0.3, y: 0.4 }, { x: 0.4, y: 0.5 });
    await selectRectangles(page);

    await openLibrary(page);
    const scroller = panel(page, "library");
    const scrolled = await scroller.evaluate((element) => {
      element.scrollTop = 160;
      return element.scrollTop;
    });
    expect(scrolled).toBeGreaterThan(0);
    await press(page, dockTab(page, "sheets"));
    const sheetsScrolled = await panel(page, "sheets").evaluate((element) => {
      element.scrollTop = 120;
      return element.scrollTop;
    });
    await press(page, dockTab(page, "library"));
    expect(await scroller.evaluate((element) => element.scrollTop)).toBe(scrolled);
    await press(page, dockTab(page, "sheets"));
    expect(await panel(page, "sheets").evaluate((element) => element.scrollTop)).toBe(
      sheetsScrolled,
    );

    // The selection is still there: Library's "Add selection" can take it.
    await press(page, dockTab(page, "library"));
    await expect(page.getByTestId("library-add-selection")).toBeEnabled();
    await addSelection(page, "Untitled item");
  });
});

test.describe("UI-13: the Library tab", () => {
  test("starts with the starter grid while My library is empty, and Add selection needs a selection", async ({
    page,
  }) => {
    await openEditor(page);
    await openLibrary(page);
    const sections = await libraryPanel(page)
      .locator("section[aria-label]")
      .evaluateAll((sections) => sections.map((section) => section.getAttribute("aria-label")));
    expect(sections).toEqual(["Starter", "My library"]);
    await expect(page.getByTestId("library-add-selection")).toBeDisabled();
    await expect(page.getByTestId("library-add-hint")).toBeVisible();
    await closeDock(page);

    await drawShape(page, "rectangle", { x: 0.3, y: 0.4 }, { x: 0.4, y: 0.5 });
    await selectAll(page);
    await openLibrary(page);
    await expect(page.getByTestId("library-add-selection")).toBeEnabled();
    await addSelection(page, "Untitled item");
    expect(await itemNames(page, "mine")).toEqual(["Untitled item"]);
    // With something in My library, it leads.
    const after = await libraryPanel(page)
      .locator("section[aria-label]")
      .evaluateAll((sections) => sections.map((section) => section.getAttribute("aria-label")));
    expect(after).toEqual(["My library", "Starter"]);
  });
});
