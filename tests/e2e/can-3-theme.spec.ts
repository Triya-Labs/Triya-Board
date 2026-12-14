import { drawShape, openEditor, openMainMenu } from "./canvas.ts";
import { expect, press, test } from "./fixtures.ts";
import { minTarget } from "./touchAudit.ts";

test.describe("CAN-3: dark mode on screen", () => {
  test("the theme can be switched from the canvas menu, and back", async ({ page }) => {
    await openEditor(page);
    const html = page.locator("html");
    const excalidraw = page.locator(".excalidraw.excalidraw-container");

    await expect(html).toHaveAttribute("data-theme", "light");
    await expect(excalidraw).not.toHaveClass(/theme--dark/);

    await openMainMenu(page);
    const toggle = page.getByTestId("menu-toggle-theme");
    await expect(toggle).toHaveText("Dark mode");
    await press(page, toggle);

    await expect(html).toHaveAttribute("data-theme", "dark");
    await expect(excalidraw).toHaveClass(/theme--dark/);

    await openMainMenu(page);
    await expect(page.getByTestId("menu-toggle-theme")).toHaveText("Light mode");
    await press(page, page.getByTestId("menu-toggle-theme"));

    await expect(html).toHaveAttribute("data-theme", "light");
    await expect(excalidraw).not.toHaveClass(/theme--dark/);
  });

  test("switching the theme does not change the drawing", async ({ page }) => {
    await openEditor(page);
    await drawShape(page, "rectangle");
    const snapshot = () =>
      page.evaluate(() =>
        (window.__triyaCanvas?.getElements() ?? []).map((element) => ({
          type: element.type,
          strokeColor: element.strokeColor,
          backgroundColor: element.backgroundColor,
          version: element.version,
        })),
      );
    const before = await snapshot();
    expect(before).toHaveLength(1);

    await openMainMenu(page);
    await press(page, page.getByTestId("menu-toggle-theme"));
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

    // Dark mode is a screen setting. Stored colours stay as drawn, which is what later keeps
    // PDFs light on white.
    expect(await snapshot()).toEqual(before);
  });

  test("the theme toggle is a comfortable touch target", async ({ page }) => {
    // 44 px by touch, 36 px with a mouse (UI-3, DECISIONS D-050).
    const target = await minTarget(page);
    await openEditor(page);
    await openMainMenu(page);
    const box = await page.getByTestId("menu-toggle-theme").boundingBox();
    expect(box?.height).toBeGreaterThanOrEqual(target);
    expect(box?.width).toBeGreaterThanOrEqual(target);
  });

  test.describe("when the system prefers dark", () => {
    test.use({ colorScheme: "dark" });

    test("the app starts in dark mode", async ({ page }) => {
      await openEditor(page);
      await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
      await expect(page.locator(".excalidraw.excalidraw-container")).toHaveClass(/theme--dark/);
    });
  });
});
