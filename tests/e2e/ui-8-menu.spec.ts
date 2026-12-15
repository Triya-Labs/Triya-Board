import { openEditor, openMainMenu } from "./canvas.ts";
import { expect, test } from "./fixtures.ts";

/*
 * UI-8: the canvas menu: an icon on every item, groups Board, Insert, Output, View and Help with
 * Excalidraw's row height and shortcut column, the button named "Main menu", and no "Reset the
 * canvas".
 */

/** Triya Board's own items, by group, in order. */
const GROUPS = {
  Board: ["home", "quick-sketch", "explorer", "go-to-board", "rename-inline", "rename-board"],
  // "Sheets (n)" opens the dock's Sheets tab, where Add sheet and Fit to drawing are (UI-12).
  Insert: ["sheets", "insert-pdf"],
  Output: ["export-pdf", "issue-revision", "revisions"],
  View: ["toggle-style", "toggle-theme"],
  // Triya Board's help, Excalidraw's shortcuts for reference, then About (HELP-2).
  Help: ["help", "shortcuts", "about"],
};

test.describe("UI-8: the canvas menu", () => {
  test("the menu button is named Main menu", async ({ page }) => {
    await openEditor(page);
    await expect(page.getByTestId("main-menu-trigger")).toHaveAccessibleName("Main menu");
    await expect(page.getByRole("button", { name: "Main menu" })).toHaveCount(1);
  });

  test("every item has an icon and sits in its group, at one row height; Reset the canvas is gone", async ({
    page,
  }) => {
    await openEditor(page);
    await openMainMenu(page);
    const menu = page.getByTestId("dropdown-menu").first();
    const groups = menu.locator(".triya-menu-group");
    await expect(groups.locator(".dropdown-menu-group-title")).toHaveText(Object.keys(GROUPS));
    for (const [index, [title, ids]] of Object.entries(GROUPS).entries()) {
      const group = groups.nth(index);
      await expect(group.locator(".dropdown-menu-group-title")).toHaveText(title);
      const own = await group
        .locator(".triya-menu-item")
        .evaluateAll((items) => items.map((item) => item.getAttribute("data-testid")));
      // "Report bugs" is there, before About, only when the build has an address for it (PRV-3).
      const hasFeedback = (await menu.getByTestId("menu-feedback").count()) > 0;
      const expected =
        title === "Help" && hasFeedback ? [...ids.slice(0, -1), "feedback", "about"] : ids;
      expect(own, title).toEqual(expected.map((id) => `menu-${id}`));
      for (const id of ids) {
        await expect(menu.getByTestId(`menu-${id}`).locator("svg").first(), id).toBeVisible();
      }
    }
    // One row height for Triya Board's items and Excalidraw's own.
    const heights = await menu
      .locator(".dropdown-menu-item")
      .evaluateAll((items) => items.map((item) => Math.round(item.getBoundingClientRect().height)));
    expect(new Set(heights).size, `row heights ${heights.join(", ")}`).toBe(1);
    await expect(menu.getByText("Reset the canvas")).toHaveCount(0);
  });
});
