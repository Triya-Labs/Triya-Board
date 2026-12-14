import type { Page } from "@playwright/test";
import {
  andWaitForSave,
  boardPath,
  drawShape,
  elementTypes,
  openEditor,
  waitForCanvas,
} from "./canvas.ts";
import { expect, press, test } from "./fixtures.ts";
import {
  createBoard,
  createFolder,
  createProject,
  gotoHome,
  leaveBoard,
  startAtHome,
  storedRows,
  treeRow,
} from "./home.ts";
import { minTarget } from "./touchAudit.ts";

async function expectTouchTarget(page: Page, testId: string): Promise<void> {
  // 44 px by touch, 36 px with a mouse (UI-3, DECISIONS D-050).
  const target = await minTarget(page);
  const box = await page.getByTestId(testId).first().boundingBox();
  expect(box?.height, `${testId} height`).toBeGreaterThanOrEqual(target);
  expect(box?.width, `${testId} width`).toBeGreaterThanOrEqual(target);
}

test.describe("HOME-1: the home shows recent boards, the project tree and Quick sketch", () => {
  test("recent boards come first, most recently opened on top, each with its place", async ({
    page,
  }) => {
    await startAtHome(page);
    await createProject(page, { name: "Plant", prefix: "PL-" });
    await createFolder(page, "project", "Plant", "Area 1");
    await createBoard(page, "folder", "Area 1", { title: "Layout" });
    await leaveBoard(page);
    await createBoard(page, "project", "Plant", { title: "Overview" });
    await leaveBoard(page);

    // Home opens on Recent, beside the Explorer (UI-18).
    await expect(page.getByRole("heading", { name: /^Recent/ })).toBeVisible();
    await expect(page.getByTestId("nav-recent")).toHaveAttribute("aria-current", "page");
    await expect(page.getByTestId("quick-sketch")).toBeVisible();
    await expect(page.getByTestId("project-tree")).toBeVisible();

    const recent = page.getByTestId("board-link");
    await expect(recent).toHaveText([
      /PL-002\s*Overview\s*Plant\s*Opened Today/,
      /PL-001\s*Layout\s*Plant \/ Area 1\s*Opened Today/,
      /Untitled sketch\s*Unfiled\s*Opened Today/,
    ]);

    // Opening an older board moves it to the top.
    await press(page, recent.nth(2));
    await waitForCanvas(page);
    await leaveBoard(page);
    await expect(recent.first()).toContainText("Untitled sketch");
    await expect(recent.nth(1)).toContainText(/PL-002\s*Overview/);
  });

  test("the recent list is short; every board is in the tree", async ({ page }) => {
    await startAtHome(page);
    for (let count = 0; count < 9; count += 1) {
      await press(page, page.getByTestId("quick-sketch"));
      await waitForCanvas(page);
      await leaveBoard(page);
    }
    await expect(page.getByTestId("board-link")).toHaveCount(8);
    await expect(page.getByTestId("tree-board")).toHaveCount(10);
    await expect(
      treeRow(page, "project", "Unfiled").getByTestId("tree-toggle"),
    ).toHaveAccessibleName("Unfiled, 10 boards");
  });

  test("everything on the home screen and in its dialogs is a comfortable touch target", async ({
    page,
  }) => {
    await startAtHome(page);
    await createProject(page, { name: "Plant" });
    await createFolder(page, "project", "Plant", "Area 1");
    for (const id of [
      "open-trash",
      "open-file",
      "quick-sketch",
      "search-input",
      "new-project",
      "tree-toggle",
      "tree-actions",
      "tree-link",
      "board-link",
      "card-actions",
      "nav-recent",
      "nav-all",
      "home-menu",
      "quick-filters",
      "sort-button",
    ]) {
      await expectTouchTarget(page, id);
    }

    for (const id of [
      "tree-new-board",
      "explorer-new-folder",
      "explorer-new-board",
      "explorer-collapse-all",
      "explorer-sort",
      "explorer-filter",
      "explorer-select",
    ]) {
      await expectTouchTarget(page, id);
    }

    // The menu of a row, and the dialogs and fields it leads to.
    await press(page, treeRow(page, "folder", "Area 1").getByTestId("tree-actions"));
    for (const id of ["menu-new-board", "menu-rename", "menu-move", "menu-delete"]) {
      await expectTouchTarget(page, id);
    }
    await press(page, page.getByTestId("menu-move"));
    for (const id of ["move-destination", "move-confirm", "move-new-folder"]) {
      await expectTouchTarget(page, id);
    }
    await press(page, page.getByTestId("move-dialog").getByRole("button", { name: "Cancel" }));

    await press(page, treeRow(page, "folder", "Area 1").getByTestId("tree-actions"));
    await press(page, page.getByTestId("menu-new-board"));
    for (const id of ["inline-edit-input", "inline-edit-keep", "inline-edit-cancel"]) {
      await expectTouchTarget(page, id);
    }
    await press(page, page.getByTestId("inline-edit-cancel"));
    await expect(page.getByTestId("tree-new")).toHaveCount(0);

    await press(page, page.getByTestId("new-project"));
    for (const id of [
      "project-name",
      "project-prefix",
      "scheme-letters",
      "scheme-custom",
      "project-save",
    ]) {
      await expectTouchTarget(page, id);
    }
  });
});

test.describe("HOME-4: the installed app's shortcut starts a new quick sketch", () => {
  test("the manifest has a “New quick sketch” shortcut", async ({ page, request }) => {
    await page.goto("/");
    const href = await page.locator('link[rel="manifest"]').getAttribute("href");
    const response = await request.get(href ?? "");
    expect(response.ok()).toBe(true);
    const manifest = (await response.json()) as {
      shortcuts?: { name: string; short_name?: string; url: string; icons?: { src: string }[] }[];
    };
    expect(manifest.shortcuts).toHaveLength(1);
    const [shortcut] = manifest.shortcuts ?? [];
    expect(shortcut).toMatchObject({ name: "New quick sketch", url: "/?action=quick-sketch" });
    // Its icon is one of the app's own files.
    for (const icon of shortcut?.icons ?? []) {
      expect((await request.get(icon.src)).ok(), icon.src).toBe(true);
    }
    expect(shortcut?.icons?.length).toBeGreaterThan(0);
  });

  test("/?action=quick-sketch opens a new blank board in Unfiled, once", async ({ page }) => {
    await openEditor(page);
    const first = boardPath(page);
    await andWaitForSave(page, () => drawShape(page, "rectangle"));
    await gotoHome(page);

    await page.goto("/?action=quick-sketch");
    await waitForCanvas(page);
    const sketch = boardPath(page);
    expect(sketch).not.toBe(first);
    expect(new URL(page.url()).search).toBe("");
    expect(await elementTypes(page)).toEqual([]);
    const boards = await storedRows(page, "boards");
    expect(boards).toHaveLength(2);
    expect(boards.find((board) => `/b/${board.id}` === sketch)).toMatchObject({
      projectId: "unfiled",
      folderId: null,
      title: "Untitled sketch",
    });

    // A reload shows the same board, and going back does not make another one.
    await page.reload();
    await waitForCanvas(page);
    expect(boardPath(page)).toBe(sketch);
    await page.goBack();
    await expect(page.getByTestId("home")).toBeVisible();
    await expect(page.getByTestId("board-link")).toHaveCount(2);
    expect(await storedRows(page, "boards")).toHaveLength(2);
  });

  test("on a first launch the shortcut leads to one blank board, not two", async ({ page }) => {
    await page.goto("/?action=quick-sketch");
    await waitForCanvas(page);
    expect(await elementTypes(page)).toEqual([]);
    await leaveBoard(page);
    await expect(page.getByTestId("board-link")).toHaveCount(1);
    expect(await storedRows(page, "boards")).toHaveLength(1);
  });
});
