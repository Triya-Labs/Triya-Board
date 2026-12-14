import type { Locator, Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { boardPath, waitForCanvas } from "./canvas.ts";
import { press } from "./fixtures.ts";
import type { RowKind } from "./home.ts";

/**
 * Helpers for the Explorer beside the canvas and for quick open (TREE-14, Phase 21). They tap
 * on touch projects and click elsewhere, like the other tree helpers (home.ts).
 */

export function explorerPanel(page: Page): Locator {
  return page.getByTestId("editor-explorer");
}

/** Opens the Explorer from the document island's button and waits for its tree. */
export async function openExplorerPanel(page: Page): Promise<void> {
  await press(page, page.getByTestId("board-explorer"));
  await expect(explorerPanel(page).getByTestId("explorer")).toBeVisible();
  await expect(page.getByTestId("board-explorer")).toHaveAttribute("aria-pressed", "true");
  // The panel slides in from the left. WebKit can still be part-way through it well after its
  // 180 ms, when a measurement would find the panel a few pixels off the window's edge.
  await explorerPanel(page).evaluate((panel) =>
    Promise.all(panel.getAnimations().map((animation) => animation.finished)).then(() => undefined),
  );
}

/** A row of the panel's tree, by what it is and what it is called. */
export function panelRow(page: Page, kind: RowKind, name: string): Locator {
  return explorerPanel(page).locator(`[data-testid="tree-${kind}"][data-name="${name}"]`);
}

/** The board row the panel marks as open in the editor, by name. */
export async function currentRow(page: Page): Promise<string | null> {
  const rows = explorerPanel(page).locator('[data-testid="tree-board"][data-current]');
  if ((await rows.count()) !== 1) return null;
  return rows.getAttribute("data-name");
}

/**
 * Opens a board from the panel by its row and waits until it is on the canvas. Returns its
 * address.
 */
export async function openFromPanel(page: Page, name: string): Promise<string> {
  const before = page.url();
  await press(page, panelRow(page, "board", name).getByTestId("tree-link"));
  await expect.poll(() => page.url()).not.toBe(before);
  await waitForCanvas(page);
  return boardPath(page);
}

export function quickOpen(page: Page): Locator {
  return page.getByTestId("quick-open");
}

export function quickOpenOptions(page: Page): Locator {
  return quickOpen(page).getByTestId("quick-open-option");
}
