import type { Page } from "@playwright/test";
import { fromCentre, pickTool, placeBalloon } from "./annotations.ts";
import { openEditor } from "./canvas.ts";
import { expect, press, test } from "./fixtures.ts";

/*
 * UI-7: the annotation rail: Excalidraw's island look, one active tool at a time, tooltips with
 * name, shortcut and first step, an instruction line while a tool is active, and "Renumber
 * balloons" beside the rail with how many labels it changes.
 */

/** The tools of Excalidraw's toolbar that show as chosen. */
const activeExcalidrawTools = (page: Page) =>
  page
    .locator(".App-toolbar input[type=radio]:checked")
    .evaluateAll((inputs) =>
      inputs.map((input) => input.getAttribute("data-testid") ?? input.getAttribute("aria-label")),
    );

test.describe("UI-7: the annotation rail", () => {
  test("with an annotation tool on, no Excalidraw tool shows as active; Esc gives Excalidraw's back", async ({
    page,
  }) => {
    await openEditor(page);
    expect(await activeExcalidrawTools(page)).toEqual(["toolbar-selection"]);
    for (const kind of ["dimension", "leader", "revcloud", "balloon"] as const) {
      await pickTool(page, kind);
      expect(await activeExcalidrawTools(page), kind).toEqual([]);
      const line = page.getByTestId("annotation-instruction");
      await expect(line).toBeVisible();
      await expect(line).toContainText("Esc to cancel");
      if (kind === "dimension") await expect(line).toContainText("not to scale");
      await page.keyboard.press("Escape");
      await expect(page.getByTestId(`annotation-tool-${kind}`)).toHaveAttribute(
        "aria-pressed",
        "false",
      );
      await expect(line).toHaveCount(0);
      await expect.poll(() => activeExcalidrawTools(page)).toEqual(["toolbar-selection"]);
    }
  });

  test("each tool says its name, its shortcut and its first step", async ({ page }) => {
    await openEditor(page);
    const tool = page.getByTestId("annotation-tool-dimension");
    await expect(tool).toHaveAccessibleName("Dimension line");
    await expect(tool).toHaveAttribute("aria-keyshortcuts", "Shift+D");
    // Keyboard focus shows the tooltip; nothing is hover-only.
    await tool.focus();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    const tip = page.getByRole("tooltip");
    await expect(tip).toBeVisible();
    await expect(tip).toContainText("Dimension line");
    await expect(tip).toContainText("Drag from the first point to the second");
    await expect(tip).toContainText("Shift+D");
  });

  test("Renumber balloons is offered beside the rail while it is wanted, with how many change", async ({
    page,
  }) => {
    await openEditor(page);
    const renumber = page.getByTestId("renumber-balloons");
    await expect(renumber).toHaveCount(0);
    await pickTool(page, "balloon");
    await expect(renumber).toBeVisible();
    await expect(renumber).toBeDisabled();
    await page.keyboard.press("Escape");
    await expect(renumber).toHaveCount(0);

    for (const dx of [-150, 0, 150]) await placeBalloon(page, await fromCentre(page, dx, 0));
    // The new balloon is selected: the offer stays, and nothing needs renumbering.
    await expect(renumber).toBeVisible();
    await expect(page.getByTestId("renumber-count")).toHaveText("Numbers run 1, 2, 3");

    // Delete balloon 1: 2 and 3 would change.
    const first = await fromCentre(page, -150, 0);
    await page.evaluate(({ x, y }) => {
      const canvas = window.__triyaCanvas;
      if (!canvas) return;
      const one = canvas
        .getElements()
        .find(
          (element) =>
            element.type === "ellipse" &&
            Math.abs(element.x + element.width / 2 - x) < 30 &&
            Math.abs(element.y + element.height / 2 - y) < 30,
        );
      if (one) canvas.selectElements([one.id]);
    }, first);
    await page.keyboard.press("Delete");
    await pickTool(page, "balloon");
    await expect(page.getByTestId("renumber-count")).toHaveText("2 labels change");
    await expect(renumber).toBeEnabled();
    await press(page, renumber);
    await expect(page.getByTestId("renumber-count")).toHaveText("Numbers run 1, 2, 3");
  });
});
