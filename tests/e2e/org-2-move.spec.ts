import { boardPath, waitForCanvas } from "./canvas.ts";
import { expect, press, test } from "./fixtures.ts";
import {
  createBoard,
  createFolder,
  createProject,
  leaveBoard,
  moveDestination,
  moveTo,
  rowAction,
  startAtHome,
  storedRows,
  treeOutline,
  treeRow,
} from "./home.ts";

test.describe("ORG-2: boards and folders can be moved between folders, projects and Unfiled", () => {
  test("a board moves between a project, a folder and Unfiled; its title and number are unchanged", async ({
    page,
  }) => {
    await startAtHome(page);
    await createProject(page, { name: "Pump Station", prefix: "PS-" });
    await createFolder(page, "project", "Pump Station", "Sketches");
    const board = await createBoard(page, "project", "Pump Station", {
      title: "Flange",
      number: "PS-007",
    });
    await leaveBoard(page);
    const [before] = (await storedRows(page, "boards")).filter((row) => row.title === "Flange");

    // Into a folder of the same project. The place it is in now is shown and cannot be chosen.
    await rowAction(page, "board", "PS-007 Flange", "move");
    await expect(moveDestination(page, "Pump Station")).toHaveAttribute(
      "data-unavailable",
      "current",
    );
    await expect(page.getByTestId("move-confirm")).toBeDisabled();
    await press(page, moveDestination(page, "Sketches"));
    await expect(moveDestination(page, "Sketches")).toHaveAttribute("data-checked", "true");
    await press(page, page.getByTestId("move-confirm"));
    await expect(page.getByTestId("move-dialog")).toHaveCount(0);
    await expect
      .poll(() => treeOutline(page))
      .toEqual([
        "Unfiled",
        "  Untitled sketch",
        "Pump Station",
        "  [Sketches]",
        "    PS-007 Flange",
      ]);

    // Out of the project, to Unfiled.
    await moveTo(page, "board", "PS-007 Flange", "Unfiled");
    await expect
      .poll(() => treeOutline(page))
      .toEqual(["Unfiled", "  PS-007 Flange", "  Untitled sketch", "Pump Station", "  [Sketches]"]);

    // And back into the project itself.
    await moveTo(page, "board", "PS-007 Flange", "Pump Station");
    await expect
      .poll(() => treeOutline(page))
      .toEqual(["Unfiled", "  Untitled sketch", "Pump Station", "  [Sketches]", "  PS-007 Flange"]);

    // After a reload it is where it was put, and it is the same board with the same identity.
    await page.reload();
    await expect(treeRow(page, "board", "PS-007 Flange")).toHaveAttribute("data-depth", "1");
    const [after] = (await storedRows(page, "boards")).filter((row) => row.title === "Flange");
    expect(after).toMatchObject({
      id: before?.id,
      title: "Flange",
      number: "PS-007",
      projectId: before?.projectId,
      folderId: null,
    });

    await press(page, treeRow(page, "board", "PS-007 Flange").getByTestId("tree-link"));
    await waitForCanvas(page);
    expect(boardPath(page)).toBe(board);
    await expect(page.getByTestId("board-number")).toHaveText("PS-007");
    await expect(page.getByTestId("board-title")).toContainText("Flange");
  });

  test("a folder moves with everything in it, and cannot be moved into itself", async ({
    page,
  }) => {
    await startAtHome(page);
    await createProject(page, { name: "Plant" });
    await createProject(page, { name: "Yard" });
    await createFolder(page, "project", "Plant", "Area 1");
    await createFolder(page, "folder", "Area 1", "Details");
    await createBoard(page, "folder", "Details", { title: "Nozzle" });
    await leaveBoard(page);
    await createBoard(page, "folder", "Area 1", { title: "Layout" });
    await leaveBoard(page);

    await rowAction(page, "folder", "Area 1", "move");
    // Not into itself, not into a folder inside it, and not to where it already is.
    for (const name of ["Area 1", "Details"]) {
      await expect(moveDestination(page, name)).toHaveAttribute(
        "data-unavailable",
        "inside-itself",
      );
      await expect(moveDestination(page, name).locator("input")).toBeDisabled();
    }
    await expect(moveDestination(page, "Plant")).toHaveAttribute("data-unavailable", "current");
    await press(page, moveDestination(page, "Yard"));
    await press(page, page.getByTestId("move-confirm"));

    const moved = [
      "Unfiled",
      "  Untitled sketch",
      "Plant",
      "Yard",
      "  [Area 1]",
      "    [Details]",
      "      Nozzle",
      "    Layout",
    ];
    await expect.poll(() => treeOutline(page)).toEqual(moved);
    await page.reload();
    await expect(page.getByTestId("home")).toBeVisible();
    expect(await treeOutline(page)).toEqual(moved);

    // A folder can also go inside another folder, and to Unfiled.
    await createFolder(page, "project", "Unfiled", "Archive");
    await moveTo(page, "folder", "Details", "Archive");
    await expect
      .poll(() => treeOutline(page))
      .toEqual([
        "Unfiled",
        "  [Archive]",
        "    [Details]",
        "      Nozzle",
        "  Untitled sketch",
        "Plant",
        "Yard",
        "  [Area 1]",
        "    Layout",
      ]);
  });
});

test.describe("ORG-3: a move keeps title and number, and warns about a number clash", () => {
  test("moving a board into a project where its number exists shows the warning and completes", async ({
    page,
  }) => {
    await startAtHome(page);
    await createProject(page, { name: "Plant", prefix: "SK-" });
    await createProject(page, { name: "Yard" });
    await createBoard(page, "project", "Plant", { title: "Pump", number: "SK-001" });
    await leaveBoard(page);
    await createBoard(page, "project", "Unfiled", { title: "Loose sketch", number: "SK-001" });
    await leaveBoard(page);

    await rowAction(page, "board", "SK-001 Loose sketch", "move");
    // A place where the number is free gets no warning.
    await press(page, moveDestination(page, "Yard"));
    await expect(page.getByTestId("move-confirm")).toBeEnabled();
    await expect(page.getByTestId("move-warning")).toHaveCount(0);
    // The project that already has SK-001 gets one, and the move is still on offer.
    await press(page, moveDestination(page, "Plant"));
    await expect(page.getByTestId("move-warning")).toContainText("SK-001 is already used in Plant");
    await expect(page.getByTestId("move-confirm")).toBeEnabled();
    await press(page, page.getByTestId("move-confirm"));
    await expect(page.getByTestId("move-dialog")).toHaveCount(0);

    await expect
      .poll(() => treeOutline(page))
      .toEqual([
        "Unfiled",
        "  Untitled sketch",
        "Plant",
        "  SK-001 Loose sketch",
        "  SK-001 Pump",
        "Yard",
      ]);
    // Both boards kept their numbers: nothing was renumbered behind the user's back.
    const numbers = (await storedRows(page, "boards"))
      .filter((row) => row.title !== "Untitled sketch")
      .map((row) => `${row.number} ${row.title}`)
      .sort();
    expect(numbers).toEqual(["SK-001 Loose sketch", "SK-001 Pump"]);
  });

  test("moving a folder warns about the numbers of the boards inside it", async ({ page }) => {
    await startAtHome(page);
    await createProject(page, { name: "Plant" });
    await createBoard(page, "project", "Plant", { title: "Pump", number: "P-1" });
    await leaveBoard(page);
    await createFolder(page, "project", "Unfiled", "Batch");
    await createBoard(page, "folder", "Batch", { title: "Copy of pump", number: "P-1" });
    await leaveBoard(page);

    await rowAction(page, "folder", "Batch", "move");
    await press(page, moveDestination(page, "Plant"));
    await expect(page.getByTestId("move-warning")).toContainText("P-1 is already used in Plant");
    await press(page, page.getByTestId("move-confirm"));
    await expect
      .poll(() => treeOutline(page))
      .toEqual([
        "Unfiled",
        "  Untitled sketch",
        "Plant",
        "  [Batch]",
        "    P-1 Copy of pump",
        "  P-1 Pump",
      ]);
  });
});
