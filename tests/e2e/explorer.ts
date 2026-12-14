import type { Locator, Page } from "@playwright/test";
import { expect } from "@playwright/test";
import type { RowKind } from "./home.ts";
import { treeRow } from "./home.ts";

/**
 * Helpers for the Explorer (REDESIGN.md §6): its keyboard, its selection and its toasts. The
 * tree's rows, menus and inline fields are in home.ts, which every tree spec shares.
 */

/** Presses Tab until `target` has the keyboard: how a keyboard user reaches a control. */
export async function tabTo(page: Page, target: Locator, most = 60): Promise<void> {
  for (let step = 0; step < most; step += 1) {
    if (await target.evaluate((element) => element === document.activeElement)) return;
    await page.keyboard.press("Tab");
  }
  throw new Error("Tab never reached the control");
}

/** The row that has the keyboard, as "kind:name". */
export async function focusedRow(page: Page): Promise<string> {
  return page.evaluate(() => {
    const row = document.activeElement?.closest<HTMLElement>("[role=treeitem]");
    if (!row) return "";
    return `${(row.dataset.testid ?? "").replace("tree-", "")}:${row.dataset.name ?? ""}`;
  });
}

/** Rows that are selected, top to bottom, by name. */
export async function selectedRows(page: Page): Promise<string[]> {
  return page
    .locator('[data-testid="project-tree"] [role=treeitem][aria-selected="true"]')
    .evaluateAll((rows) => rows.map((row) => (row as HTMLElement).dataset.name ?? ""));
}

/** Clicks a row with Ctrl (Cmd on a Mac) held: adds it to the selection. */
export async function ctrlClickRow(page: Page, kind: RowKind, name: string): Promise<void> {
  await treeRow(page, kind, name).click({ modifiers: ["ControlOrMeta"] });
}

/** The newest toast, and its Undo. */
export function toast(page: Page): Locator {
  return page.getByTestId("notice").last();
}

/** Presses the newest toast's Undo, by tap or click. */
export async function undoFromToast(
  page: Page,
  tap: (target: Locator) => Promise<void>,
): Promise<void> {
  const undo = toast(page).getByTestId("notice-action");
  await expect(undo).toHaveText("Undo");
  await tap(undo);
}
