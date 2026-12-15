import { chooseFromPdfMenu, drawShape, openEditor } from "./canvas.ts";
import { closeDock } from "./dock.ts";
import { expect, press, test } from "./fixtures.ts";

/*
 * UI-6: the PDF menu at the top right, before Excalidraw's sidebar button, and the view group at
 * the right of the bottom row, before Excalidraw's help.
 */

test.describe("UI-6: the PDF menu and the view group", () => {
  test("the PDF menu sits before the sidebar button and does what today's actions do", async ({
    page,
  }) => {
    await openEditor(page);
    const button = page.getByTestId("pdf-menu");
    const pdf = await button.boundingBox();
    const sidebar = await page.locator(".default-sidebar-trigger").boundingBox();
    if (!pdf || !sidebar) throw new Error("Not on screen");
    const upright = await page.evaluate(
      () => window.matchMedia("(max-width: 900px) and (orientation: portrait)").matches,
    );
    if (!upright) {
      expect(pdf.x + pdf.width).toBeLessThanOrEqual(sidebar.x);
      expect(Math.abs(pdf.y - sidebar.y)).toBeLessThan(8);
    }

    await press(page, button);
    const list = page.getByTestId("pdf-menu-list");
    // On a blank board the two PDF actions say what they need, and Insert PDF is offered (UI-15).
    await expect(list.getByRole("menuitem")).toHaveText([
      /^Download draft PDF/,
      /^Issue revision…/,
      "Insert PDF…",
      // The dock's tabs (UI-11), the Sheets one with the board's count (UI-12).
      "Sheets (0)",
      "Revisions",
    ]);
    await expect(list.getByTestId("menu-pdf-insert-pdf")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(list).toHaveCount(0);
    await expect(button).toBeFocused();

    // On a drawn board without a sheet, each says what it needs, as the canvas menu's do.
    await drawShape(page, "rectangle");
    await chooseFromPdfMenu(page, "issue");
    await expect(page.getByTestId("no-sheet-dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await chooseFromPdfMenu(page, "download");
    await expect(page.getByTestId("casual-export-dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await chooseFromPdfMenu(page, "sheets");
    await expect(page.getByTestId("sheet-panel")).toBeVisible();
    // The dock lies over the top right, the PDF menu with it: closed first, as by a user.
    await closeDock(page);
    await chooseFromPdfMenu(page, "revisions");
    await expect(page.getByTestId("revision-panel")).toBeVisible();
    // One tab at a time: the sheet list is in the dock still, out of view (UI-11).
    await expect(page.getByTestId("sheet-panel")).toBeHidden();
  });

  test("the view group: style as Clean | Hand-drawn with its state named, then grid and snap", async ({
    page,
  }) => {
    await openEditor(page);
    const group = page.getByTestId("view-group");
    const help = await page.locator(".layer-ui__wrapper__footer-right").boundingBox();
    const box = await group.boundingBox();
    if (!help || !box) throw new Error("Not on screen");
    // At the right of the bottom row, before help.
    expect(box.x + box.width).toBeLessThanOrEqual(help.x);
    expect(help.x - (box.x + box.width)).toBeLessThan(40);

    const style = page.getByTestId("style-toggle");
    await expect(style.getByRole("radiogroup")).toHaveAccessibleName("Style");
    await expect(style.getByRole("radio")).toHaveText(["Clean", "Hand-drawn"]);
    // The chosen style is checked, and focus says what it does (D-113).
    const clean = style.getByRole("radio", { name: "Clean" });
    await expect(clean).toHaveAttribute("aria-checked", "true");
    await clean.focus();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    await expect(page.getByRole("tooltip")).toHaveText(/^Clean: crisp straight lines/);
    // Arrow keys choose, as in any radio group.
    await page.keyboard.press("ArrowRight");
    await expect(group).toHaveAttribute("data-style", "hand-drawn");

    await expect(group.getByRole("switch")).toHaveText(["Grid", "Snap"]);
    await press(page, page.getByTestId("toggle-grid"));
    await expect(page.getByTestId("toggle-grid")).toHaveAttribute("aria-checked", "true");
    await expect
      .poll(() => page.evaluate(() => window.__triyaCanvas?.getAppState().gridModeEnabled))
      .toBe(true);
  });

  test("each control of the view group says what it does when the mouse rests on it", async ({
    page,
  }) => {
    await openEditor(page);
    const tooltip = page.getByRole("tooltip");
    const hints = [
      [
        page.getByTestId("style-toggle").locator('[data-value="clean"]'),
        "Clean: crisp straight lines, sharp corners and a plain font for new shapes, and for any shapes selected now.",
      ],
      [
        page.getByTestId("style-toggle").locator('[data-value="hand-drawn"]'),
        "Hand-drawn: sketchy lines, rounded corners and a handwritten font for new shapes, and for any shapes selected now.",
      ],
      [
        page.getByTestId("toggle-grid"),
        "Grid: shows a grid that new shapes, moves and annotation ends land on.",
      ],
      [
        page.getByTestId("toggle-snap"),
        "Snap: shapes line up with the shapes nearby as you draw and move them. Line, arrow and annotation ends catch on corners, middles and centres.",
      ],
    ] as const;
    for (const [control, hint] of hints) {
      await control.hover();
      await expect(tooltip).toHaveText(hint);
      // Off the group: the tooltip goes.
      await page.mouse.move(5, 5);
      await expect(tooltip).toHaveCount(0);
    }
  });
});
