import { boardPath, openEditor, waitForCanvas } from "./canvas.ts";
import { expect, press, test } from "./fixtures.ts";
import {
  createBoard,
  createProject,
  deleteRow,
  keepInlineName,
  leaveBoard,
  newItemField,
  rowAction,
  startAtHome,
  startNewBoard,
  storedRows,
  treeRow,
} from "./home.ts";

test.describe("DOC-2: a new board in a project with a prefix is offered the next free number", () => {
  test("prefix SK- suggests SK-001, then the next free number, and the suggestion can be changed", async ({
    page,
  }) => {
    await startAtHome(page);
    await createProject(page, { name: "Sketches", prefix: "SK-" });

    // The new board's title is typed in place; its number is shown beside it (TREE-2).
    await startNewBoard(page, "project", "Sketches");
    await expect(page.getByTestId("new-board-number")).toHaveText("SK-001");
    await expect(page.getByTestId("new-board-hint")).toContainText(
      "SK-001 is the next free number",
    );
    await expect(page.getByTestId("new-board-hint")).toContainText("in Sketches");
    await keepInlineName(page, newItemField(page), "First");
    await waitForCanvas(page);
    await expect(page.getByTestId("board-number")).toHaveText("SK-001");
    await leaveBoard(page);

    // The next one is SK-002. It is only a suggestion: this board takes SK-010 instead, in
    // "Title and number".
    await startNewBoard(page, "project", "Sketches");
    await expect(page.getByTestId("new-board-number")).toHaveText("SK-002");
    await keepInlineName(page, newItemField(page), "Second");
    await waitForCanvas(page);
    await press(page, page.getByTestId("board-title"));
    await expect(page.getByTestId("number-input")).toHaveValue("SK-002");
    await page.getByTestId("number-input").fill("SK-010");
    await expect(page.getByTestId("number-hint")).toHaveCount(0);
    await press(page, page.getByTestId("rename-save"));
    await expect(page.getByTestId("rename-dialog")).toHaveCount(0);
    await leaveBoard(page);
    await expect(treeRow(page, "board", "SK-010 Second")).toBeVisible();

    // Numbers go on from the highest. A board in the Trash still holds its number, so that
    // restoring it cannot create a clash nobody was told about.
    await deleteRow(page, "board", "SK-010 Second");
    await startNewBoard(page, "project", "Sketches");
    await expect(page.getByTestId("new-board-number")).toHaveText("SK-011");
  });

  test("without a prefix nothing is suggested, and a board needs no number", async ({ page }) => {
    await startAtHome(page);
    await createProject(page, { name: "Plain" });
    await startNewBoard(page, "project", "Plain");
    await expect(page.getByTestId("new-board-number")).toHaveCount(0);
    await expect(page.getByTestId("new-board-hint")).not.toContainText("next free number");
    await keepInlineName(page, newItemField(page), "No number");
    await waitForCanvas(page);
    await expect(page.getByTestId("board-number")).toHaveCount(0);
    await expect(page.getByTestId("board-title")).toHaveText("No number");
    const [board] = (await storedRows(page, "boards")).filter((row) => row.title === "No number");
    expect(board?.number).toBeNull();
    // Nor is one offered later.
    await press(page, page.getByTestId("board-title"));
    await expect(page.getByTestId("number-input")).toHaveValue("");
    await expect(page.getByTestId("number-hint")).toHaveCount(0);
    await expect(page.getByTestId("number-suggest")).toHaveCount(0);
  });
});

test.describe("DOC-3: a duplicate number within a project warns and does not block", () => {
  test("a number that is taken shows who has it, and can be kept", async ({ page }) => {
    await startAtHome(page);
    await createProject(page, { name: "Sketches", prefix: "SK-" });
    await createBoard(page, "project", "Sketches", { title: "First" });
    await leaveBoard(page);

    await createBoard(page, "project", "Sketches", { title: "Twin" });
    await press(page, page.getByTestId("board-title"));
    await expect(page.getByTestId("number-warning")).toHaveCount(0);
    await page.getByTestId("number-input").fill("sk-001");
    await expect(page.getByTestId("number-warning")).toContainText(
      "is already the number of “First”",
    );
    await press(page, page.getByTestId("rename-save"));
    await expect(page.getByTestId("rename-dialog")).toHaveCount(0);
    await leaveBoard(page);

    await expect(treeRow(page, "board", "SK-001 First")).toBeVisible();
    await expect(treeRow(page, "board", "sk-001 Twin")).toBeVisible();

    // The same number in another project is no duplicate.
    await createProject(page, { name: "Other" });
    await createBoard(page, "project", "Other", { title: "Elsewhere" });
    await press(page, page.getByTestId("board-title"));
    await page.getByTestId("number-input").fill("SK-001");
    await expect(page.getByTestId("number-warning")).toHaveCount(0);
  });
});

test.describe("DOC-1: each board has a title and an optional document number", () => {
  test("title and number are edited on the board, with the next free number on offer", async ({
    page,
  }) => {
    await startAtHome(page);
    await createProject(page, { name: "Sketches", prefix: "SK-" });
    await createBoard(page, "project", "Sketches", { title: "First" });
    await leaveBoard(page);
    const board = await createBoard(page, "project", "Sketches", { title: "Draft", number: "" });
    await expect(page.getByTestId("board-number")).toHaveCount(0);

    await press(page, page.getByTestId("board-title"));
    await expect(page.getByTestId("rename-dialog")).toBeVisible();
    await expect(page.getByTestId("rename-input")).toHaveValue("Draft");
    await expect(page.getByTestId("number-input")).toHaveValue("");
    // A board that has no number yet is offered the next free one; it is not filled in unasked.
    await press(page, page.getByTestId("number-suggest"));
    await expect(page.getByTestId("number-input")).toHaveValue("SK-002");
    // Its own number is not a clash with itself; another board's is.
    await expect(page.getByTestId("number-warning")).toHaveCount(0);
    await page.getByTestId("number-input").fill("SK-001");
    await expect(page.getByTestId("number-warning")).toBeVisible();
    await page.getByTestId("number-input").fill("SK-002");
    await page.getByTestId("rename-input").fill("Skid layout");
    await press(page, page.getByTestId("rename-save"));
    await expect(page.getByTestId("rename-dialog")).toHaveCount(0);
    await expect(page.getByTestId("board-number")).toHaveText("SK-002");
    await expect(page.getByTestId("board-title")).toContainText("Skid layout");

    await openEditor(page, board);
    await expect(page.getByTestId("board-number")).toHaveText("SK-002");
    await expect(page.getByTestId("board-title")).toContainText("Skid layout");
    expect(boardPath(page)).toBe(board);
  });

  test("title and number are edited from the home screen, and the number can be removed", async ({
    page,
  }) => {
    await startAtHome(page);
    await rowAction(page, "board", "Untitled sketch", "details");
    await expect(page.getByTestId("rename-dialog")).toBeVisible();
    await page.getByTestId("rename-input").fill("Valve pit");
    await page.getByTestId("number-input").fill("VP-12");
    await press(page, page.getByTestId("rename-save"));
    await expect(treeRow(page, "board", "VP-12 Valve pit")).toBeVisible();

    await rowAction(page, "board", "VP-12 Valve pit", "details");
    await expect(page.getByTestId("number-input")).toHaveValue("VP-12");
    await expect(page.getByTestId("number-warning")).toHaveCount(0);
    await page.getByTestId("number-input").fill("");
    await press(page, page.getByTestId("rename-save"));
    await expect(treeRow(page, "board", "Valve pit")).toBeVisible();
    await expect(treeRow(page, "board", "VP-12 Valve pit")).toHaveCount(0);
  });
});
