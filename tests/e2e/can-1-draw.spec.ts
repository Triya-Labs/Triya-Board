import { drawShape, elementTypes, interactiveCanvas, openEditor, selectTool } from "./canvas.ts";
import { expect, test } from "./fixtures.ts";

test.describe("CAN-1: infinite canvas with Excalidraw's drawing tools", () => {
  test("the app loads straight into a canvas and a rectangle can be drawn", async ({ page }) => {
    await openEditor(page);
    // The page is titled after the board, which is new and unnamed (DOC-1).
    await expect(page).toHaveTitle("Untitled sketch · Triya Board");
    expect(await elementTypes(page)).toEqual([]);

    await drawShape(page, "rectangle");

    expect(await elementTypes(page)).toEqual(["rectangle"]);
  });

  test("several tools work in one session", async ({ page }) => {
    await openEditor(page);

    await drawShape(page, "rectangle", { x: 0.5, y: 0.2 }, { x: 0.65, y: 0.32 });
    await drawShape(page, "ellipse", { x: 0.7, y: 0.2 }, { x: 0.85, y: 0.32 });
    await drawShape(page, "arrow", { x: 0.5, y: 0.45 }, { x: 0.8, y: 0.55 });
    await drawShape(page, "freedraw", { x: 0.5, y: 0.65 }, { x: 0.8, y: 0.8 });

    expect(await elementTypes(page)).toEqual(["rectangle", "ellipse", "arrow", "freedraw"]);
  });

  test("the canvas fills the viewport", async ({ page }) => {
    await openEditor(page);
    const viewport = page.viewportSize();
    const box = await interactiveCanvas(page).boundingBox();
    expect(box).not.toBeNull();
    expect(Math.round(box?.width ?? 0)).toBe(viewport?.width);
    expect(Math.round(box?.height ?? 0)).toBe(viewport?.height);
  });

  test("an unknown path falls back to the start: a blank board on a first launch", async ({
    page,
  }) => {
    await openEditor(page, "/no/such/page");
    await expect(page).toHaveURL(/\/b\/[\w-]+$/);
    await selectTool(page, "rectangle");
  });

  test("an unknown path falls back to the start: the home screen from then on", async ({
    page,
  }) => {
    await openEditor(page);
    await page.goto("/no/such/page");
    await expect(page).toHaveURL("/");
    await expect(page.getByTestId("home")).toBeVisible();
    await expect(page.getByTestId("board-link")).toHaveCount(1);
  });
});
