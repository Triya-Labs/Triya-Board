import type { Locator, Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { press } from "./fixtures.ts";
import { storedRows } from "./home.ts";

/**
 * Helpers for the dock (UI-11, Phase 15): Excalidraw's right-hand sidebar with the tabs Library,
 * Sheets (n), Revisions and Find. Every tab's panel stays mounted while the dock is open; only
 * the active one is visible.
 */

export type DockTab = "library" | "sheets" | "revisions" | "search";

/** The dock's own element, while it is open. */
export const dock = (page: Page): Locator => page.locator(".sidebar.triya-dock");

export const dockTab = (page: Page, tab: DockTab): Locator => page.getByTestId(`dock-tab-${tab}`);

/** The launcher: Excalidraw's sidebar button, named for the tab it opens. */
export const dockLauncher = (page: Page): Locator => page.locator(".default-sidebar-trigger");

/** Opens the dock on a tab, by the launcher and then the tab, and waits until it shows. */
export async function openDockTab(page: Page, tab: DockTab): Promise<void> {
  const trigger = dockTab(page, tab);
  if (!(await trigger.isVisible())) await press(page, dockLauncher(page));
  await expect(trigger).toBeVisible();
  if ((await trigger.getAttribute("data-state")) !== "active") await press(page, trigger);
  await expect(trigger).toHaveAttribute("data-state", "active");
}

/** Closes the dock with its close button. */
export async function closeDock(page: Page): Promise<void> {
  if ((await dock(page).count()) === 0) return;
  await press(page, dock(page).getByTestId("sidebar-close"));
  await expect(dock(page)).toHaveCount(0);
}

/** Pins the dock open beside the canvas, or unpins it. */
export async function pinDock(page: Page, pinned: boolean): Promise<void> {
  const pin = dock(page).locator(".sidebar__dock");
  await expect(pin).toBeVisible();
  const now = await dock(page).evaluate((element) => element.classList.contains("sidebar--docked"));
  if (now !== pinned) await press(page, pin);
  if (pinned) await expect(dock(page)).toHaveClass(/sidebar--docked/);
  else await expect(dock(page)).not.toHaveClass(/sidebar--docked/);
}

/** How the dock is shown, as the canvas says: closed, over the canvas, or beside it. */
export async function dockMode(page: Page): Promise<string> {
  return page.evaluate(() => window.__triyaCanvas?.dockMode() ?? "none");
}

/**
 * Waits until storage remembers the dock's tab and pin. The dock shows a change at once and
 * writes it a moment later, so a test that changes the dock and then reloads waits for this.
 */
export async function waitForStoredDock(
  page: Page,
  memory: { tab: DockTab; pinned: boolean },
): Promise<void> {
  await expect
    .poll(
      async () => (await storedRows(page, "settings")).find((row) => row.key === "dock")?.value,
      { message: "the dock's tab and pin are stored" },
    )
    .toEqual(memory);
}
