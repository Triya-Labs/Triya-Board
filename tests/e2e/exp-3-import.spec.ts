import { chooseZipToImport, exportedZip, unzip, withoutSavePicker, zip } from "./backup.ts";
import { andWaitForSave, drawShape, typeText } from "./canvas.ts";
import { expect, press, test } from "./fixtures.ts";
import {
  createBoard,
  createFolder,
  createProject,
  leaveBoard,
  rowAction,
  startAtHome,
  storedRows,
  treeOutline,
  treeRow,
} from "./home.ts";

/**
 * EXP-3: a Triya Board zip is shown, then imported as a copy with new ids, never merged. A zip
 * that is not one, or that comes from a newer format, is refused and changes nothing.
 */

test.describe("EXP-3: import always copies", () => {
  test.beforeEach(async ({ page }) => {
    await withoutSavePicker(page);
  });

  test("a project's zip is shown, then imported beside the original under a name of its own", async ({
    page,
  }) => {
    await startAtHome(page);
    await createProject(page, { name: "Pump Station", prefix: "SK-" });
    await createFolder(page, "project", "Pump Station", "Sketches");
    await createBoard(page, "folder", "Sketches", { title: "Inlet manifold", number: "SK-001" });
    await andWaitForSave(page, async () => {
      await drawShape(page, "rectangle", { x: 0.4, y: 0.4 }, { x: 0.5, y: 0.5 });
      await typeText(page, "Pump P-101", { x: 0.55, y: 0.6 });
    });
    await leaveBoard(page);
    const { entries } = await exportedZip(page, () =>
      rowAction(page, "project", "Pump Station", "export"),
    );
    const bytes = zip(Object.fromEntries(entries));

    await chooseZipToImport(page, bytes, "Pump Station.zip");
    const dialog = page.getByTestId("import-dialog");
    await expect(dialog).toBeVisible();
    await expect(page.getByTestId("import-summary")).toHaveText(
      "One project: 1 project, 1 folder, 1 board and 0 revisions.",
    );
    await expect(page.getByTestId("import-projects")).toHaveText("Pump Station: 1 board");
    await press(page, page.getByTestId("import-confirm"));
    await expect(dialog).toHaveCount(0);
    await expect(page.getByTestId("notice").filter({ hasText: "Pump Station (2)" })).toBeVisible();

    // The copy sits beside the original, with the same folders, title and number.
    await expect(treeRow(page, "project", "Pump Station (2)")).toBeVisible();
    const outline = await treeOutline(page);
    expect(outline.filter((row) => row.includes("SK-001 Inlet manifold"))).toHaveLength(2);
    expect(outline.filter((row) => row.includes("[Sketches]"))).toHaveLength(2);

    // New ids for everything; the drawings are the same.
    const boards = await storedRows(page, "boards");
    const copies = boards.filter((board) => board.number === "SK-001");
    expect(copies).toHaveLength(2);
    expect(copies[0]?.id).not.toBe(copies[1]?.id);
    expect(copies[0]?.projectId).not.toBe(copies[1]?.projectId);
    const drafts = await storedRows(page, "drafts");
    const drawn = copies.map((board) =>
      (
        (drafts.find((draft) => draft.boardId === board.id)?.elements ?? []) as {
          type: string;
          text?: string;
        }[]
      )
        .map((element) => element.text ?? element.type)
        .join(","),
    );
    expect(drawn[0]).toBe("rectangle,Pump P-101");
    expect(drawn[1]).toBe(drawn[0]);

    // Importing it once more makes a third, independent copy.
    await chooseZipToImport(page, bytes, "Pump Station.zip");
    await press(page, page.getByTestId("import-confirm"));
    await expect(treeRow(page, "project", "Pump Station (3)")).toBeVisible();
    expect(
      (await storedRows(page, "boards")).filter((board) => board.number === "SK-001"),
    ).toHaveLength(3);
  });

  test("a zip that is not an export, or is from a newer format, is refused and nothing changes", async ({
    page,
  }) => {
    await startAtHome(page);
    const before = await treeOutline(page);
    const rowsBefore = (await storedRows(page, "boards")).length;

    await chooseZipToImport(page, zip({ "photos/one.txt": "not a board" }), "photos.zip");
    await expect(page.getByTestId("import-error-text")).toContainText(
      "This zip is not a Triya Board export",
    );
    await press(
      page,
      page.getByTestId("import-error").getByRole("button", { name: "Close", exact: true }),
    );

    const { entries } = await exportedZip(page, async () => {
      await press(page, page.getByTestId("backup-status"));
      await press(page, page.getByTestId("backup-everything"));
    });
    const manifest = JSON.parse(new TextDecoder().decode(entries.get("Triya Board/triya.json")));
    entries.set(
      "Triya Board/triya.json",
      new TextEncoder().encode(JSON.stringify({ ...manifest, formatVersion: 2 })),
    );
    await chooseZipToImport(page, zip(Object.fromEntries(entries)), "From the future.zip");
    await expect(page.getByTestId("import-error-text")).toContainText(
      "written by a newer version of Triya Board",
    );
    await press(
      page,
      page.getByTestId("import-error").getByRole("button", { name: "Close", exact: true }),
    );

    // A zip cut short.
    const whole = zip(Object.fromEntries(unzip(zip(Object.fromEntries(entries)))));
    await chooseZipToImport(page, whole.subarray(0, whole.length - 300), "Cut short.zip");
    await expect(page.getByTestId("import-error")).toBeVisible();
    await press(
      page,
      page.getByTestId("import-error").getByRole("button", { name: "Close", exact: true }),
    );

    expect(await treeOutline(page)).toEqual(before);
    expect(await storedRows(page, "boards")).toHaveLength(rowsBefore);
  });
});
