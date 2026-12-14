import type { Locator, Page } from "@playwright/test";
import { backupStatus } from "./backup.ts";
import {
  andWaitForSave,
  boardPath,
  drawShape,
  openEditor,
  openMainMenu,
  waitForCanvas,
} from "./canvas.ts";
import { expect, press, test } from "./fixtures.ts";
import {
  createProject,
  deleteRow,
  gotoHome,
  homeMenuAction,
  leaveBoard,
  newItemField,
  showTree,
  startAtHome,
  storedRows,
  treeRow,
} from "./home.ts";
import { homeScene } from "./homeScene.ts";
import { linkMirror, setFolderPermission, withMirrorFolder } from "./mirror.ts";
import { smallTargets } from "./touchAudit.ts";

/**
 * UI-18, Phase 19: Home as a workspace. One header row; Recent, All boards, the Explorer, the
 * Trash and the backup status on the left; one collection of boards on the right, as cards or as
 * the drawing register, with quick filters, an order, search and sparse states.
 */

const main = (page: Page): Locator => page.getByTestId("home-main");
const cards = (page: Page): Locator => main(page).getByTestId("board-card");
const registerRows = (page: Page): Locator => main(page).getByTestId("register-row");
const heading = (page: Page): Locator => page.getByTestId("collection-heading");

async function chooseView(page: Page, view: "grid" | "list"): Promise<void> {
  await press(page, page.getByTestId("view-switch").locator(`[data-value="${view}"]`));
  await expect(page.getByTestId(view === "grid" ? "board-grid" : "board-register")).toBeVisible();
}

async function chooseFilter(page: Page, filter: string): Promise<void> {
  const option = page.getByTestId("quick-filters").locator(`[data-value="${filter}"]`);
  await press(page, option);
  await expect(option).toHaveAttribute("aria-checked", "true");
}

async function names(rows: Locator): Promise<string[]> {
  return rows.evaluateAll((elements) =>
    elements.map((element) => element.getAttribute("data-name") ?? ""),
  );
}

/** Checks that everything in the header sits on one row, and that the row is one control high. */
async function expectOneRowHeader(page: Page, where: string): Promise<void> {
  const header = page.getByTestId("home-header");
  const box = await header.boundingBox();
  if (!box) throw new Error("No header");
  expect(box.height, `${where}: header height`).toBeLessThanOrEqual(72);
  const children = await header.evaluate((element) =>
    [...element.children]
      .map((child) => child.getBoundingClientRect())
      .filter((rect) => rect.width > 0 && rect.height > 0)
      .map((rect) => ({ top: rect.top, bottom: rect.bottom })),
  );
  for (const child of children) {
    expect(child.top, `${where}: a header control starts above the header`).toBeGreaterThanOrEqual(
      box.y - 0.5,
    );
    expect(child.bottom, `${where}: a header control wraps`).toBeLessThanOrEqual(
      box.y + box.height + 0.5,
    );
  }
}

/** The backup status in the left pane keeps one line whatever it says. */
async function expectOneLineStatus(page: Page, where: string): Promise<void> {
  const box = await backupStatus(page).boundingBox();
  expect(box?.height, `${where}: backup status height`).toBeLessThanOrEqual(48);
}

const WIDTHS = [1024, 1280, 1440];

async function checkHeaderAtWidths(page: Page, state: string): Promise<void> {
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 800 });
    await expect(page.getByTestId("home-header")).toBeVisible();
    await expectOneRowHeader(page, `${state} at ${width} px`);
    await expectOneLineStatus(page, `${state} at ${width} px`);
  }
}

test.describe("UI-18: the header", () => {
  test("is one row at 1024, 1280 and 1440 px, before and after there are changes to back up", async ({
    page,
  }) => {
    await startAtHome(page);
    await expect(backupStatus(page)).toHaveAttribute("data-state", "never");
    await checkHeaderAtWidths(page, "never backed up");

    await press(page, main(page).getByTestId("board-link"));
    await waitForCanvas(page);
    await andWaitForSave(page, () => drawShape(page, "rectangle"));
    await leaveBoard(page);
    await expect(backupStatus(page)).toHaveAttribute("data-state", "changes");
    await checkHeaderAtWidths(page, "changes");
    // The Trash and the backup status are in the left pane, not the header.
    await expect(page.getByTestId("home-header").getByTestId("backup-status")).toHaveCount(0);
    await expect(page.getByTestId("home-nav").getByTestId("open-trash")).toBeVisible();
  });

  test("stays one row while the folder mirror is current and while it is paused", async ({
    page,
    context,
    browserName,
  }) => {
    test.skip(browserName !== "chromium", "Only Chrome and Edge can mirror to a folder");
    await withMirrorFolder(context);
    await startAtHome(page);
    await linkMirror(page);
    await expect(backupStatus(page)).toHaveAttribute("data-mirror", "current");
    await checkHeaderAtWidths(page, "mirrored");

    await setFolderPermission(page, "prompt");
    await page.reload();
    await expect(page.getByTestId("home")).toBeVisible();
    await expect(backupStatus(page)).toHaveAttribute("data-mirror", "paused");
    // The long words of the Phase 9 cosmetic once wrapped the header.
    await expect(backupStatus(page)).toHaveAttribute(
      "aria-label",
      /^Mirror paused — click to resume/,
    );
    await checkHeaderAtWidths(page, "mirror paused");
  });
});

test.describe("UI-18: one collection, as cards or as the drawing register", () => {
  test("a folder lists its boards; the register sorts by number and by date of issue; quick filters", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await homeScene(page);

    // Recent first, last opened on top.
    await expect(heading(page)).toContainText("Recent");
    await expect(cards(page)).toHaveCount(5);
    expect((await names(cards(page)))[0]).toBe("BR-001 Pier 3 detail");

    // Selecting a folder in the Explorer shows its boards, with the way back up.
    await press(page, treeRow(page, "folder", "Piping").getByTestId("tree-toggle"));
    await expect(heading(page)).toContainText("Piping");
    await expect(page.getByTestId("breadcrumb")).toContainText("Pump Station");
    expect((await names(cards(page))).sort()).toEqual([
      "PS-002 Suction header",
      "PS-003 Valve schedule",
    ]);
    // The cards say where the board stands: issued, or never.
    await expect(
      cards(page).filter({ hasText: "Suction header" }).getByTestId("card-chip"),
    ).toHaveText("Rev A");

    // A project holds everything below it, its folders included.
    await press(page, page.getByTestId("crumb"));
    await expect(heading(page)).toContainText("Pump Station");
    await expect(cards(page)).toHaveCount(3);
    await expect(
      cards(page).filter({ hasText: "General arrangement" }).getByTestId("card-chip"),
    ).toHaveText("Draft · since Rev A");

    // The register: all boards, sorted by a column.
    await press(page, page.getByTestId("nav-all"));
    await expect(heading(page)).toContainText("All boards");
    await chooseView(page, "list");
    await expect(registerRows(page)).toHaveCount(5);
    await press(page, page.getByTestId("column-number"));
    await expect(page.locator('th[aria-sort="ascending"]')).toContainText("Number");
    expect(await names(registerRows(page))).toEqual([
      "BR-001 Pier 3 detail",
      "PS-001 General arrangement",
      "PS-002 Suction header",
      "PS-003 Valve schedule",
      "Untitled sketch",
    ]);
    await press(page, page.getByTestId("column-number"));
    await expect(page.locator('th[aria-sort="descending"]')).toContainText("Number");
    // A board without a number stays last either way.
    expect(await names(registerRows(page))).toEqual([
      "PS-003 Valve schedule",
      "PS-002 Suction header",
      "PS-001 General arrangement",
      "BR-001 Pier 3 detail",
      "Untitled sketch",
    ]);
    // By the latest issue's date, newest first; never issued last.
    await press(page, page.getByTestId("column-issued"));
    await expect(page.locator('th[aria-sort="descending"]')).toContainText("Issue");
    const byIssue = await names(registerRows(page));
    expect(byIssue.slice(0, 2)).toEqual(["PS-002 Suction header", "PS-001 General arrangement"]);
    await expect(registerRows(page).first().getByTestId("register-issue")).toHaveText(
      "Rev A2 Dec 2026",
    );
    await expect(registerRows(page).nth(1).getByTestId("register-issue")).toHaveText(
      "Draft · since Rev A20 Nov 2026",
    );

    // Quick filters.
    await chooseFilter(page, "issued");
    expect(await names(registerRows(page))).toEqual(["PS-002 Suction header"]);
    await chooseFilter(page, "draft");
    expect(await names(registerRows(page))).toEqual(["PS-001 General arrangement"]);
    await chooseFilter(page, "never");
    expect((await names(registerRows(page))).sort()).toEqual([
      "BR-001 Pier 3 detail",
      "PS-003 Valve schedule",
      "Untitled sketch",
    ]);
    await chooseFilter(page, "all");
    await expect(registerRows(page)).toHaveCount(5);

    // A filter that leaves nothing says so, with the way back.
    await press(page, treeRow(page, "project", "Bridge").getByTestId("tree-toggle"));
    await chooseFilter(page, "issued");
    await expect(page.getByTestId("empty-filter")).toBeVisible();
    await press(page, page.getByTestId("filter-show-all"));
    await expect(registerRows(page)).toHaveCount(1);

    // A row opens its board.
    await press(page, registerRows(page).first().getByTestId("board-link"));
    await waitForCanvas(page);
  });

  test("the view, the order and the scroll position are kept when coming back from a board", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await homeScene(page, { issue: false });
    await press(page, page.getByTestId("nav-all"));
    await press(page, page.getByTestId("sort-button"));
    await press(page, page.getByTestId("menu-sort-title"));
    await expect(page.getByTestId("sort-button")).toContainText("Title");
    // A short window, so the cards scroll.
    const size = page.viewportSize();
    await page.setViewportSize({ width: size?.width ?? 1280, height: 600 });
    const top = await main(page).evaluate((element) => {
      element.scrollTop = element.scrollHeight;
      return element.scrollTop;
    });
    expect(top).toBeGreaterThan(40);
    // Scroll events are passive: give the app a frame to note the position.
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => done(null))));

    const last = cards(page).last();
    const name = await last.getAttribute("data-name");
    await press(page, last.getByTestId("board-link"));
    await waitForCanvas(page);
    await leaveBoard(page);

    await expect(heading(page)).toContainText("All boards");
    await expect(page.getByTestId("sort-button")).toContainText("Title");
    await expect(page.getByTestId("view-switch").locator('[data-value="grid"]')).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await expect.poll(() => main(page).evaluate((element) => element.scrollTop)).toBe(top);
    expect(await cards(page).last().getAttribute("data-name")).toBe(name);

    // The register and its order are remembered on this device for the next start.
    await chooseView(page, "list");
    await expect
      .poll(
        async () =>
          (await storedRows(page, "settings")).find((row) => row.key === "homeView")?.value,
      )
      .toMatchObject({ view: "list", sort: { key: "title", descending: false } });
    await page.reload();
    await expect(page.getByTestId("board-register")).toBeVisible();
    await expect(page.getByTestId("sort-button")).toContainText("Title");
  });

  test("a card's … opens the board's menu from the Explorer", async ({ page }) => {
    await startAtHome(page);
    await press(page, cards(page).first().getByTestId("card-actions"));
    const menu = page.getByTestId("tree-menu");
    await expect(menu).toBeVisible();
    await expect(menu.getByTestId("menu-duplicate")).toBeVisible();
    await press(page, menu.getByTestId("menu-duplicate"));
    await expect(cards(page)).toHaveCount(2);
    await expect(treeRow(page, "board", "Untitled sketch (copy)")).toBeVisible();
  });
});

test.describe("UI-18: few boards, or none", () => {
  test("a blank board's card says “No drawing yet”; one board offers “Continue drawing”", async ({
    page,
  }) => {
    await openEditor(page);
    const only = boardPath(page);
    await leaveBoard(page);
    await expect(cards(page)).toHaveCount(1);
    await expect(cards(page).getByTestId("card-thumb")).toHaveAttribute("data-state", "blank");
    await expect(cards(page)).toContainText("No drawing yet");
    await press(page, page.getByTestId("continue-drawing"));
    await waitForCanvas(page);
    expect(boardPath(page)).toBe(only);
    await leaveBoard(page);

    // Two boards: no more "Continue drawing".
    await press(page, page.getByTestId("quick-sketch"));
    await waitForCanvas(page);
    await leaveBoard(page);
    await expect(cards(page)).toHaveCount(2);
    await expect(page.getByTestId("continue-drawing")).toHaveCount(0);
  });

  test("an empty project explains what to do, with New board and New folder", async ({ page }) => {
    await startAtHome(page);
    await createProject(page, { name: "Plant", prefix: "PL-" });
    await press(page, treeRow(page, "project", "Plant").getByTestId("tree-toggle"));
    await expect(heading(page)).toContainText("Plant");
    await expect(page.getByTestId("empty-place")).toContainText("Nothing in Plant yet");
    // No placeholder cards.
    await expect(cards(page)).toHaveCount(0);

    await press(page, page.getByTestId("empty-new-folder"));
    await expect(newItemField(page)).toBeVisible();
    await newItemField(page).fill("Sketches");
    await newItemField(page).press("Enter");
    await expect(treeRow(page, "folder", "Sketches")).toBeVisible();

    await press(page, page.getByTestId("empty-new-board"));
    await expect(page.getByTestId("new-board-number")).toHaveText("PL-001");
    await newItemField(page).fill("Layout");
    await newItemField(page).press("Enter");
    await waitForCanvas(page);
    await leaveBoard(page);
    // Home still shows the project, now with its board.
    await expect(heading(page)).toContainText("Plant");
    await expect(cards(page)).toHaveCount(1);
  });

  test("a project that goes to the Trash leaves Recent shown", async ({ page }) => {
    await startAtHome(page);
    await createProject(page, { name: "Old" });
    await press(page, treeRow(page, "project", "Old").getByTestId("tree-toggle"));
    await expect(heading(page)).toContainText("Old");
    await deleteRow(page, "project", "Old");
    await expect(heading(page)).toContainText("Recent");
  });
});

test.describe("UI-18: search", () => {
  test("shows its count, marks the match, labels drawing text; Clear, Esc and Ctrl+K", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await homeScene(page, { issue: false });
    const search = page.getByTestId("search-input");

    // Ctrl+K puts the keyboard in the search box, from anywhere on Home.
    await page.getByTestId("nav-all").focus();
    await page.keyboard.press("Control+k");
    await expect(search).toBeFocused();

    await search.fill("flange");
    await expect(page.getByTestId("search-count")).toHaveText("1 board found");
    const hit = page.getByTestId("search-hit");
    await expect(hit).toHaveAttribute("data-matched", "text");
    await expect(page.getByTestId("search-snippet")).toContainText("In drawing:");
    await expect(page.getByTestId("search-snippet").getByTestId("search-mark")).toHaveText(
      "flange",
    );

    // By number: the matched part of each number is marked.
    await search.fill("ps-00");
    await expect(page.getByTestId("search-count")).toHaveText("3 boards found");
    await expect(main(page).getByTestId("search-mark")).toHaveText(["PS-00", "PS-00", "PS-00"]);
    await expect(page.getByTestId("search-snippet")).toHaveCount(0);

    // The register shows results too.
    await chooseView(page, "list");
    await expect(registerRows(page)).toHaveCount(3);
    await chooseView(page, "grid");

    // Esc clears it and Home shows what it showed before.
    await search.press("Escape");
    await expect(search).toHaveValue("");
    await expect(heading(page)).toContainText("Recent");

    await search.fill("schedule");
    await expect(page.getByTestId("search-count")).toHaveText("1 board found");
    await press(page, page.getByTestId("search-clear"));
    await expect(search).toHaveValue("");
    await expect(heading(page)).toContainText("Recent");
  });
});

test.describe("UI-18: the theme", () => {
  test("Light, Dark and System on Home change Home and the editor, and survive a reload with no flash", async ({
    page,
  }) => {
    const theme = () => page.evaluate(() => document.documentElement.dataset.theme);
    await page.emulateMedia({ colorScheme: "light" });
    await startAtHome(page);
    await homeMenuAction(page, "theme-dark");
    expect(await theme()).toBe("dark");

    // The editor follows.
    await press(page, main(page).getByTestId("board-link"));
    await waitForCanvas(page);
    expect(await theme()).toBe("dark");
    await expect(page.locator(".excalidraw.theme--dark")).toBeVisible();

    // Before any script of the app runs, the page is already dark (UI-20).
    await page.addInitScript(() => {
      document.addEventListener("DOMContentLoaded", () => {
        (window as unknown as { __firstTheme?: string }).__firstTheme =
          document.documentElement.dataset.theme;
      });
    });
    await page.reload();
    await waitForCanvas(page);
    expect(
      await page.evaluate(() => (window as unknown as { __firstTheme?: string }).__firstTheme),
    ).toBe("dark");
    await leaveBoard(page);

    // System follows the operating system, also when it changes.
    await homeMenuAction(page, "theme-system");
    expect(await theme()).toBe("light");
    await page.emulateMedia({ colorScheme: "dark" });
    await expect.poll(theme).toBe("dark");
    await page.reload();
    await expect(page.getByTestId("home")).toBeVisible();
    await expect.poll(theme).toBe("dark");
    expect((await storedRows(page, "settings")).find((row) => row.key === "theme")?.value).toBe(
      "system",
    );

    // The editor's own toggle chooses a theme outright.
    await gotoHome(page);
    await homeMenuAction(page, "theme-light");
    expect(await theme()).toBe("light");
    await press(page, main(page).getByTestId("board-link"));
    await waitForCanvas(page);
    await openMainMenu(page);
    await press(page, page.getByTestId("menu-toggle-theme"));
    expect(await theme()).toBe("dark");
  });
});

test.describe("UI-18: the upright iPad", () => {
  test("the left pane is a drawer opened and closed by touch; the touch audit passes", async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== "webkit", "The iPad project is the upright one");
    await openEditor(page);
    await page.goto("/");
    await expect(page.getByTestId("home")).toBeVisible();
    const toggle = page.getByTestId("home-nav-toggle");
    const nav = page.getByTestId("home-nav");

    // Shut at first: the boards have the whole width.
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(nav).toBeHidden();
    const full = await main(page).boundingBox();
    expect(full?.width).toBeGreaterThan(780);
    expect(await smallTargets(page.getByTestId("home"))).toEqual([]);

    await press(page, toggle);
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(nav).toBeVisible();
    await expect(page.getByTestId("project-tree")).toBeVisible();
    expect(await smallTargets(page.getByTestId("home"))).toEqual([]);

    // It stays open while the person works in it, and for this tab after a reload.
    await page.reload();
    await expect(nav).toBeVisible();

    await press(page, toggle);
    await expect(nav).toBeHidden();
    await showTree(page);
    await expect(nav).toBeVisible();
  });
});
