import { boardPath, openEditor, waitForCanvas } from "./canvas.ts";
import { expect, press, test } from "./fixtures.ts";
import { leaveBoard, openTrash, storedRows, trashEntry } from "./home.ts";
import {
  boardWithSheet,
  changeDrawing,
  draftBanner,
  issueDialog,
  issueRevision,
  listedLabels,
  openRevisionActions,
  openRevisionList,
  revisionAction,
  startIssue,
  storedRevisions,
} from "./revisions.ts";
import { stripFields } from "./strip.ts";

/** Withdraws the latest revision through its action and the confirmation. */
async function withdraw(page: import("@playwright/test").Page, label: string): Promise<void> {
  await revisionAction(page, label, "withdraw");
  const dialog = page.getByTestId("withdraw-dialog");
  await expect(dialog).toBeVisible();
  await press(page, dialog.getByTestId("confirm-ok"));
  await expect(dialog).toHaveCount(0);
}

test.describe("REV-6: withdrawing the latest revision", () => {
  test("only the latest revision offers Withdraw; withdrawn, it is in the Trash and its label is free", async ({
    page,
  }) => {
    await openEditor(page);
    const sheet = await boardWithSheet(page);
    const a = await issueRevision(page);
    await changeDrawing(page);
    const b = await issueRevision(page);
    await openRevisionList(page);
    expect(await listedLabels(page)).toEqual(["B", "A"]);

    // Rev A is not the latest: it has no Withdraw.
    const older = await openRevisionActions(page, "A");
    await expect(older.getByTestId("action-open")).toBeVisible();
    await expect(older.getByTestId("action-withdraw")).toHaveCount(0);
    await press(page, older.getByTestId("action-close"));
    await expect(older).toHaveCount(0);

    // Rev B has, and asks before it does anything.
    await revisionAction(page, "B", "withdraw");
    const dialog = page.getByTestId("withdraw-dialog");
    await expect(dialog).toContainText("Rev B and its PDF move to the Trash");
    await press(page, dialog.getByTestId("confirm-cancel"));
    await expect(dialog).toHaveCount(0);
    expect(await listedLabels(page)).toEqual(["B", "A"]);

    await withdraw(page, "B");
    await expect.poll(() => listedLabels(page)).toEqual(["A"]);

    // The strip goes back to Rev A, and the board has changes since Rev A again.
    await expect.poll(async () => (await stripFields(page, sheet.id)).revision).toBe("A");
    await expect(draftBanner(page)).toHaveText("Draft – changes since Rev A");

    // The label B is suggested again.
    await startIssue(page);
    await expect(page.getByTestId("issue-label")).toHaveValue("B");
    await press(page, page.getByTestId("issue-cancel"));
    await expect(issueDialog(page)).toHaveCount(0);

    // The revision and its PDF are kept, in the Trash.
    const stored = await storedRevisions(page);
    expect(stored.map((revision) => [revision.label, revision.trashedAt !== null])).toEqual([
      ["A", false],
      ["B", true],
    ]);
    const blobs = (await storedRows(page, "blobs")).map((row) => row.hash);
    expect(blobs).toEqual(expect.arrayContaining([a.pdfBlob, b.pdfBlob, b.sceneBlob]));

    const board = boardPath(page);
    await leaveBoard(page);
    await openTrash(page);
    const entry = trashEntry(page, "Rev B of Untitled sketch");
    await expect(entry).toBeVisible();
    await expect(entry).toHaveAttribute("data-kind", "revision");
    await expect(entry).toContainText("Withdrawn revision");

    // Restored from the Trash, it is the board's latest revision again.
    await press(page, entry.getByTestId("trash-restore"));
    await expect(entry).toHaveCount(0);
    await page.goto(board);
    await waitForCanvas(page);
    await openRevisionList(page);
    expect(await listedLabels(page)).toEqual(["B", "A"]);
    expect((await stripFields(page, sheet.id)).revision).toBe("B");
    await expect(draftBanner(page)).toHaveCount(0);
  });

  test("a withdrawn revision cannot come back once its label was issued again, and the Trash says why", async ({
    page,
  }) => {
    await openEditor(page);
    await boardWithSheet(page);
    await issueRevision(page);
    await openRevisionList(page);
    await withdraw(page, "A");
    await expect.poll(() => listedLabels(page)).toEqual([]);
    // Never issued, as far as the board is concerned.
    await expect(draftBanner(page)).toHaveCount(0);
    await expect(page.getByTestId("revision-state")).toHaveAttribute("data-state", "never");

    // The label is free, so the next revision takes it.
    const again = await issueRevision(page);
    expect(again.label).toBe("A");

    await leaveBoard(page);
    await openTrash(page);
    const entry = trashEntry(page, "Rev A of Untitled sketch");
    await press(page, entry.getByTestId("trash-restore"));
    await expect(page.getByTestId("notice").last()).toContainText(
      "The board has a new Rev A since this one was withdrawn",
    );
    // It stays in the Trash.
    await expect(entry).toBeVisible();
    const stored = (await storedRows(page, "revisions")).map((row) => [
      row.label,
      row.trashedAt !== null,
    ]);
    expect(stored).toEqual(
      expect.arrayContaining([
        ["A", true],
        ["A", false],
      ]),
    );
  });
});
