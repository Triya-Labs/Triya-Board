import type { Locator, Page } from "@playwright/test";
import {
  clickNothing,
  drawWithTool,
  fromCentre,
  pickTool,
  placeBalloon,
  typeLabel,
} from "../e2e/annotations.ts";
import { openEditor, openMainMenu } from "../e2e/canvas.ts";
import { closeDock, openDockTab } from "../e2e/dock.ts";
import { quickOpen } from "../e2e/editorExplorer.ts";
import { expect, press, test } from "../e2e/fixtures.ts";
import {
  createBoard,
  createProject,
  deleteRow,
  leaveBoard,
  openTrash,
  showTree,
  startAtHome,
} from "../e2e/home.ts";
import { homeScene } from "../e2e/homeScene.ts";
import { openLibrary } from "../e2e/library.ts";
import {
  chooseMode,
  choosePages,
  confirmInsert,
  insertDialog,
  openMoreTools,
} from "../e2e/pdfInsert.ts";
import {
  changeDrawing,
  issueDialog,
  previewDialog,
  previewShown,
  startIssue,
} from "../e2e/revisions.ts";
import { fitToDrawing, paperDialog, sheetsOnCanvas, viewAtRest } from "../e2e/sheets.ts";
import { answerAuthorPrompt, skipAuthorPrompt } from "../e2e/strip.ts";
import { existingLayoutPdf } from "./existingPdf.ts";
import type { Area } from "./pictures.ts";
import { around, clearToasts, picture, shapesArea, withMarkers } from "./pictures.ts";
import { drawPumpSkid, place, pumpSkid } from "./sketch.ts";

/*
 * The help page's pictures (HELP-4). Each test sets up a scene in the real app, the way a person
 * would, and saves pictures of it into help/images/. `npm run help:shots` runs them; see
 * playwright.help.config.ts. Pictures of the same scene are taken in one test.
 */

/** A project board with the pump skid on it, annotated, on a sheet with its title strip. */
async function skidBoard(page: Page): Promise<void> {
  await startAtHome(page);
  await createProject(page, { name: "Pump Station", prefix: "PS-" });
  await createBoard(page, "project", "Pump Station", { title: "Pump skid general arrangement" });
  await drawPumpSkid(page);
  // The sketch is centred in the view: scene point (x, y) of sketch.ts is at (x - 450, y - 210)
  // from the middle.
  const at = (x: number, y: number) => fromCentre(page, x - 450, y - 210);
  await drawWithTool(page, "dimension", await at(0, -40), await at(160, -40));
  await typeLabel(page, "1800");
  await drawWithTool(page, "leader", await at(150, 30), await at(260, -40));
  await typeLabel(page, "Vent to roof");
  await drawWithTool(page, "revcloud", await at(236, 186), await at(304, 254));
  await placeBalloon(page, await at(670, 150));
  await placeBalloon(page, await at(90, 310));
  // Nothing selected: the sheet goes around the whole drawing (SHT-5).
  await clickNothing(page);
  await fitToDrawing(page);
  await answerAuthorPrompt(page, "A. Engineer");
  await expect.poll(async () => (await sheetsOnCanvas(page)).length).toBe(1);
  await closeDock(page);
  await showWholeSheet(page);
}

/** The whole drawing in view, a little smaller than the window. */
async function showWholeSheet(page: Page): Promise<void> {
  await page.keyboard.press("Escape");
  await page.keyboard.press("Shift+1");
  await viewAtRest(page);
  await page.keyboard.press("ControlOrMeta+Minus");
  await viewAtRest(page);
  await still(page);
}

/** Moves the pointer out of the way, so that no tooltip or hover shows in a picture. */
async function still(page: Page): Promise<void> {
  await page.mouse.move(2, 400);
}

/** The dock, from its top down to the bottom of what it shows. */
async function dockArea(page: Page, content: Locator): Promise<Area> {
  const dock = await page.locator(".sidebar").boundingBox();
  const shown = await content.boundingBox();
  if (!dock || !shown) throw new Error("The dock is not on screen");
  const bottom = Math.min(dock.y + dock.height, shown.y + shown.height + 16);
  return {
    x: Math.round(dock.x),
    y: Math.round(dock.y),
    width: Math.round(dock.width),
    height: Math.round(bottom - dock.y),
  };
}

test.describe("help pictures", () => {
  // The menus as people see them on staging and in production, where the build has an address
  // for bug reports: "Report bugs" is shown. The address itself is in no picture.
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      (window as unknown as { __triyaFeedbackEmail: string }).__triyaFeedbackEmail =
        "bugs@example.com";
    });
  });

  test("the editor: its parts, menus, sheets, revisions and output", async ({ page }) => {
    await skidBoard(page);
    await withMarkers(
      page,
      [
        { n: 1, at: page.getByTestId("main-menu-trigger"), corner: "bottom-left" },
        { n: 2, at: page.getByTestId("document-island"), corner: "bottom" },
        { n: 3, at: page.locator(".App-toolbar"), corner: "bottom-left" },
        { n: 4, at: page.getByTestId("pdf-menu"), corner: "bottom-left" },
        { n: 5, at: page.locator(".default-sidebar-trigger"), corner: "bottom-right" },
        { n: 6, at: page.getByTestId("annotation-tools"), corner: "bottom-left" },
        { n: 7, at: page.locator(".layer-ui__wrapper__footer-left"), corner: "top-left" },
        { n: 8, at: page.getByTestId("backup-status"), corner: "top-left" },
        { n: 9, at: page.getByTestId("view-group"), corner: "top-left" },
        { n: 10, at: page.getByTestId("help-button"), corner: "top-left" },
      ],
      () => picture(page, "editor"),
    );

    // The bottom row's view group and help.
    await picture(
      page,
      "view-group",
      await around(page, [page.getByTestId("view-group"), page.getByTestId("help-button")], 12),
    );
    await press(page, page.getByTestId("help-button"));
    await expect(page.getByTestId("help-menu")).toBeVisible();
    await picture(
      page,
      "help-menu",
      await around(page, [page.getByTestId("help-menu"), page.getByTestId("help-button")]),
    );
    await page.keyboard.press("Escape");

    // The canvas menu.
    await openMainMenu(page);
    const menu = page.getByTestId("dropdown-menu").first();
    await picture(
      page,
      "main-menu",
      await around(page, [menu, page.getByTestId("main-menu-trigger")], 12),
    );
    await page.keyboard.press("Escape");

    // The annotation tools, with the dimension tool's instruction line.
    await pickTool(page, "dimension");
    await expect(page.getByTestId("annotation-instruction")).toBeVisible();
    await still(page);
    await picture(page, "annotation-tools");
    await page.keyboard.press("Escape");
    await clickNothing(page);

    // The document island and its save popover.
    await press(page, page.getByTestId("save-status"));
    const popover = page.getByTestId("status-popover");
    await expect(popover).toBeVisible();
    await picture(
      page,
      "save-popover",
      await around(page, [page.getByTestId("document-island"), popover]),
    );
    await page.keyboard.press("Escape");

    // Title and number.
    await press(page, page.getByTestId("board-title"));
    const details = page.getByTestId("rename-dialog");
    await expect(details).toBeVisible();
    await picture(page, "title-and-number", await around(page, [details], 0));
    await page.keyboard.press("Escape");
    await expect(details).toHaveCount(0);

    // The Sheets tab, and the paper for a new sheet.
    await openDockTab(page, "sheets");
    const sheets = page.getByTestId("sheet-panel");
    await expect(sheets).toBeVisible();
    await still(page);
    await picture(page, "sheets-tab", await dockArea(page, sheets));
    await press(page, page.getByTestId("sheet-add"));
    await expect(paperDialog(page)).toBeVisible();
    await picture(page, "paper-dialog", await around(page, [paperDialog(page)], 0));
    await page.keyboard.press("Escape");
    await expect(paperDialog(page)).toHaveCount(0);

    // The library.
    const library = await openLibrary(page);
    await still(page);
    await picture(page, "library-tab", await dockArea(page, library));
    await closeDock(page);

    // The PDF menu.
    await press(page, page.getByTestId("pdf-menu"));
    const pdfMenu = page.getByTestId("pdf-menu-list");
    await expect(pdfMenu).toBeVisible();
    await picture(page, "pdf-menu", await around(page, [pdfMenu, page.getByTestId("pdf-menu")]));
    await page.keyboard.press("Escape");

    // Issuing Rev A: the details, then the preview of the PDF itself.
    await startIssue(page);
    await expect(issueDialog(page)).toBeVisible();
    await page.getByTestId("issue-description").fill("Issued for review");
    await picture(page, "issue-dialog", await around(page, [issueDialog(page)], 0));
    await press(page, page.getByTestId("issue-preview"));
    await previewShown(page);
    await press(page, page.getByTestId("preview-confirm"));
    await expect(previewDialog(page)).toHaveCount(0, { timeout: 30_000 });
    const revisions = page.getByTestId("revision-panel");
    await expect(revisions.getByTestId("revision-item")).toHaveCount(1);

    // A change after the issue: the draft says so (REV-9).
    await changeDrawing(page);
    // Before the dock opens: a press outside the dock (a toast's ×) closes it.
    await clearToasts(page);
    await openDockTab(page, "revisions");
    await expect(page.getByTestId("working-draft")).toBeVisible();
    await still(page);
    await picture(page, "revisions-tab", await dockArea(page, revisions));
    await closeDock(page);

    // The backup dialog.
    await press(page, page.getByTestId("backup-status"));
    const backup = page.getByTestId("backup-dialog");
    await expect(backup).toBeVisible();
    await picture(page, "backup-dialog", await around(page, [backup], 0));
    await page.keyboard.press("Escape");
  });

  test("the preview of an issue", async ({ page }) => {
    // The preview fits the page to its width, so a taller window shows all of it. Set before
    // anything else: Excalidraw lays out its side panel again when the window changes size.
    await page.setViewportSize({ width: 1280, height: 1160 });
    await skidBoard(page);
    await startIssue(page);
    await page.getByTestId("issue-description").fill("Issued for review");
    await press(page, page.getByTestId("issue-preview"));
    await previewShown(page);
    await still(page);
    await picture(page, "issue-preview");
  });

  test("clean and hand-drawn", async ({ page }) => {
    await openEditor(page);
    // The same small sketch twice, side by side, in each style. Side by side, the view that fits
    // both is short enough to stay clear of the hint above and the bars below.
    const clean = pumpSkid("clean", "small");
    const handDrawn = pumpSkid("hand-drawn", "small").map((part) => ({
      ...part,
      x: Number(part.x) + 780,
    }));
    const ids = await place(page, [...clean, ...handDrawn]);
    await expect(page.getByTestId("first-use-cue")).toHaveCount(0);
    await page.keyboard.press("Shift+1");
    await viewAtRest(page);
    await still(page);
    await picture(page, "styles", await shapesArea(page, ids, 32));
  });

  test("inserting PDF pages", async ({ page }) => {
    await openEditor(page);
    // Where to find it: the first entry of the toolbar's More tools menu (D-115).
    const menu = await openMoreTools(page);
    const entry = menu.getByTestId("more-tools-insert-pdf");
    await entry.hover();
    await picture(
      page,
      "insert-pdf-toolbar",
      await around(page, [page.locator(".App-toolbar"), menu]),
    );
    await press(page, entry);
    const dialog = insertDialog(page);
    await expect(dialog).toBeVisible();
    await page.getByTestId("insert-file").setInputFiles({
      name: "plant-room-existing.pdf",
      mimeType: "application/pdf",
      buffer: existingLayoutPdf(),
    });
    await expect(page.getByTestId("insert-pages").locator("li")).toHaveCount(2);
    await choosePages(page, [1, 2]);
    await chooseMode(page, "background");
    await page.waitForTimeout(800);
    await picture(page, "insert-pdf", await around(page, [dialog], 0));
    await press(page, page.getByTestId("insert-crop-1"));
    await expect(page.getByTestId("insert-crop-view")).toBeVisible();
    await expect(page.getByTestId("insert-crop-canvas")).toHaveAttribute("data-drawn", "true");
    const surface = page.getByTestId("insert-crop-surface");
    const box = await surface.boundingBox();
    if (!box) throw new Error("No crop surface");
    await page.mouse.move(box.x + box.width * 0.08, box.y + box.height * 0.12);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.6, { steps: 8 });
    await page.mouse.up();
    await picture(page, "insert-crop", await around(page, [dialog], 0));
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("insert-crop-view")).toHaveCount(0);
    await press(page, page.getByTestId("insert-page-2"));
    await expect(page.getByTestId("insert-page-2")).toHaveAttribute("aria-pressed", "false");
    await confirmInsert(page);
    await skipAuthorPrompt(page);
    await expect.poll(async () => (await sheetsOnCanvas(page)).length).toBe(1);
    await showWholeSheet(page);
    // Mark it up: a cloud round Boiler 2 and a note. Places are shares of the sheet, from where
    // existingPdf.ts draws the plan.
    const [sheet] = await sheetsOnCanvas(page);
    if (!sheet) throw new Error("No sheet");
    const on = (x: number, y: number) => ({
      x: sheet.x + sheet.width * x,
      y: sheet.y + sheet.height * y,
    });
    await drawWithTool(page, "revcloud", on(0.14, 0.49), on(0.385, 0.7));
    await drawWithTool(page, "leader", on(0.385, 0.64), on(0.47, 0.86));
    await typeLabel(page, "Replace with 2 MW unit");
    await clickNothing(page);
    await clearToasts(page);
    await still(page);
    await picture(page, "marked-up-sheet");
  });

  test("Home, search, quick open and the Trash", async ({ page }) => {
    await homeScene(page);
    await expect(page.getByTestId("home")).toBeVisible();
    await showTree(page);
    // Home draws each board's picture on this device once things are quiet (UI-19): wait for
    // every card that has a drawing to show it.
    await expect
      .poll(
        () =>
          page
            .getByTestId("card-thumb")
            .evaluateAll(
              (cards) =>
                cards.length > 0 &&
                cards.every((card) => ["fresh", "blank"].includes(card.dataset.state ?? "")),
            ),
        { timeout: 90_000 },
      )
      .toBe(true);
    await clearToasts(page);
    await page.mouse.move(640, 790);
    await picture(page, "home");

    await page.getByTestId("search-input").fill("flange");
    await expect(page.getByTestId("search-count")).toBeVisible();
    await picture(page, "search");
    await page.getByTestId("search-input").fill("");

    // Quick open, from a board.
    await page.getByTestId("home-main").getByTestId("board-link").first().click();
    await expect(page.getByTestId("pdf-menu")).toBeEnabled();
    await page.keyboard.press("ControlOrMeta+p");
    await expect(quickOpen(page)).toBeVisible();
    await page.getByTestId("quick-open-input").fill("PS");
    await page.waitForTimeout(300);
    await picture(page, "quick-open", await around(page, [quickOpen(page)], 0));
    await page.keyboard.press("Escape");
    await leaveBoard(page);

    // The Trash, with a board in it.
    await deleteRow(page, "board", "BR-001 Pier 3 detail");
    await openTrash(page);
    await clearToasts(page);
    await page.mouse.move(640, 790);
    await picture(page, "trash", { x: 0, y: 0, width: 1280, height: 260 });
  });
});
