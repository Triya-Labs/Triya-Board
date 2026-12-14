import { readdirSync, readFileSync } from "node:fs";
import { BENCH_URL } from "../../playwright.config.ts";
import { expect, press, test } from "./fixtures.ts";
import { dialogFitProblems, minTarget, smallTargets } from "./touchAudit.ts";

/*
 * The component gallery for gate U1 (UI-2): every kit component on one page, in the e2e build
 * (bench port, /dev/gallery/) and never in the production build.
 */
const GALLERY = `${BENCH_URL}/dev/gallery/`;

test.describe("UI-2: the component gallery", () => {
  test.beforeEach(({ egress }) => egress.allowOrigin(BENCH_URL));

  test("shows every kit component, light and dark, with targets the input can hit", async ({
    page,
  }) => {
    await page.goto(GALLERY);
    await expect(page.getByTestId("gallery")).toBeVisible();
    for (const section of [
      "buttons",
      "islands",
      "chips",
      "choices",
      "tabs",
      "menus",
      "toasts",
      "dialogs",
      "inline",
      "icons",
    ]) {
      await expect(page.getByTestId(`gallery-${section}`)).toBeVisible();
    }
    // 58 from Phase 13, and "library" and "drag-handle" from Phase 15.
    await expect(page.locator("[data-icon-name]")).toHaveCount(60);
    // Every control is a full-size target for the input: 36 px with a mouse, 44 px by touch.
    expect(await smallTargets(page.getByTestId("gallery"), await minTarget(page))).toEqual([]);

    await press(page, page.getByRole("radio", { name: "Dark" }));
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    expect(
      await page.locator("body").evaluate((body) => getComputedStyle(body).backgroundColor),
    ).toBe("rgb(18, 18, 18)");
  });

  test("radio groups and tabs move with the arrow keys", async ({ page }) => {
    await page.goto(GALLERY);
    const style = page.getByRole("radiogroup", { name: "Style" });
    await style.getByRole("radio", { name: "Clean" }).focus();
    await page.keyboard.press("ArrowRight");
    await expect(style.getByRole("radio", { name: "Hand-drawn" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await expect(style.getByRole("radio", { name: "Hand-drawn" })).toBeFocused();

    // A disabled paper is skipped.
    const paper = page.getByRole("radiogroup", { name: "Paper" });
    await paper.getByRole("radio", { name: /A2/ }).click();
    await page.keyboard.press("ArrowDown");
    await expect(paper.getByRole("radio", { name: /A4/ })).toHaveAttribute("aria-checked", "true");

    const tabs = page.getByRole("tablist", { name: "Panels" });
    await tabs.getByRole("tab", { name: /Sheets/ }).focus();
    await page.keyboard.press("ArrowRight");
    await expect(tabs.getByRole("tab", { name: /Revisions/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(page.getByRole("tabpanel")).toContainText("No revisions yet");
  });

  test("the menu: icons, groups, keys, a disabled item says why, Escape gives focus back", async ({
    page,
  }) => {
    await page.goto(GALLERY);
    const button = page.getByTestId("gallery-menu-button");
    await press(page, button);
    const menu = page.getByRole("menu", { name: "Main menu" });
    await expect(menu).toBeVisible();
    await expect(menu.getByRole("menuitem")).toHaveCount(7);
    await expect(menu.getByRole("menuitem", { name: /Issue revision/ })).toBeDisabled();
    await expect(menu).toContainText("Draw something or insert a PDF first.");
    await expect(menu.getByRole("menuitem").first()).toBeFocused();
    await page.keyboard.press("ArrowUp");
    await expect(menu.getByRole("menuitem", { name: "Move to Trash" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await expect(button).toBeFocused();

    // An item that opens a dialog: the dialog takes the keyboard, and gives it back on close.
    await press(page, button);
    await press(page, page.getByTestId("menu-details"));
    const dialog = page.getByTestId("gallery-dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("textbox").first()).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
  });

  test("a toast carries its action; an error stays until it is closed", async ({ page }) => {
    await page.goto(GALLERY);
    await press(page, page.getByTestId("gallery-toast-info"));
    const toast = page.getByTestId("notice");
    await expect(toast).toContainText("was moved to Drawings");
    await expect(toast.getByTestId("notice-action")).toHaveText("Undo");
    await press(page, toast.getByTestId("notice-action"));
    await expect(toast).toHaveCount(0);

    await press(page, page.getByTestId("gallery-toast-error"));
    await expect(page.getByRole("alert")).toContainText("The export did not finish");
    await page.waitForTimeout(6_500);
    await expect(page.getByTestId("notice")).toHaveCount(1);
    await press(page, page.getByTestId("notice-dismiss"));
    await expect(page.getByTestId("notice")).toHaveCount(0);
  });

  test("the Move dialog with nothing to choose fits, and closes with Escape", async ({ page }) => {
    await page.goto(GALLERY);
    await press(page, page.getByTestId("gallery-open-move"));
    const dialog = page.getByTestId("gallery-move-dialog");
    await expect(dialog).toBeVisible();
    // Every control is disabled, so the title has the keyboard.
    await expect(dialog.locator(".tb-dialog__title")).toBeFocused();
    expect(await dialogFitProblems(page, dialog)).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
  });
});

test.describe("UI-2: the gallery is not in the production build", () => {
  test("dist has no gallery page and no gallery code", () => {
    const dist = new URL("../../dist/", import.meta.url);
    const files = readdirSync(dist, { recursive: true }).map(String);
    expect(files.filter((file) => /gallery/i.test(file))).toEqual([]);
    const code = files
      .filter((file) => /\.(js|html|css)$/.test(file))
      .map((file) => readFileSync(new URL(file, dist), "utf8"));
    expect(code.some((text) => text.includes("Triya Board components"))).toBe(false);
    expect(code.some((text) => text.includes("gallery__"))).toBe(false);
  });
});
