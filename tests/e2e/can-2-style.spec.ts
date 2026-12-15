import type { Page } from "@playwright/test";
import {
  andWaitForSave,
  chooseStyle,
  drawShape,
  elementValues,
  interactiveCanvas,
  openEditor,
  openMainMenu,
  quickSketchByShortcut,
  selectNothing,
  selectTool,
  styleShown,
  typeText,
  waitForCanvas,
} from "./canvas.ts";
import { expect, press, test } from "./fixtures.ts";
import { undo } from "./sheets.ts";
import { minTarget } from "./touchAudit.ts";

/** The box, its label and the free text of the restyle test, as they lie in the drawing. */
async function texts(page: Page) {
  const [box, label, note] = await page.evaluate(() =>
    (window.__triyaCanvas?.getElements() ?? []).map(({ x, y, width, height }) => ({
      x,
      y,
      width,
      height,
    })),
  );
  if (!box || !label || !note) throw new Error("The box, its label and the note are not there");
  return { box, label, note };
}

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
    // A shape that is selected takes the style along (D-112); these are not.
    await selectNothing(page);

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
    await selectNothing(page);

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

  test("clean draws sharp corners and hand-drawn round ones", async ({ page }) => {
    await openEditor(page);
    await drawShape(page, "rectangle", { x: 0.5, y: 0.2 }, { x: 0.65, y: 0.32 });
    await selectNothing(page);
    await chooseStyle(page, "hand-drawn");
    await drawShape(page, "rectangle", { x: 0.7, y: 0.2 }, { x: 0.85, y: 0.32 });
    // Excalidraw's own numbers: no rounding for sharp corners, 3 for a rectangle's adaptive radius.
    expect(await elementValues(page, "roundness")).toEqual([null, { type: 3 }]);
  });

  test("switching with shapes selected gives them the style, text inside them too, as one undo step", async ({
    page,
  }) => {
    await openEditor(page);
    await drawShape(page, "rectangle", { x: 0.5, y: 0.2 }, { x: 0.75, y: 0.4 });
    const [boxId] = (await elementValues(page, "id")) as string[];
    if (!boxId) throw new Error("No box was drawn");
    // A label inside the box, and a free text beside it.
    await page.evaluate((id) => window.__triyaCanvas?.editText(id), boxId);
    await expect(page.locator("textarea.excalidraw-wysiwyg")).toBeFocused();
    await page.keyboard.type("Pump P-101 suction side");
    await page.keyboard.press("Escape");
    await typeText(page, "Check the flange rating", { x: 0.55, y: 0.7 });
    await expect.poll(async () => (await elementValues(page, "type")).length).toBe(3);
    const before = await texts(page);

    await page.evaluate(() => {
      const canvas = window.__triyaCanvas;
      canvas?.selectElements(canvas.getElements().map((element) => element.id));
    });
    await chooseStyle(page, "hand-drawn");
    await expect
      .poll(() => elementValues(page, "fontFamily"))
      .toEqual([undefined, EXCALIFONT, EXCALIFONT]);
    expect((await elementValues(page, "roughness"))[0]).toBe(1);
    expect((await elementValues(page, "roundness"))[0]).toEqual({ type: 3 });

    // Measured again in the new font, and the label still sits inside its box.
    const after = await texts(page);
    expect(after.label.width).not.toBeCloseTo(before.label.width, 0);
    expect(after.note.width).not.toBeCloseTo(before.note.width, 0);
    expect(after.label.x).toBeGreaterThanOrEqual(after.box.x);
    expect(after.label.x + after.label.width).toBeLessThanOrEqual(after.box.x + after.box.width);
    expect(after.label.y).toBeGreaterThanOrEqual(after.box.y);
    expect(after.label.y + after.label.height).toBeLessThanOrEqual(after.box.y + after.box.height);

    // One undo takes the whole change back.
    await undo(page);
    await expect.poll(() => elementValues(page, "fontFamily")).toEqual([undefined, NUNITO, NUNITO]);
    expect((await elementValues(page, "roughness"))[0]).toBe(0);
    expect((await elementValues(page, "roundness"))[0]).toBeNull();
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
