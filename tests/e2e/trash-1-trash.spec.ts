import type { Page } from "@playwright/test";
import { putOffBackupReminder } from "./backup.ts";
import {
  andWaitForSave,
  boardPath,
  drawShape,
  elementTypes,
  OTHER_IMAGE,
  openEditor,
  pasteImage,
  waitForCanvas,
} from "./canvas.ts";
import { expect, press, test } from "./fixtures.ts";
import {
  createBoard,
  createFolder,
  createProject,
  deleteRow,
  gotoHome,
  leaveBoard,
  openTrash,
  rowAction,
  startAtHome,
  storedRows,
  trashEntry,
  treeOutline,
  treeRow,
} from "./home.ts";
import { minTarget } from "./touchAudit.ts";

const DAY_MS = 24 * 60 * 60 * 1000;

const ids = async (page: Page, table: string, key = "id") =>
  (await storedRows(page, table)).map((row) => String(row[key])).sort();

async function restore(page: Page, label: string): Promise<void> {
  await press(page, trashEntry(page, label).getByTestId("trash-restore"));
  await expect(trashEntry(page, label)).toHaveCount(0);
}

async function emptyTrash(page: Page): Promise<void> {
  await press(page, page.getByTestId("empty-trash"));
  await press(page, page.getByTestId("empty-trash-dialog").getByTestId("confirm-ok"));
  await expect(page.getByTestId("empty-trash-dialog")).toHaveCount(0);
}

async function backToBoards(page: Page): Promise<void> {
  await press(page, page.getByTestId("trash-home"));
  await expect(page.getByTestId("home")).toBeVisible();
}

test.describe("TRASH-1: deleting moves things to the Trash, from where they can be restored", () => {
  test("delete a folder with boards inside; restore brings back the whole subtree; Empty Trash removes them and their unshared pictures", async ({
    page,
  }) => {
    // A board that stays, with a picture that a board in the folder uses too.
    await openEditor(page);
    await andWaitForSave(page, () => pasteImage(page));
    await expect.poll(() => ids(page, "blobs", "hash")).toHaveLength(1);
    const sharedPicture = await ids(page, "blobs", "hash");
    await leaveBoard(page);

    await createFolder(page, "project", "Unfiled", "Old");
    await createFolder(page, "folder", "Old", "Older");
    const withPictures = await createBoard(page, "folder", "Old", { title: "With pictures" });
    await andWaitForSave(page, () => pasteImage(page));
    await andWaitForSave(page, () => pasteImage(page, OTHER_IMAGE));
    await expect.poll(() => ids(page, "blobs", "hash")).toHaveLength(2);
    await leaveBoard(page);
    await createBoard(page, "folder", "Older", { title: "Deep" });
    await andWaitForSave(page, () => drawShape(page, "ellipse"));
    await leaveBoard(page);

    const whole = [
      "Unfiled",
      "  [Old]",
      "    [Older]",
      "      Deep",
      "    With pictures",
      "  Untitled sketch",
    ];
    expect(await treeOutline(page)).toEqual(whole);

    // Deleting says what goes, and that it can come back.
    await rowAction(page, "folder", "Old", "delete");
    await expect(page.getByTestId("delete-text")).toContainText(
      "moves the folder “Old” to the Trash, with the 2 boards and 1 folder in it",
    );
    await expect(page.getByTestId("delete-text")).toContainText("restored from there for 30 days");
    await press(page, page.getByTestId("delete-dialog").getByTestId("confirm-ok"));
    await expect.poll(() => treeOutline(page)).toEqual(["Unfiled", "  Untitled sketch"]);
    await expect(page.getByTestId("trash-count")).toHaveText("1");
    // Nothing has been removed: the boards, their drawings and their pictures are all stored.
    expect(await storedRows(page, "boards")).toHaveLength(3);
    expect(await storedRows(page, "drafts")).toHaveLength(3);
    expect(await ids(page, "blobs", "hash")).toHaveLength(2);

    // The folder is one entry in the Trash, with everything that went with it.
    await openTrash(page);
    await expect(page.getByTestId("trash-entry")).toHaveCount(1);
    const entry = trashEntry(page, "Old");
    await expect(entry).toHaveAttribute("data-kind", "folder");
    await expect(entry).toContainText("Folder with 2 boards and 1 folder");
    await expect(entry).toContainText("from Unfiled");
    await expect(entry).toContainText("30 days left");

    // Restore brings back the whole subtree, where it was.
    await restore(page, "Old");
    await expect(page.getByTestId("notice")).toContainText("“Old” was restored.");
    await expect(page.getByTestId("trash-empty")).toBeVisible();
    await backToBoards(page);
    expect(await treeOutline(page)).toEqual(whole);
    await expect(page.getByTestId("trash-count")).toHaveCount(0);
    await press(page, treeRow(page, "board", "With pictures").getByTestId("tree-link"));
    await waitForCanvas(page);
    expect(boardPath(page)).toBe(withPictures);
    expect(await elementTypes(page)).toEqual(["image", "image"]);
    await leaveBoard(page);

    // Deleted again and the Trash emptied: now they are gone, with the picture only they used.
    await deleteRow(page, "folder", "Old");
    await openTrash(page);
    await emptyTrash(page);
    await expect(page.getByTestId("trash-empty")).toBeVisible();
    await expect(page.getByTestId("empty-trash")).toBeDisabled();

    expect(await storedRows(page, "trash")).toEqual([]);
    expect(await storedRows(page, "folders")).toEqual([]);
    const boards = await storedRows(page, "boards");
    expect(boards.map((board) => board.title)).toEqual(["Untitled sketch"]);
    expect(await ids(page, "drafts", "boardId")).toEqual([String(boards[0]?.id)]);
    // The picture the remaining board uses is kept; the unshared one is removed.
    expect(await ids(page, "blobs", "hash")).toEqual(sharedPicture);

    await backToBoards(page);
    expect(await treeOutline(page)).toEqual(["Unfiled", "  Untitled sketch"]);
    await press(page, treeRow(page, "board", "Untitled sketch").getByTestId("tree-link"));
    await waitForCanvas(page);
    expect(await elementTypes(page)).toEqual(["image"]);
  });

  test("a deleted board leaves the lists, says where it is when opened, and comes back with its drawing", async ({
    page,
  }) => {
    await openEditor(page);
    const board = boardPath(page);
    await andWaitForSave(page, () => drawShape(page, "rectangle"));
    await leaveBoard(page);
    await createBoard(page, "project", "Unfiled", { title: "Keeper" });
    await leaveBoard(page);

    await rowAction(page, "board", "Untitled sketch", "delete");
    await expect(page.getByTestId("delete-text")).toContainText(
      "moves the board “Untitled sketch” to the Trash.",
    );
    await press(page, page.getByTestId("delete-dialog").getByTestId("confirm-ok"));
    await expect(treeRow(page, "board", "Untitled sketch")).toHaveCount(0);
    await expect(page.getByTestId("board-link")).toHaveCount(1);

    // Its address no longer opens it, and points to the Trash.
    await page.goto(board);
    await expect(page.getByTestId("board-missing")).toBeVisible();
    await press(page, page.getByRole("link", { name: "Open the Trash" }));
    await expect(page.getByTestId("trash")).toBeVisible();
    await expect(trashEntry(page, "Untitled sketch")).toHaveAttribute("data-kind", "board");

    await restore(page, "Untitled sketch");
    await openEditor(page, board);
    expect(await elementTypes(page)).toEqual(["rectangle"]);
  });

  test("a deleted project goes and comes back as one unit, with its settings", async ({ page }) => {
    await startAtHome(page);
    await createProject(page, { name: "Plant", prefix: "PL-", scheme: "numbers" });
    await createFolder(page, "project", "Plant", "Area 1");
    await createBoard(page, "folder", "Area 1", { title: "Layout" });
    await leaveBoard(page);
    await createBoard(page, "project", "Plant", { title: "Overview" });
    await leaveBoard(page);
    const whole = [
      "Unfiled",
      "  Untitled sketch",
      "Plant",
      "  [Area 1]",
      "    PL-001 Layout",
      "  PL-002 Overview",
    ];
    expect(await treeOutline(page)).toEqual(whole);

    await rowAction(page, "project", "Plant", "delete");
    await expect(page.getByTestId("delete-text")).toContainText(
      "the project “Plant” to the Trash, with the 2 boards and 1 folder in it",
    );
    await press(page, page.getByTestId("delete-dialog").getByTestId("confirm-ok"));
    await expect.poll(() => treeOutline(page)).toEqual(["Unfiled", "  Untitled sketch"]);

    await openTrash(page);
    await expect(page.getByTestId("trash-entry")).toHaveCount(1);
    await expect(trashEntry(page, "Plant")).toContainText("Project with 2 boards and 1 folder");
    await restore(page, "Plant");
    await backToBoards(page);
    expect(await treeOutline(page)).toEqual(whole);
    await rowAction(page, "project", "Plant", "settings");
    await expect(page.getByTestId("project-prefix")).toHaveValue("PL-");
    await expect(page.getByTestId("scheme-numbers")).toHaveAttribute("data-checked", "true");
  });

  test("restore goes to Unfiled when the place it came from no longer exists", async ({ page }) => {
    await startAtHome(page);
    await createProject(page, { name: "Plant" });
    await createFolder(page, "project", "Plant", "Area 1");
    await createBoard(page, "folder", "Area 1", { title: "Layout" });
    await leaveBoard(page);

    // The board is deleted on its own, and afterwards the folder it was in.
    await deleteRow(page, "board", "Layout");
    await deleteRow(page, "folder", "Area 1");
    await expect(page.getByTestId("trash-count")).toHaveText("2");

    await openTrash(page);
    await expect(trashEntry(page, "Layout")).toContainText("from Plant / Area 1");
    await restore(page, "Layout");
    await expect(page.getByTestId("notice")).toContainText(
      "“Layout” was restored to Unfiled, because the place it was in no longer exists.",
    );
    await backToBoards(page);
    expect(await treeOutline(page)).toEqual(["Unfiled", "  Layout", "  Untitled sketch", "Plant"]);

    // The folder is still in the Trash and comes back to its own place, empty.
    await openTrash(page);
    await restore(page, "Area 1");
    await backToBoards(page);
    expect(await treeOutline(page)).toEqual([
      "Unfiled",
      "  Layout",
      "  Untitled sketch",
      "Plant",
      "  [Area 1]",
    ]);
  });

  test("the Trash screen works by touch: its controls are comfortable targets", async ({
    page,
  }) => {
    // 44 px by touch, 36 px with a mouse (UI-3, DECISIONS D-050).
    const target = await minTarget(page);
    await startAtHome(page);
    await createBoard(page, "project", "Unfiled", { title: "Scrap" });
    await leaveBoard(page);
    await deleteRow(page, "board", "Scrap");
    await openTrash(page);
    for (const id of ["trash-home", "empty-trash", "trash-restore"]) {
      const box = await page.getByTestId(id).first().boundingBox();
      expect(box?.height, id).toBeGreaterThanOrEqual(target);
      expect(box?.width, id).toBeGreaterThanOrEqual(target);
    }
  });
});

test.describe("TRASH-2: the Trash keeps things for 30 days", () => {
  test("an item is removed for good once it has been in the Trash for 30 days, not before", async ({
    page,
  }) => {
    await startAtHome(page);
    await createBoard(page, "project", "Unfiled", { title: "Scrap" });
    await andWaitForSave(page, () => pasteImage(page));
    await leaveBoard(page);
    await deleteRow(page, "board", "Scrap");
    expect(await storedRows(page, "blobs")).toHaveLength(1);
    // From here on the test sets the date the app sees. Only the date: timers run as always.
    const start = Date.now();

    // 29 days later it is still there, and says how long it has left.
    await page.clock.setFixedTime(start + 29 * DAY_MS);
    await gotoHome(page);
    // Four weeks without a backup: the backup reminder (STO-3) asks first.
    await putOffBackupReminder(page);
    await expect(page.getByTestId("trash-count")).toHaveText("1");
    await openTrash(page);
    await expect(trashEntry(page, "Scrap")).toContainText("1 day left");
    expect(await storedRows(page, "boards")).toHaveLength(2);

    // After 30 days the next start of the app removes it, with its drawing and its picture.
    await page.clock.setFixedTime(start + 30 * DAY_MS + 60_000);
    await gotoHome(page);
    await putOffBackupReminder(page);
    await expect.poll(() => storedRows(page, "trash")).toEqual([]);
    const boards = await storedRows(page, "boards");
    expect(boards.map((board) => board.title)).toEqual(["Untitled sketch"]);
    expect(await storedRows(page, "drafts")).toHaveLength(1);
    expect(await storedRows(page, "blobs")).toEqual([]);
    await openTrash(page);
    await expect(page.getByTestId("trash-empty")).toBeVisible();
  });

  test("an entry of a kind this version does not know is listed, cannot be restored here, and is never removed", async ({
    page,
  }) => {
    await startAtHome(page);
    await createBoard(page, "project", "Unfiled", { title: "Scrap" });
    await leaveBoard(page);
    await deleteRow(page, "board", "Scrap");

    // Stands in for data written by a later version of the app, which is the one case where a
    // test writes to storage directly: this version has no way to make such an entry.
    await page.evaluate(async () => {
      const open = indexedDB.open("triya-g1");
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        open.onsuccess = () => resolve(open.result);
        open.onerror = () => reject(open.error);
      });
      const now = Date.now();
      const transaction = db.transaction("trash", "readwrite");
      transaction.objectStore("trash").put({
        id: "from-a-later-version",
        kind: "hologram",
        targetId: "h-1",
        label: "Pump room hologram",
        origin: { projectId: "unfiled", parentId: null, path: "Unfiled" },
        members: { projectIds: [], folderIds: [], boardIds: [] },
        trashedAt: now,
        // Already past its time, to show that this version leaves it alone all the same.
        expiresAt: now - 1,
      });
      await new Promise<void>((resolve, reject) => {
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error);
      });
      db.close();
    });

    await gotoHome(page);
    await openTrash(page);
    await expect(page.getByTestId("trash-entry")).toHaveCount(2);
    const unknown = trashEntry(page, "Pump room hologram");
    await expect(unknown.getByTestId("trash-unknown")).toHaveText(
      "Needs a newer version to restore",
    );
    await expect(unknown.getByTestId("trash-restore")).toHaveCount(0);

    await emptyTrash(page);
    await expect(trashEntry(page, "Scrap")).toHaveCount(0);
    await expect(unknown).toBeVisible();
    await expect(page.getByTestId("empty-trash")).toBeDisabled();
    expect(await ids(page, "trash")).toEqual(["from-a-later-version"]);
  });
});
