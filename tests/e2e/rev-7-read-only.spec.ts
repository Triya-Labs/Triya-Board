import { boardPath, dragOnCanvas, elementTypes, openEditor, waitForCanvas } from "./canvas.ts";
import { expect, press, test } from "./fixtures.ts";
import { storedRows } from "./home.ts";
import {
  boardWithSheet,
  changeDrawing,
  downloadFrom,
  issueRevision,
  openRevisionActions,
  openRevisionList,
  revisionAction,
  storedBlob,
} from "./revisions.ts";

test.describe("REV-7, REV-5: an issued revision opened read-only", () => {
  test("an old revision opens as it was issued, cannot be edited, and exports its stored PDF", async ({
    page,
  }) => {
    await openEditor(page);
    await boardWithSheet(page);
    const a = await issueRevision(page, { description: "First issue" });
    await changeDrawing(page);
    const b = await issueRevision(page);
    const board = boardPath(page);
    const storedPdf = await storedBlob(page, a.pdfBlob);

    // From the list, the stored PDF of Rev A, byte for byte.
    await openRevisionList(page);
    const sheet = await openRevisionActions(page, "A");
    const fromList = await downloadFrom(page, () =>
      press(page, sheet.getByTestId("action-export")),
    );
    expect(fromList.fileName).toBe("Rev A Untitled sketch.pdf");
    expect(fromList.bytes.equals(storedPdf)).toBe(true);

    // Open Rev A read-only.
    await revisionAction(page, "A", "open");
    await expect(page).toHaveURL(new RegExp(`${board}/r/${a.id}$`));
    const view = page.getByTestId("revision-view");
    await expect(view).toHaveAttribute("data-shown", "true");
    await expect(view).toHaveAttribute("data-label", "A");
    await expect(page.getByTestId("revision-view-banner")).toContainText("Rev A");
    await expect(page.getByTestId("revision-view-banner")).toContainText("read-only");
    await expect(page).toHaveTitle("Rev A Untitled sketch · Triya Board");

    // It shows the board as it was at Rev A: the ellipse of Rev B is not on it.
    const types = await elementTypes(page);
    expect(types).toContain("rectangle");
    expect(types).toContain("frame");
    expect(types).not.toContain("ellipse");
    const revisionOnStrip = await page.evaluate(
      () =>
        (window.__triyaCanvas?.getElements() ?? []).find(
          (element) => element.customData?.triya?.part === "field:revision",
        ) as { text?: string } | undefined,
    );
    expect(revisionOnStrip?.text).toBe("A");

    // There is nothing to draw with, and drawing does nothing.
    const everything = async () =>
      JSON.stringify({
        revisions: await storedRows(page, "revisions"),
        drafts: await storedRows(page, "drafts"),
        blobs: (await storedRows(page, "blobs")).map((row) => row.hash).sort(),
        trash: await storedRows(page, "trash"),
      });
    const before = await everything();
    await expect(page.getByTestId("toolbar-rectangle")).toHaveCount(0);
    await page.keyboard.press("r");
    await dragOnCanvas(page, { x: 0.3, y: 0.3 }, { x: 0.45, y: 0.45 });
    await page.keyboard.press("Delete");
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.press("Backspace");
    expect(await elementTypes(page)).toEqual(types);
    expect(await everything()).toBe(before);

    // Export from here: again the stored bytes, never a new PDF.
    const fromView = await downloadFrom(page, () =>
      press(page, page.getByTestId("revision-view-export")),
    );
    expect(fromView.fileName).toBe("Rev A Untitled sketch.pdf");
    expect(fromView.bytes.equals(storedPdf)).toBe(true);
    expect(fromView.bytes.equals(await storedBlob(page, b.pdfBlob))).toBe(false);
    expect(await everything()).toBe(before);

    // And back to the board, which is as it was left.
    await press(page, page.getByTestId("revision-view-back"));
    await expect(page).toHaveURL(new RegExp(`${board}$`));
    await waitForCanvas(page);
    expect(await elementTypes(page)).toContain("ellipse");
  });

  test("a revision that is not there says so, with the way back", async ({ page }) => {
    await openEditor(page);
    const board = boardPath(page);
    await page.goto(`${board}/r/not-a-revision`);
    const missing = page.getByTestId("revision-missing");
    await expect(missing).toBeVisible();
    await press(page, missing.getByRole("link", { name: "Go to the board" }));
    await expect(page).toHaveURL(new RegExp(`${board}$`));
    await waitForCanvas(page);
  });
});
