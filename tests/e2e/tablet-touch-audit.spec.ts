import type { Locator, Page } from "@playwright/test";
import { touchDrag } from "./annotations.ts";
import { drawShape, openEditor, openMainMenu, waitForCanvas } from "./canvas.ts";
import { closeDock } from "./dock.ts";
import { expect, press, test } from "./fixtures.ts";
import {
  createBoard,
  createFolder,
  createProject,
  deleteRow,
  leaveBoard,
  treeRow,
} from "./home.ts";
import { libraryPanel, openLibrary } from "./library.ts";
import { openPdfInDialog, PAGE, samplePdf, stampFrame } from "./pdfInsert.ts";
import {
  closeRevisionList,
  fillIssueDetails,
  openRevisionList,
  previewShown,
  startIssue,
  waitForRevisions,
} from "./revisions.ts";
import { openPaperChooser, openSheetList, sheetsOnCanvas } from "./sheets.ts";
import { tapTool } from "./touch.ts";
import { dialogFitProblems, MIN_TARGET_PX, smallTargets } from "./touchAudit.ts";

/**
 * The touch audit of Triya Board's own screens (PRD §2, ARCHITECTURE §11): every control is at
 * least 44 × 44 CSS px, and every dialog fits a 768 × 1024 window, upright and on its side, and
 * scrolls where its content is longer. Canvas input and Excalidraw's own controls are
 * Excalidraw's (PRD §2) and are not audited. That nothing is reachable only by hover is checked
 * on the style sheets (src/ui/noHoverOnly.test.ts) and by the five-flow test, which has no mouse.
 *
 * Runs on the iPad project, by touch.
 */

/** The two ways round of the smallest iPad window the app is checked at. */
/** A 70-character title (audit B). */
const LONG_TITLE = "Ground floor general arrangement, north wing, with services and drainage";

const WINDOWS = [
  { width: 768, height: 1024 },
  { width: 1024, height: 768 },
] as const;

interface Audit {
  /** Checks the targets inside `root`, at the window as it is. */
  targets(screen: string, root: Locator): Promise<void>;
  /** Checks targets and fit of an open dialog in both windows, and goes back to the first. */
  dialog(screen: string, dialog: Locator): Promise<void>;
  readonly problems: string[];
}

function audit(page: Page): Audit {
  const problems: string[] = [];
  const start = page.viewportSize();
  const targets = async (screen: string, root: Locator) => {
    await expect(root.first()).toBeVisible();
    for (const small of await smallTargets(root)) {
      problems.push(`${screen}: ${small} is smaller than ${MIN_TARGET_PX} px`);
    }
  };
  return {
    problems,
    targets,
    async dialog(screen, dialog) {
      for (const window of WINDOWS) {
        await page.setViewportSize(window);
        await expect(dialog).toBeVisible();
        // A menu is placed by script when the window changes size (kit Popover): measure once
        // the page has drawn the new size, as a person would see it, not in between.
        await page.evaluate(
          () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
        );
        const where = `${screen} at ${window.width} × ${window.height}`;
        for (const problem of await dialogFitProblems(page, dialog)) {
          problems.push(`${where}: ${problem}`);
        }
        await targets(where, dialog);
      }
      if (start) await page.setViewportSize(start);
    },
  };
}

test.describe("Triya Board's own screens by finger and pencil (PRD §2)", () => {
  test.skip(({ browserName }) => browserName !== "webkit", "The iPad project");

  test("the audit notices a small control, a dialog that does not fit, and passes good ones", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.setContent(`
      <div id="small"><button style="width:30px;height:30px">x</button><label style="display:block;height:48px;width:200px"><input type="checkbox"> ok</label></div>
      <div id="good"><button style="width:44px;height:44px">ok</button><a href="#" style="display:inline-block;width:120px;height:48px">ok</a></div>
      <div id="tall" style="position:fixed;top:0;height:1200px;width:300px"></div>
      <div id="clipped" style="position:fixed;top:0;width:300px;height:400px;overflow:hidden"><div style="height:900px"></div></div>
      <div id="scrolls" style="position:fixed;top:0;width:300px;height:400px;overflow:auto"><div style="height:900px"></div></div>`);
    expect(await smallTargets(page.locator("#small"))).toEqual(["x (30 × 30)"]);
    expect(await smallTargets(page.locator("#good"))).toEqual([]);
    expect(await dialogFitProblems(page, page.locator("#tall"))).toEqual(["is 1200 px tall"]);
    expect(await dialogFitProblems(page, page.locator("#clipped"))).toHaveLength(1);
    expect(await dialogFitProblems(page, page.locator("#scrolls"))).toEqual([]);
  });

  test("the home screen, the project tree, its dialogs and the Trash", async ({ page }) => {
    test.setTimeout(120_000);
    const check = audit(page);
    await openEditor(page);
    await leaveBoard(page);
    await createProject(page, { name: "Bridge", prefix: "BR-" });
    await createFolder(page, "project", "Bridge", "Piers");
    await createBoard(page, "folder", "Piers", { title: "Pier 3 detail" });
    await leaveBoard(page);
    await check.targets("home", page.getByTestId("home"));

    await press(page, treeRow(page, "board", "BR-001 Pier 3 detail").getByTestId("tree-actions"));
    await check.dialog("row menu", page.getByTestId("tree-menu"));
    await press(page, page.getByTestId("menu-move"));
    await check.dialog("move dialog", page.getByTestId("move-dialog"));
    await press(page, page.getByTestId("move-dialog").getByRole("button", { name: "Cancel" }));

    await press(page, page.getByTestId("new-project"));
    await check.dialog("project dialog", page.getByTestId("project-dialog"));
    await press(page, page.getByTestId("project-dialog").getByRole("button", { name: "Cancel" }));

    await press(page, page.getByTestId("home-menu"));
    await check.dialog("Home menu", page.getByTestId("home-menu-list"));
    await press(page, page.getByTestId("menu-about"));
    await check.dialog("About", page.getByTestId("about-dialog"));
    await press(page, page.getByTestId("about-close"));

    await press(page, page.getByTestId("backup-status"));
    await check.dialog("backup dialog", page.getByTestId("backup-dialog"));
    await press(page, page.getByTestId("backup-dialog-close"));

    await deleteRow(page, "folder", "Piers");
    await press(page, page.getByTestId("open-trash"));
    await expect(page.getByTestId("trash-entry").first()).toBeVisible();
    await check.targets("Trash", page.getByTestId("trash"));

    expect(check.problems).toEqual([]);
  });

  test("the board: its bar, sheets, the issue dialog and preview, and the revision list", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const check = audit(page);
    await openEditor(page);
    await waitForRevisions(page);
    await check.targets("board bar", page.getByTestId("board-bar"));
    await check.targets("document island", page.getByTestId("document-island"));
    await check.targets("PDF menu", page.getByTestId("pdf-menu"));
    await press(page, page.getByTestId("pdf-menu"));
    await check.targets("PDF menu items", page.getByTestId("pdf-menu-list"));
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("pdf-menu-list")).toHaveCount(0);
    await press(page, page.getByTestId("save-status"));
    await check.targets("status popover", page.getByTestId("status-popover"));
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("status-popover")).toHaveCount(0);

    await openPaperChooser(page);
    await check.dialog("sheet placement", page.getByTestId("paper-dialog"));
    await press(page, page.getByTestId("paper-confirm"));
    await check.dialog("author question", page.getByTestId("author-dialog"));
    await press(page, page.getByTestId("author-skip"));
    await closeDock(page);
    await drawShape(page, "rectangle", { x: 0.5, y: 0.45 }, { x: 0.6, y: 0.55 });

    const sheetList = await openSheetList(page);
    await check.targets("sheet list", sheetList);
    await check.targets("dock tabs", page.locator(".sidebar-triggers"));
    await closeDock(page);
    await expect(sheetList).toHaveCount(0);

    await startIssue(page);
    await check.dialog("issue dialog", page.getByTestId("issue-dialog"));
    await fillIssueDetails(page);
    await previewShown(page);
    await check.dialog("issue preview", page.getByTestId("preview-dialog"));
    await press(page, page.getByTestId("preview-confirm"));
    await expect(page.getByTestId("preview-dialog")).toHaveCount(0, { timeout: 30_000 });

    const revisionList = await openRevisionList(page);
    await check.targets("revision list", revisionList);
    await closeRevisionList(page);

    await press(page, page.getByTestId("board-title"));
    await check.dialog("title and number", page.getByTestId("rename-dialog"));
    await press(page, page.getByTestId("rename-dialog").getByRole("button", { name: "Cancel" }));

    expect(check.problems).toEqual([]);
  });

  test("PDF page insert: the picker, the pages and the crop view; the stamp", async ({ page }) => {
    test.setTimeout(120_000);
    const check = audit(page);
    await openEditor(page);
    await openMainMenu(page);
    await press(page, page.getByTestId("menu-insert-pdf"));
    const dialog = page.getByTestId("insert-pdf-dialog");
    await check.dialog("PDF insert", dialog);
    await openPdfInDialog(page, samplePdf([PAGE.A4, PAGE.A4, PAGE.A1, PAGE.A4]), 4);
    await check.dialog("PDF page picker", dialog);
    await press(page, page.getByTestId("insert-crop-1"));
    await expect(page.getByTestId("insert-crop-canvas")).toHaveAttribute("data-drawn", "true");
    await check.dialog("PDF crop view", dialog);
    await press(page, page.getByTestId("insert-crop-back"));
    await press(page, page.getByTestId("insert-mode-background"));
    await press(page, page.getByTestId("insert-page-1"));
    await press(page, page.getByTestId("insert-confirm"));
    await expect(dialog).toHaveCount(0, { timeout: 30_000 });
    await waitForCanvas(page);
    // The stamp is drawn on the canvas, at the size its paper gives it. A finger takes hold of
    // it and drags it to a clear area (TTL-4), at the zoom the new sheet is shown at.
    const sheet = (await sheetsOnCanvas(page)).at(-1);
    if (!sheet) throw new Error("No sheet was made from the page");
    await tapTool(page, "selection");
    const start = await stampFrame(page, sheet.id);
    await touchDrag(
      page,
      { x: start.x + start.width * 0.85, y: start.y + start.height / 2 },
      { x: sheet.x + sheet.width * 0.3, y: sheet.y + sheet.height * 0.2 },
    );
    await expect
      .poll(async () => (await stampFrame(page, sheet.id)).y, { message: "the stamp moved" })
      .toBeLessThan(start.y - sheet.height * 0.3);
    expect(check.problems).toEqual([]);
  });

  test("upright, the document island is in a row of its own below the canvas: the title can be read, nothing runs off or covers the drawing", async ({
    page,
  }) => {
    await openEditor(page);
    // A long title: the island's row gives it room to be read, shortened only at its end.
    await press(page, page.getByTestId("board-title"));
    await page.getByTestId("rename-input").fill(LONG_TITLE);
    await press(page, page.getByTestId("rename-save"));
    await expect(page.getByTestId("board-title")).toContainText("Ground floor");
    for (const window of [
      { width: 768, height: 1024 },
      { width: 810, height: 1080 },
    ]) {
      await page.setViewportSize(window);
      const island = page.getByTestId("document-island");
      await expect(island).toBeInViewport({ ratio: 1 });
      await expect(page.getByTestId("pdf-menu")).toBeInViewport({ ratio: 1 });
      await expect(page.getByTestId("backup-status")).toBeInViewport({ ratio: 1 });
      await expect(page.getByTestId("view-group")).toBeInViewport({ ratio: 1 });
      await expect
        .poll(async () => (await page.getByTestId("board-title").boundingBox())?.width ?? 0)
        .toBeGreaterThan(160);
      // Below the canvas, not over it: under Excalidraw's own bottom row (zoom, undo and help)
      // and under the canvas itself, so it covers nothing of the drawing.
      for (const row of [island, page.getByTestId("pdf-menu")]) {
        const box = await row.boundingBox();
        const help = await page.getByTestId("help-button").boundingBox();
        expect(help, "the help button is on screen").not.toBeNull();
        const canvas = await page.getByTestId("board-canvas").boundingBox();
        expect(box?.y ?? 0).toBeGreaterThanOrEqual((help?.y ?? 0) + (help?.height ?? 0));
        expect(box?.y ?? 0).toBeGreaterThanOrEqual((canvas?.y ?? 0) + (canvas?.height ?? 0));
      }
    }
  });

  test("the library, the backup status and the About panel on a board", async ({ page }) => {
    const check = audit(page);
    await openEditor(page);
    const panel = await openLibrary(page);
    await check.targets("library", panel);
    // The open dock covers the right of the bottom bar on an upright iPad, so the backup
    // status, always on screen (STO-3), is under the dock too.
    const statusInDock = page.getByTestId("dock-backup-status");
    await expect(statusInDock).toBeInViewport({ ratio: 1 });
    await check.targets("backup status in the dock", statusInDock);
    await closeDock(page);
    await expect(libraryPanel(page)).toHaveCount(0);

    await check.targets("backup status", page.getByTestId("backup-status"));
    await openMainMenu(page);
    await press(page, page.getByTestId("menu-about"));
    await check.dialog("About", page.getByTestId("about-dialog"));
    expect(check.problems).toEqual([]);
  });
});
