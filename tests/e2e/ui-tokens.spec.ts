import {
  FIELD_HEIGHT_PX,
  MIN_POINTER_TARGET_PX,
  MIN_TOUCH_TARGET_PX,
} from "../../src/core/limits.ts";
import { openEditor } from "./canvas.ts";
import { expect, press, test } from "./fixtures.ts";
import { switchTheme } from "./ui.ts";

/*
 * UI-1, UI-3, UI-21: Triya Board's own controls in the editor take their look from Excalidraw's,
 * in both themes, and their size from the input.
 */
const look = (element: Element) => {
  const style = getComputedStyle(element);
  return {
    background: style.backgroundColor,
    shadow: style.boxShadow,
    radius: style.borderTopLeftRadius,
    font: style.fontFamily,
  };
};

test.describe("UI-1: one visual language with Excalidraw", () => {
  for (const theme of ["light", "dark"] as const) {
    test(`the rail, the document island and the view group match Excalidraw's islands and font, ${theme}`, async ({
      page,
    }) => {
      await openEditor(page);
      await switchTheme(page, theme);
      const island = await page.locator(".Island.App-toolbar").first().evaluate(look);
      const canvas = await page.locator(".excalidraw").first().evaluate(look);
      const rail = await page.getByTestId("annotation-tools").evaluate(look);
      const documentIsland = await page.getByTestId("document-island").evaluate(look);
      const viewGroup = await page.getByTestId("view-group").evaluate(look);
      const control = await page.getByTestId("board-title").evaluate(look);

      // The rail, the document island and the view group are islands of Excalidraw's own kind:
      // background, shadow, corners (UI-5, UI-6, UI-7).
      for (const [name, own] of [
        ["rail", rail],
        ["document island", documentIsland],
        ["view group", viewGroup],
      ] as const) {
        expect(own.background, name).toBe(island.background);
        expect(own.shadow, name).toBe(island.shadow);
        expect(own.radius, name).toBe(island.radius);
      }
      // The island's controls have Excalidraw's corners and its UI font, Assistant. The island
      // sits over the canvas, outside Excalidraw's own element, so the font list after the
      // first family is the app's own.
      expect(control.radius).toBe(island.radius);
      expect(control.font.split(",")[0]).toBe(canvas.font.split(",")[0]);
      expect(control.font).toMatch(/^Assistant,/);
      // And the dark island really is Excalidraw's dark one.
      expect(island.background).toBe(theme === "dark" ? "rgb(35, 35, 41)" : "rgb(255, 255, 255)");
    });
  }

  test("a dialog uses the same font, corners of the panel size and the island colour", async ({
    page,
  }) => {
    await openEditor(page);
    await press(page, page.getByTestId("board-title"));
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    const style = await dialog.evaluate(look);
    const island = await page.locator(".Island.App-toolbar").first().evaluate(look);
    expect(style.font).toMatch(/^Assistant,/);
    expect(style.radius).toBe("12px");
    expect(style.background).toBe(island.background);
  });

  test("the Assistant font is served from the app itself", async ({ page }) => {
    const fonts: string[] = [];
    page.on("request", (request) => {
      if (request.url().includes("Assistant")) fonts.push(new URL(request.url()).origin);
    });
    await openEditor(page);
    await expect.poll(() => page.evaluate(() => document.fonts.check("16px Assistant"))).toBe(true);
    expect(fonts.length).toBeGreaterThan(0);
    for (const origin of fonts) expect(origin).toBe(new URL(page.url()).origin);
  });
});

test.describe("UI-3: control sizes follow the input", () => {
  test("36 px with a mouse, 40 px fields; 44 px for both by touch", async ({ page }) => {
    const touch = await page.evaluate(() => window.matchMedia("(pointer: coarse)").matches);
    const control = touch ? MIN_TOUCH_TARGET_PX : MIN_POINTER_TARGET_PX;
    const field = touch ? MIN_TOUCH_TARGET_PX : FIELD_HEIGHT_PX;
    await openEditor(page);

    for (const button of await page.getByTestId("annotation-tools").getByRole("button").all()) {
      expect((await button.boundingBox())?.height).toBe(control);
    }
    expect((await page.getByTestId("board-home").boundingBox())?.height).toBe(control);

    await press(page, page.getByTestId("board-title"));
    const dialog = page.getByRole("dialog");
    expect((await dialog.getByTestId("dialog-close").boundingBox())?.height).toBe(control);
    expect((await dialog.getByRole("textbox").first().boundingBox())?.height).toBe(field);
    for (const button of await dialog.locator(".tb-dialog__actions button").all()) {
      expect((await button.boundingBox())?.height).toBe(control);
    }
  });
});
