import { boardPath, waitForCanvas } from "./canvas.ts";
import { expect, press, test } from "./fixtures.ts";
import {
  createBoard,
  createFolder,
  createProject,
  gotoHome,
  keepInlineName,
  leaveBoard,
  openRowMenu,
  rowAction,
  startAtHome,
  treeOutline,
  treeRow,
  waitForFoldedCount,
} from "./home.ts";

test.describe("ORG-1: projects contain folders nested to any depth, which contain boards", () => {
  test("create a project, folders three deep and a board; after a reload the tree is intact", async ({
    page,
  }) => {
    await startAtHome(page);
    await createProject(page, { name: "Pump Station" });
    await createFolder(page, "project", "Pump Station", "Sketches");
    await createFolder(page, "folder", "Sketches", "Piping");
    await createFolder(page, "folder", "Piping", "Details");
    const board = await createBoard(page, "folder", "Details", { title: "Flange" });
    await leaveBoard(page);

    const expected = [
      "Unfiled",
      "  Untitled sketch",
      "Pump Station",
      "  [Sketches]",
      "    [Piping]",
      "      [Details]",
      "        Flange",
    ];
    expect(await treeOutline(page)).toEqual(expected);

    await page.reload();
    await expect(page.getByTestId("home")).toBeVisible();
    expect(await treeOutline(page)).toEqual(expected);

    // The board in the deepest folder opens from the tree.
    await press(page, treeRow(page, "board", "Flange").getByTestId("tree-link"));
    await waitForCanvas(page);
    expect(boardPath(page)).toBe(board);
    await expect(page.getByTestId("board-title")).toHaveText("Flange");
  });

  test("folders and boards can be made at every level, in Unfiled too", async ({ page }) => {
    await startAtHome(page);
    await createFolder(page, "project", "Unfiled", "Ideas");
    await createBoard(page, "folder", "Ideas", { title: "Napkin sketch" });
    await leaveBoard(page);
    await createProject(page, { name: "Plant" });
    await createBoard(page, "project", "Plant", { title: "Overview" });
    await leaveBoard(page);
    await createFolder(page, "project", "Plant", "Area 2");
    await createFolder(page, "project", "Plant", "Area 10");

    // Folders before boards, names in the order people expect: 2 before 10.
    expect(await treeOutline(page)).toEqual([
      "Unfiled",
      "  [Ideas]",
      "    Napkin sketch",
      "  Untitled sketch",
      "Plant",
      "  [Area 2]",
      "  [Area 10]",
      "  Overview",
    ]);
  });

  test("a folder can be renamed, and folding a folder or a project is remembered", async ({
    page,
  }) => {
    await startAtHome(page);
    await createProject(page, { name: "Plant" });
    await createFolder(page, "project", "Plant", "Draft");
    await createBoard(page, "folder", "Draft", { title: "Layout" });
    await leaveBoard(page);

    await rowAction(page, "folder", "Draft", "rename");
    await keepInlineName(
      page,
      page.getByTestId("tree-rename-field").getByTestId("inline-edit-input"),
      "Issued",
    );
    await expect(treeRow(page, "folder", "Issued")).toBeVisible();
    await expect(treeRow(page, "folder", "Draft")).toHaveCount(0);

    // The chevron folds (D-048).
    const issued = treeRow(page, "folder", "Issued");
    await expect(issued).toHaveAttribute("aria-expanded", "true");
    await press(page, issued.getByTestId("tree-fold"));
    await expect(issued).toHaveAttribute("aria-expanded", "false");
    await expect(treeRow(page, "board", "Layout")).toHaveCount(0);
    await press(page, treeRow(page, "project", "Unfiled").getByTestId("tree-fold"));
    await expect(treeRow(page, "board", "Untitled sketch")).toHaveCount(0);

    // Folding shows at once and is written a moment later; the reload waits for the write.
    await waitForFoldedCount(page, 2);
    await gotoHome(page);
    expect(await treeOutline(page)).toEqual(["Unfiled", "Plant", "  [Issued]"]);
    // Folded, the folder still says how many boards it holds.
    await expect(treeRow(page, "folder", "Issued").getByTestId("tree-toggle")).toHaveAccessibleName(
      "Issued, 1 board",
    );
    // A click on a folded folder chooses it and opens it.
    await press(page, treeRow(page, "folder", "Issued").getByTestId("tree-toggle"));
    await expect(treeRow(page, "board", "Layout")).toBeVisible();
  });
});

test.describe("ORG-4: Unfiled is a built-in project", () => {
  test("Unfiled cannot be renamed, changed or deleted; other projects can", async ({ page }) => {
    await startAtHome(page);
    await createProject(page, { name: "Plant" });

    const menu = await openRowMenu(page, "project", "Unfiled");
    await expect(menu.getByTestId("menu-new-board")).toBeVisible();
    await expect(menu.getByTestId("menu-new-folder")).toBeVisible();
    await expect(menu.getByTestId("menu-settings")).toHaveCount(0);
    await expect(menu.getByTestId("menu-rename")).toHaveCount(0);
    await expect(menu.getByTestId("menu-delete")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);

    await openRowMenu(page, "project", "Plant");
    await expect(menu.getByTestId("menu-settings")).toBeVisible();
    await expect(menu.getByTestId("menu-rename")).toBeVisible();
    await expect(menu.getByTestId("menu-delete")).toBeVisible();
  });

  test("a project's settings: name, number prefix and revision scheme", async ({ page }) => {
    await startAtHome(page);
    await createProject(page, { name: "Plant", prefix: "SK-", scheme: "p-numbers" });

    await rowAction(page, "project", "Plant", "settings");
    await expect(page.getByTestId("project-name")).toHaveValue("Plant");
    await expect(page.getByTestId("project-prefix")).toHaveValue("SK-");
    await expect(page.getByTestId("scheme-p-numbers")).toHaveAttribute("data-checked", "true");
    await expect(page.getByTestId("scheme-example")).toContainText("P1, P2, P3");

    await page.getByTestId("project-name").fill("Plant 2");
    await press(page, page.getByTestId("scheme-custom"));
    await page.getByTestId("project-custom-labels").fill("Draft, IFR, IFC");
    await expect(page.getByTestId("scheme-example")).toContainText("Draft, IFR, IFC");
    await press(page, page.getByTestId("project-save"));
    await expect(treeRow(page, "project", "Plant 2")).toBeVisible();

    await page.reload();
    await rowAction(page, "project", "Plant 2", "settings");
    await expect(page.getByTestId("scheme-custom")).toHaveAttribute("data-checked", "true");
    await expect(page.getByTestId("project-custom-labels")).toHaveValue("Draft, IFR, IFC");
    for (const scheme of ["letters", "numbers", "p-numbers", "custom"]) {
      await expect(page.getByTestId(`scheme-${scheme}`)).toBeVisible();
    }
  });
});
