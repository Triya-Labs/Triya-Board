import {
  andWaitForSave,
  boardPath,
  drawShape,
  openEditor,
  openMainMenu,
  pasteImage,
  waitForCanvas,
} from "./canvas.ts";
import { expect, press, test } from "./fixtures.ts";
import { storedRows } from "./home.ts";
import {
  closeRevisionList,
  draftBanner,
  exportCurrentPdf,
  fillIssueDetails,
  issueDialog,
  issueRevision,
  openRevisionList,
  previewDialog,
  previewPagePixels,
  previewShown,
  readPdf,
  startIssue,
  storedBlob,
  storedRevisions,
  waitForRevisions,
} from "./revisions.ts";
import { drawnTypes, placeSheet, sheetsOnCanvas } from "./sheets.ts";
import { skipAuthorPrompt, stripFields, todayOnStrip } from "./strip.ts";

/** Paper sizes in points, as a PDF states them. */
const A4 = { short: 595.28, long: 841.89 };
const A3 = { short: 841.89, long: 1190.55 };

test.describe("REV-1, REV-2, REV-4, REV-9: issuing a revision", () => {
  test("Rev A is issued with its PDF; the board then shows when it has changed", async ({
    page,
  }) => {
    await openEditor(page);
    await drawShape(page, "rectangle", { x: 0.5, y: 0.45 }, { x: 0.6, y: 0.55 });
    const first = await placeSheet(page, { size: "A4", orientation: "landscape" });
    await placeSheet(page, { size: "A3", orientation: "portrait" });
    await waitForRevisions(page);
    await expect(draftBanner(page)).toHaveCount(0);

    // The details: the label is suggested, the date is today's.
    await startIssue(page);
    const today = await todayOnStrip(page);
    await expect(page.getByTestId("issue-label")).toHaveValue("A");
    await expect(page.getByTestId("issue-date")).toHaveValue(today);
    await fillIssueDetails(page, { description: "Issued for review" });

    // The preview is the generated PDF, one page for each sheet.
    expect(await previewShown(page)).toBe(2);
    await expect(page.getByTestId("preview-page")).toHaveCount(2);
    await expect(page.getByTestId("preview-file-name")).toHaveText("Rev A Untitled sketch.pdf");
    // Nothing is stored before the confirmation.
    expect(await storedRevisions(page)).toEqual([]);

    await press(page, page.getByTestId("preview-confirm"));
    await expect(previewDialog(page)).toHaveCount(0, { timeout: 30_000 });
    await expect.poll(async () => (await storedRevisions(page)).length).toBe(1);
    const [issued] = await storedRevisions(page);
    if (!issued) throw new Error("The revision was not stored");
    expect(issued).toMatchObject({
      seq: 1,
      label: "A",
      date: today,
      description: "Issued for review",
      pdfEngine: "vector-1",
      pdfFileName: "Rev A Untitled sketch.pdf",
      trashedAt: null,
    });

    // The stored PDF opens in pdf.js: two pages, in sheet order, at the exact paper sizes.
    const pdf = await readPdf(await storedBlob(page, issued.pdfBlob));
    expect(pdf.pageCount).toBe(2);
    expect(pdf.pageSizes[0]?.width).toBeCloseTo(A4.long, 1);
    expect(pdf.pageSizes[0]?.height).toBeCloseTo(A4.short, 1);
    expect(pdf.pageSizes[1]?.width).toBeCloseTo(A3.short, 1);
    expect(pdf.pageSizes[1]?.height).toBeCloseTo(A3.long, 1);
    expect(pdf.info.Title).toBe("Rev A Untitled sketch");
    expect(pdf.pageTexts.join(" ")).not.toContain("DRAFT");

    // The whole board was frozen, as a standard drawing file.
    const frozen = JSON.parse((await storedBlob(page, issued.sceneBlob)).toString("utf8"));
    expect(frozen.type).toBe("excalidraw");
    expect(
      frozen.elements.filter((element: { type: string }) => element.type === "rectangle").length,
    ).toBeGreaterThanOrEqual(1);

    // The title strip says the revision and its date, and the board has no unissued changes.
    await expect.poll(async () => (await stripFields(page, first.id)).revision).toBe("A");
    expect((await stripFields(page, first.id)).date).toBe(today);
    await expect(draftBanner(page)).toHaveCount(0);
    await expect(page.getByTestId("revision-state")).toHaveAttribute("data-state", "issued");

    // A reload changes nothing about that.
    await page.reload();
    await waitForCanvas(page);
    await waitForRevisions(page);
    expect((await stripFields(page, first.id)).revision).toBe("A");
    await expect(draftBanner(page)).toHaveCount(0);

    // Exporting now gives the issued PDF itself.
    const same = await exportCurrentPdf(page);
    expect(same.fileName).toBe("Rev A Untitled sketch.pdf");
    expect(same.bytes.equals(await storedBlob(page, issued.pdfBlob))).toBe(true);
    await closeRevisionList(page);

    // Draw something: the board is a draft again, and says since when.
    await andWaitForSave(page, () =>
      drawShape(page, "ellipse", { x: 0.62, y: 0.3 }, { x: 0.7, y: 0.38 }),
    );
    await expect(draftBanner(page)).toHaveText("Draft · since Rev A");

    // A PDF exported in that state is marked DRAFT on every page.
    const draft = await exportCurrentPdf(page);
    expect(draft.fileName).toBe("Rev A Untitled sketch DRAFT.pdf");
    const draftPdf = await readPdf(draft.bytes);
    expect(draftPdf.pageCount).toBe(2);
    for (const text of draftPdf.pageTexts) expect(text).toContain("DRAFT");
    expect(draftPdf.info.Keywords).toContain("DRAFT");
    // The issued PDF is as it was.
    expect((await storedRevisions(page)).map((revision) => revision.pdfBlob)).toEqual([
      issued.pdfBlob,
    ]);
  });

  test("a board without a sheet is offered one, and nothing is issued meanwhile", async ({
    page,
  }) => {
    await openEditor(page);
    await drawShape(page, "rectangle");
    await startIssue(page);

    const offer = page.getByTestId("no-sheet-dialog");
    await expect(offer).toBeVisible();
    await expect(offer.getByTestId("confirm-ok")).toHaveText("Fit to drawing");
    await expect(offer.getByTestId("no-sheet-place")).toHaveText("Place sheet…");
    await expect(issueDialog(page)).toHaveCount(0);
    await press(page, offer.getByTestId("confirm-ok"));
    await expect(offer).toHaveCount(0);
    await skipAuthorPrompt(page);

    await expect.poll(async () => (await sheetsOnCanvas(page)).length).toBe(1);
    expect(await drawnTypes(page)).toEqual(["rectangle", "frame"]);
    expect(await storedRevisions(page)).toEqual([]);

    // With the sheet there, the issue carries on to the details by itself (UI-15).
    await expect(issueDialog(page)).toBeVisible();
  });

  test("cancelling the preview stores nothing and leaves the board as it was", async ({ page }) => {
    await openEditor(page);
    await andWaitForSave(page, async () => {
      await drawShape(page, "rectangle", { x: 0.5, y: 0.45 }, { x: 0.6, y: 0.55 });
      await placeSheet(page, { size: "A4", orientation: "landscape" });
    });
    const boardId = boardPath(page).replace("/b/", "");
    const stored = async () => ({
      blobs: (await storedRows(page, "blobs")).length,
      revisions: (await storedRows(page, "revisions")).length,
      draft: JSON.stringify(
        (await storedRows(page, "drafts")).find((row) => row.boardId === boardId)?.elements,
      ),
      board: (await storedRows(page, "boards")).find((row) => row.id === boardId)?.issuedHash,
    });
    const before = await stored();
    const [sheet] = await sheetsOnCanvas(page);
    if (!sheet) throw new Error("The sheet was not placed");

    await startIssue(page);
    await fillIssueDetails(page, { label: "P1", description: "Not this time" });
    await previewShown(page);
    await press(page, page.getByTestId("preview-cancel"));
    await expect(previewDialog(page)).toHaveCount(0);

    expect(await stored()).toEqual(before);
    expect(before.revisions).toBe(0);
    // The strip on the canvas still says that nothing was issued.
    expect((await stripFields(page, sheet.id)).revision).toBe("–");
    await expect(page.getByTestId("revision-item")).toHaveCount(0);

    // "Back" leads to the details again, with what was typed.
    await startIssue(page);
    await fillIssueDetails(page, { label: "P1", description: "Second thoughts" });
    await previewShown(page);
    await press(page, page.getByTestId("preview-back"));
    await expect(page.getByTestId("issue-label")).toHaveValue("P1");
    await expect(page.getByTestId("issue-description")).toHaveValue("Second thoughts");
    await press(page, page.getByTestId("issue-cancel"));
    await expect(issueDialog(page)).toHaveCount(0);
    expect(await stored()).toEqual(before);
  });

  test("CAN-3: with the screen in dark mode the issued PDF is dark ink on white", async ({
    page,
  }) => {
    await openEditor(page);
    await drawShape(page, "rectangle", { x: 0.5, y: 0.45 }, { x: 0.6, y: 0.55 });
    await placeSheet(page, { size: "A4", orientation: "landscape" });
    await openMainMenu(page);
    await press(page, page.getByTestId("menu-toggle-theme"));
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

    await startIssue(page);
    await fillIssueDetails(page);
    await previewShown(page);

    // The page as pdf.js draws the generated file: white paper, corner to corner, dark lines.
    const corners = [
      { x: 0.01, y: 0.01 },
      { x: 0.99, y: 0.01 },
      { x: 0.01, y: 0.99 },
      { x: 0.5, y: 0.2 },
    ];
    const pixels = await previewPagePixels(page, 1, corners);
    for (const probe of pixels.probes) expect(probe).toBeGreaterThanOrEqual(250);
    expect(pixels.whiteShare).toBeGreaterThan(0.9);
    expect(pixels.darkShare).toBeGreaterThan(0.0005);
    expect(pixels.darkShare).toBeLessThan(0.05);
  });

  test("REV-4: an image used in the draft and in two revisions is stored once", async ({
    page,
  }) => {
    await openEditor(page);
    await andWaitForSave(page, () => pasteImage(page));
    await expect.poll(() => drawnTypes(page)).toEqual(["image"]);
    await placeSheet(page, { size: "A4", orientation: "landscape" });

    const images = async () =>
      (await storedRows(page, "blobs")).filter((row) => String(row.mimeType).startsWith("image/"));
    await expect.poll(async () => (await images()).length).toBe(1);

    const a = await issueRevision(page);
    await closeRevisionList(page);
    await andWaitForSave(page, () =>
      drawShape(page, "ellipse", { x: 0.62, y: 0.3 }, { x: 0.7, y: 0.38 }),
    );
    const b = await issueRevision(page);
    expect([a.label, b.label]).toEqual(["A", "B"]);

    // Both revisions and the draft refer to the same file; it is one row.
    const [image] = await images();
    expect(await images()).toHaveLength(1);
    expect(a.fileIds).toEqual([image?.hash]);
    expect(b.fileIds).toEqual([image?.hash]);
    const boardId = boardPath(page).replace("/b/", "");
    const draft = (await storedRows(page, "drafts")).find((row) => row.boardId === boardId);
    expect(draft?.fileIds).toEqual([image?.hash]);
    // Each revision has its own frozen board and PDF.
    expect(new Set([a.sceneBlob, b.sceneBlob, a.pdfBlob, b.pdfBlob]).size).toBe(4);
    await openRevisionList(page);
  });
});
