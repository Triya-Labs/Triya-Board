import {
  andWaitForSave,
  chooseStyle,
  drawShape,
  elementValues,
  interactiveCanvas,
  openEditor,
  openMainMenu,
  quickSketchByShortcut,
  selectTool,
  styleShown,
  waitForCanvas,
} from "./canvas.ts";
import { expect, press, test } from "./fixtures.ts";
import { minTarget } from "./touchAudit.ts";

const NUNITO = 6;
const EXCALIFONT = 5;

test.describe("CAN-2: clean by default, hand-drawn one click away, last style remembered", () => {
  test("a new board draws clean: no roughness and the clean font", async ({ page }) => {
    await openEditor(page);
    await expect(styleShown(page)).toHaveText("Clean");

    await drawShape(page, "rectangle", { x: 0.5, y: 0.2 }, { x: 0.7, y: 0.35 });
    await selectTool(page, "text");
    const box = await interactiveCanvas(page).boundingBox();
    if (!box) throw new Error("The canvas is not visible");
    await page.mouse.click(box.x + box.width * 0.55, box.y + box.height * 0.6);
    await page.keyboard.type("Clean");
    await page.keyboard.press("Escape");

    expect(await elementValues(page, "roughness")).toEqual([0, 0]);
    expect((await elementValues(page, "fontFamily"))[1]).toBe(NUNITO);
  });

  test("one click switches new shapes to hand-drawn, and back; drawn shapes keep their style", async ({
    page,
  }) => {
    await openEditor(page);
    const toggle = page.getByTestId("style-toggle");
    await drawShape(page, "rectangle", { x: 0.5, y: 0.2 }, { x: 0.65, y: 0.32 });

    await chooseStyle(page, "hand-drawn");
    await expect(styleShown(page)).toHaveText("Hand-drawn");
    await expect(toggle.getByRole("radio", { name: "Hand-drawn" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await drawShape(page, "rectangle", { x: 0.7, y: 0.2 }, { x: 0.85, y: 0.32 });
    await selectTool(page, "text");
    const box = await interactiveCanvas(page).boundingBox();
    if (!box) throw new Error("The canvas is not visible");
    await page.mouse.click(box.x + box.width * 0.55, box.y + box.height * 0.6);
    await page.keyboard.type("Sketchy");
    await page.keyboard.press("Escape");

    await chooseStyle(page, "clean");
    await expect(styleShown(page)).toHaveText("Clean");
    await expect(toggle.getByRole("radio", { name: "Hand-drawn" })).toHaveAttribute(
      "aria-checked",
      "false",
    );
    await drawShape(page, "ellipse", { x: 0.5, y: 0.7 }, { x: 0.65, y: 0.8 });

    expect(await elementValues(page, "roughness")).toEqual([0, 1, 1, 0]);
    expect((await elementValues(page, "fontFamily"))[2]).toBe(EXCALIFONT);
  });

  test("a new board starts in the style used last, and a board keeps its own", async ({ page }) => {
    await openEditor(page);
    await andWaitForSave(page, async () => {
      await chooseStyle(page, "hand-drawn");
      await drawShape(page, "rectangle");
    });
    expect(await elementValues(page, "roughness")).toEqual([1]);

    // A new board, by Quick sketch: it starts hand-drawn.
    await quickSketchByShortcut(page);
    await expect(styleShown(page)).toHaveText("Hand-drawn");
    await andWaitForSave(page, () => drawShape(page, "ellipse"));
    expect(await elementValues(page, "roughness")).toEqual([1]);

    // After a reload the board is still hand-drawn.
    await page.reload();
    await waitForCanvas(page);
    await expect(styleShown(page)).toHaveText("Hand-drawn");
    await drawShape(page, "diamond", { x: 0.5, y: 0.7 }, { x: 0.65, y: 0.85 });
    expect(await elementValues(page, "roughness")).toEqual([1, 1]);
  });

  test("the style set in Excalidraw's own panel counts as the last style too", async ({ page }) => {
    await openEditor(page);
    await selectTool(page, "rectangle");
    // "Sloppiness" in the properties panel: the middle option is the hand-drawn look.
    await andWaitForSave(page, async () => {
      await press(page, page.locator('label:has(input[name="sloppiness"])').nth(1));
      await drawShape(page, "rectangle");
    });
    await expect(styleShown(page)).toHaveText("Hand-drawn");

    await quickSketchByShortcut(page);
    await expect(styleShown(page)).toHaveText("Hand-drawn");
    await drawShape(page, "ellipse");
    expect(await elementValues(page, "roughness")).toEqual([1]);
  });

  test("the toggle is a comfortable touch target and is in the canvas menu as well", async ({
    page,
  }) => {
    // 44 px by touch, 36 px with a mouse (UI-3, DECISIONS D-050).
    const target = await minTarget(page);
    await openEditor(page);
    const controls = [
      ["clean", page.getByTestId("style-toggle").locator('[data-value="clean"]')],
      ["hand-drawn", page.getByTestId("style-toggle").locator('[data-value="hand-drawn"]')],
      ["board-home", page.getByTestId("board-home")],
      ["board-title", page.getByTestId("board-title")],
    ] as const;
    for (const [id, control] of controls) {
      const box = await control.boundingBox();
      expect(box?.height, id).toBeGreaterThanOrEqual(target);
      expect(box?.width, id).toBeGreaterThanOrEqual(target);
    }

    await openMainMenu(page);
    await expect(page.getByTestId("menu-toggle-style")).toHaveText("Hand-drawn style");
    await press(page, page.getByTestId("menu-toggle-style"));
    await expect(styleShown(page)).toHaveText("Hand-drawn");
    await drawShape(page, "rectangle");
    expect(await elementValues(page, "roughness")).toEqual([1]);
  });
});
