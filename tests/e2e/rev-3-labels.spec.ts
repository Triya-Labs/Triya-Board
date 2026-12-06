import { openEditor, waitForCanvas } from "./canvas.ts";
import { expect, press, test } from "./fixtures.ts";
import { createBoard, createProject, leaveBoard, moveTo, startAtHome, treeRow } from "./home.ts";
import {
  boardWithSheet,
  changeDrawing,
  fillIssueDetails,
  issueDialog,
  issueRevision,
  listedLabels,
  openRevisionList,
  previewDialog,
  previewShown,
  revisionAction,
  revisionRow,
  startIssue,
  storedRevisions,
} from "./revisions.ts";
import { stripFields } from "./strip.ts";

test.describe("REV-3, REV-5: revision labels and descriptions", () => {
  test("a label the board already has is refused, with the reason", async ({ page }) => {
    await openEditor(page);
    await boardWithSheet(page);
    await issueRevision(page, { description: "First issue" });
    await changeDrawing(page);

    // The next label is suggested. Typing the one that exists, in any case, is refused.
    await startIssue(page);
    await expect(page.getByTestId("issue-label")).toHaveValue("B");
    await page.getByTestId("issue-label").fill(" a ");
    await expect(page.getByTestId("issue-problem")).toHaveText(
      "This board already has a Rev a. Choose another label.",
    );
    await press(page, page.getByTestId("issue-preview"));
    await expect(issueDialog(page)).toBeVisible();
    await expect(previewDialog(page)).toHaveCount(0);
    expect((await storedRevisions(page)).map((revision) => revision.label)).toEqual(["A"]);

    // A blank label is refused too.
    await page.getByTestId("issue-label").fill("   ");
    await press(page, page.getByTestId("issue-preview"));
    await expect(page.getByTestId("issue-problem")).toHaveText(
      "Give the revision a label, such as A or P1.",
    );
    await expect(previewDialog(page)).toHaveCount(0);

    // Any other label is taken, also one outside the scheme.
    await fillIssueDetails(page, { label: "IFC", description: "Issued for construction" });
    await previewShown(page);
    await press(page, page.getByTestId("preview-confirm"));
    await expect(previewDialog(page)).toHaveCount(0, { timeout: 30_000 });
    await expect.poll(() => listedLabels(page)).toEqual(["IFC", "A"]);
  });

  test("the description can be corrected afterwards; the label and the date cannot", async ({
    page,
  }) => {
    await openEditor(page);
    const sheet = await boardWithSheet(page);
    const issued = await issueRevision(page, {
      description: "Isued for reveiw",
      date: "2026-11-02",
    });
    expect(issued).toMatchObject({ label: "A", date: "2026-11-02" });

    await revisionAction(page, "A", "describe");
    const dialog = page.getByTestId("describe-dialog");
    await expect(dialog).toBeVisible();
    // The label and the date are shown as facts. The only thing to type in is the description.
    await expect(dialog.getByTestId("describe-label")).toHaveText("A");
    await expect(dialog.getByTestId("describe-date")).toHaveText("2026-11-02");
    await expect(dialog.locator("input, textarea, select")).toHaveCount(1);
    await expect(dialog.getByTestId("describe-text")).toHaveValue("Isued for reveiw");

    await dialog.getByTestId("describe-text").fill("Issued for review");
    await press(page, dialog.getByTestId("describe-save"));
    await expect(dialog).toHaveCount(0);
    await expect(revisionRow(page, "A").getByTestId("revision-description")).toHaveText(
      "Issued for review",
    );

    const [stored] = await storedRevisions(page);
    expect(stored).toMatchObject({
      id: issued.id,
      label: "A",
      date: "2026-11-02",
      description: "Issued for review",
      // The frozen board and its PDF are the ones that were issued.
      sceneBlob: issued.sceneBlob,
      pdfBlob: issued.pdfBlob,
    });
    // The strip still says the revision and the date it was issued with.
    expect(await stripFields(page, sheet.id)).toMatchObject({ revision: "A", date: "2026-11-02" });
  });

  test("REV-10: the suggestion follows the project's scheme, and a moved board keeps its own sequence", async ({
    page,
  }) => {
    await startAtHome(page);
    await createProject(page, { name: "Pump station", scheme: "p-numbers" });
    await createProject(page, { name: "Tank farm" });
    await createBoard(page, "project", "Pump station", { title: "Inlet manifold" });
    await boardWithSheet(page);

    await startIssue(page);
    await expect(page.getByTestId("issue-label")).toHaveValue("P1");
    await press(page, page.getByTestId("issue-cancel"));

    await issueRevision(page);
    await changeDrawing(page);
    await issueRevision(page);
    await openRevisionList(page);
    expect(await listedLabels(page)).toEqual(["P2", "P1"]);

    // Moved to a project that counts A, B, C: the labels stay, and the next one is P3.
    await leaveBoard(page);
    await moveTo(page, "board", "Inlet manifold", "Tank farm");
    await press(page, treeRow(page, "board", "Inlet manifold").getByTestId("tree-link"));
    await waitForCanvas(page);
    await openRevisionList(page);
    expect(await listedLabels(page)).toEqual(["P2", "P1"]);
    await startIssue(page);
    await expect(page.getByTestId("issue-label")).toHaveValue("P3");
  });
});
