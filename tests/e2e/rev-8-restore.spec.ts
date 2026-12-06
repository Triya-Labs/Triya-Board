import type { Page } from "@playwright/test";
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
  openRevisionList,
  revisionAction,
  startIssue,
  storedRevisions,
  waitForRevisions,
} from "./revisions.ts";
import { drawnTypes } from "./sheets.ts";
import { stripFields } from "./strip.ts";

const ellipses = async (page: Page) =>
  (await drawnTypes(page)).filter((type) => type === "ellipse").length;

/**
 * The ellipses on the canvas once a restore shows. A restore puts up a new canvas, and for a
 * moment there is none to read: that moment is "not yet" (null), not a failure.
 */
async function ellipsesShown(page: Page): Promise<number | null> {
  return page.evaluate(() => {
    const canvas = window.__triyaCanvas;
    if (!canvas) return null;
    return canvas.getElements().filter((element) => element.type === "ellipse").length;
  });
}

/** The elements of the open board's stored draft that a person drew, by type. */
async function storedEllipses(page: Page, boardId: string): Promise<number> {
  const draft = (await storedRows(page, "drafts")).find((row) => row.boardId === boardId);
  return ((draft?.elements ?? []) as { type: string }[]).filter(
    (element) => element.type === "ellipse",
  ).length;
}

test.describe("REV-8: the two ways of going back to a revision", () => {
  test('"Restore into this board" puts the draft in the Trash and continues the sequence', async ({
    page,
  }) => {
    await openEditor(page);
    const sheet = await boardWithSheet(page);
    const boardId = boardPath(page).replace("/b/", "");
    await issueRevision(page);
    await changeDrawing(page, 0);
    await issueRevision(page);
    // Work that was never issued: it is what goes to the Trash.
    await changeDrawing(page, 1);
    expect(await ellipses(page)).toBe(2);

    await openRevisionList(page);
    await revisionAction(page, "A", "restore");
    const dialog = page.getByTestId("restore-dialog");
    await expect(dialog).toContainText("The draft as it is now moves to the Trash");
    await press(page, dialog.getByTestId("confirm-ok"));
    await expect(dialog).toHaveCount(0);

    // The canvas shows the board as it was at Rev A.
    await expect.poll(() => ellipsesShown(page)).toBe(0);
    await waitForCanvas(page);
    await waitForRevisions(page);
    expect(await drawnTypes(page)).toEqual(["rectangle", "frame"]);
    expect(await storedEllipses(page, boardId)).toBe(0);

    // The history is whole: both revisions, the strip says the latest, and the next is C.
    await expect.poll(async () => (await stripFields(page, sheet.id)).revision).toBe("B");
    await expect(draftBanner(page)).toHaveText("Draft – changes since Rev B");
    expect((await storedRevisions(page)).map((revision) => revision.label)).toEqual(["A", "B"]);
    await startIssue(page);
    await expect(page.getByTestId("issue-label")).toHaveValue("C");
    await press(page, page.getByTestId("issue-cancel"));
    await expect(issueDialog(page)).toHaveCount(0);
    expect(await listedLabels(page)).toEqual(["B", "A"]);

    // The replaced draft is in the Trash, whole.
    const trash = await storedRows(page, "trash");
    expect(trash.map((entry) => [entry.kind, entry.label])).toEqual([
      ["draft", "Draft of Untitled sketch"],
    ]);
    const kept = (trash[0]?.draft as { elements: { type: string }[] } | undefined)?.elements ?? [];
    expect(kept.filter((element) => element.type === "ellipse")).toHaveLength(2);

    // A reload shows the restored board: nothing wrote the old drawing back over it.
    await page.reload();
    await waitForCanvas(page);
    expect(await ellipses(page)).toBe(0);
    expect(await storedEllipses(page, boardId)).toBe(0);

    // From the Trash the replaced draft comes back, and what it replaces goes there in turn.
    const board = boardPath(page);
    await leaveBoard(page);
    await openTrash(page);
    const entry = trashEntry(page, "Draft of Untitled sketch");
    await expect(entry).toHaveAttribute("data-kind", "draft");
    await expect(entry).toContainText("Replaced draft");
    await press(page, entry.getByTestId("trash-restore"));
    await expect.poll(() => storedEllipses(page, boardId)).toBe(2);
    await expect(page.getByTestId("trash-entry")).toHaveCount(1);
    await page.goto(board);
    await waitForCanvas(page);
    expect(await ellipses(page)).toBe(2);
  });

  test("a replaced draft is not put back while its board is open for editing", async ({
    page,
    context,
  }) => {
    await openEditor(page);
    await boardWithSheet(page);
    const boardId = boardPath(page).replace("/b/", "");
    await issueRevision(page);
    await changeDrawing(page);
    await openRevisionList(page);
    await revisionAction(page, "A", "restore");
    await press(page, page.getByTestId("restore-dialog").getByTestId("confirm-ok"));
    await expect.poll(() => ellipsesShown(page)).toBe(0);
    await waitForCanvas(page);

    // The board stays open here. In a second window the Trash will not restore over it: this
    // window would save what it shows over the restored draft a moment later.
    const other = await context.newPage();
    await other.goto("/trash");
    const entry = trashEntry(other, "Draft of Untitled sketch");
    await press(other, entry.getByTestId("trash-restore"));
    await expect(other.getByTestId("notice").last()).toContainText(
      "cannot be restored while its board is open in another window",
    );
    await expect(entry).toBeVisible();
    expect(await storedEllipses(other, boardId)).toBe(0);

    // With the board closed, it is restored.
    await leaveBoard(page);
    await press(other, entry.getByTestId("trash-restore"));
    await expect.poll(() => storedEllipses(other, boardId)).toBe(1);
    await other.close();
  });

  test('"Open as a new board" makes a board with the revision\'s drawing and no revisions', async ({
    page,
  }) => {
    await openEditor(page);
    await boardWithSheet(page);
    const original = boardPath(page);
    const a = await issueRevision(page);
    await changeDrawing(page);
    await issueRevision(page);

    await openRevisionList(page);
    await revisionAction(page, "A", "new-board");
    await expect(page).not.toHaveURL(new RegExp(`${original}$`));
    await waitForCanvas(page);
    await waitForRevisions(page);
    const created = boardPath(page);
    expect(created).not.toBe(original);

    // The drawing of Rev A, under a name that says where it came from.
    await expect(page.getByTestId("board-title")).toContainText("Untitled sketch (from Rev A)");
    expect(await drawnTypes(page)).toEqual(["rectangle", "frame"]);

    // A fresh history: no revisions, nothing issued, and the strip says so.
    await openRevisionList(page);
    await expect(page.getByTestId("revision-item")).toHaveCount(0);
    await expect(page.getByTestId("revision-state")).toHaveAttribute("data-state", "never");
    await expect(draftBanner(page)).toHaveCount(0);
    expect(await storedRevisions(page)).toEqual([]);
    const [sheet] = (await page.evaluate(() =>
      (window.__triyaCanvas?.getElements() ?? [])
        .filter((element) => element.type === "frame")
        .map((element) => element.id),
    )) as string[];
    await expect.poll(async () => (await stripFields(page, sheet ?? "")).revision).toBe("–");
    await startIssue(page);
    await expect(page.getByTestId("issue-label")).toHaveValue("A");
    await press(page, page.getByTestId("issue-cancel"));

    // The board it came from is untouched, and nothing went to the Trash.
    const originalId = original.replace("/b/", "");
    expect((await storedRevisions(page, originalId)).map((revision) => revision.label)).toEqual([
      "A",
      "B",
    ]);
    expect((await storedRevisions(page, originalId))[0]?.id).toBe(a.id);
    expect(await storedRows(page, "trash")).toEqual([]);
  });
});
