import { andWaitForSave, boardPath, openEditor, typeText, waitForCanvas } from "./canvas.ts";
import { expect, press, test } from "./fixtures.ts";
import {
  createBoard,
  createFolder,
  createProject,
  deleteRow,
  leaveBoard,
  openTrash,
  trashEntry,
} from "./home.ts";
import { minTarget } from "./touchAudit.ts";

test.describe("SRCH-1: one search over titles, document numbers and the text on boards", () => {
  test("search finds a board by title, by number, and by a word typed on its canvas", async ({
    page,
  }) => {
    // Three boards in three places: Unfiled, a project, and a folder of that project.
    await openEditor(page);
    const sketch = boardPath(page);
    await andWaitForSave(page, () => typeText(page, "Suction strainer DN150"));
    await leaveBoard(page);
    await createProject(page, { name: "Plant", prefix: "PL-" });
    await createFolder(page, "project", "Plant", "Utilities");
    const tower = await createBoard(page, "folder", "Utilities", {
      title: "Cooling tower",
      number: "PL-204",
    });
    await leaveBoard(page);
    await createBoard(page, "project", "Plant", { title: "Pump skid", number: "PL-300" });
    await leaveBoard(page);

    const search = page.getByTestId("search-input");
    const hits = page.getByTestId("search-hit");

    // By title, whatever the capitals.
    await search.fill("cooling");
    await expect(hits).toHaveCount(1);
    await expect(hits).toHaveAttribute("data-matched", "title");
    await expect(hits).toContainText("Cooling tower");
    // A result says where the board is.
    await expect(hits).toContainText("Plant / Utilities");
    expect(await hits.getAttribute("href")).toBe(tower);

    // By document number.
    await search.fill("PL-204");
    await expect(hits).toHaveCount(1);
    await expect(hits).toHaveAttribute("data-matched", "number");
    await expect(hits).toContainText("Cooling tower");
    await search.fill("pl-");
    await expect(hits).toHaveCount(2);

    // By a word written on the canvas, with the text around it.
    await search.fill("strainer");
    await expect(hits).toHaveCount(1);
    await expect(hits).toHaveAttribute("data-matched", "text");
    await expect(hits).toContainText("Untitled sketch");
    await expect(page.getByTestId("search-snippet")).toContainText("suction strainer dn150");

    // Every word must be found, in any of the three places.
    await search.fill("tower pl-204");
    await expect(hits).toHaveCount(1);
    await search.fill("tower strainer");
    await expect(hits).toHaveCount(0);
    await expect(page.getByTestId("search-empty")).toContainText("tower strainer");

    // The results take the main pane while the search is in use, and give it back. The
    // Explorer stays on the left (UI-18).
    await expect(page.getByTestId("search-count")).toHaveText("0 boards found");
    await expect(page.getByTestId("project-tree")).toBeVisible();
    await press(page, page.getByTestId("search-clear"));
    await expect(search).toHaveValue("");
    await expect(page.getByTestId("collection-heading")).toContainText("Recent");

    // A result opens its board.
    await search.fill("strainer");
    await press(page, hits);
    await waitForCanvas(page);
    expect(boardPath(page)).toBe(sketch);
  });

  test("boards in the Trash are not found, and are found again once restored", async ({ page }) => {
    await openEditor(page);
    await leaveBoard(page);
    await createBoard(page, "project", "Unfiled", { title: "Valve pit" });
    await andWaitForSave(page, () => typeText(page, "Gate valve"));
    await leaveBoard(page);

    const search = page.getByTestId("search-input");
    await search.fill("valve");
    await expect(page.getByTestId("search-hit")).toHaveCount(1);
    await press(page, page.getByTestId("search-clear"));

    await deleteRow(page, "board", "Valve pit");
    await search.fill("valve");
    await expect(page.getByTestId("search-empty")).toBeVisible();
    await search.fill("gate");
    await expect(page.getByTestId("search-empty")).toBeVisible();
    await press(page, page.getByTestId("search-clear"));

    await openTrash(page);
    await press(page, trashEntry(page, "Valve pit").getByTestId("trash-restore"));
    await expect(trashEntry(page, "Valve pit")).toHaveCount(0);
    await press(page, page.getByTestId("trash-home"));
    await page.getByTestId("search-input").fill("gate");
    await expect(page.getByTestId("search-hit")).toHaveCount(1);
  });

  test("the search box and its results are comfortable touch targets", async ({ page }) => {
    // 44 px by touch, 36 px with a mouse (UI-3, DECISIONS D-050).
    const target = await minTarget(page);
    await openEditor(page);
    await leaveBoard(page);
    await page.getByTestId("search-input").fill("untitled");
    for (const id of ["search-input", "search-clear", "search-hit"]) {
      const box = await page.getByTestId(id).first().boundingBox();
      expect(box?.height, id).toBeGreaterThanOrEqual(target);
      expect(box?.width, id).toBeGreaterThanOrEqual(target);
    }
  });
});
