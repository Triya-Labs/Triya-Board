import type { Page } from "@playwright/test";
import { andWaitForSave, chooseFromPdfMenu, drawShape, openEditor, selectTool } from "./canvas.ts";
import { expect, press, test } from "./fixtures.ts";
import {
  chooseMode,
  choosePages,
  confirmInsert,
  insertDialog,
  openPdfInDialog,
  PAGE,
  samplePdf,
} from "./pdfInsert.ts";
import {
  boardWithSheet,
  casualExportDialog,
  downloadFrom,
  downloadFromDraftPreview,
  fillIssueDetails,
  issueDialog,
  previewDialog,
  previewShown,
  readPdf,
  storedBlob,
  storedRevisions,
  waitForRevisions,
} from "./revisions.ts";
import { dragInDrawing, sheetsOnCanvas, zoomOutTo } from "./sheets.ts";
import { skipAuthorPrompt } from "./strip.ts";

/*
 * UI-15: one readiness check decides what the PDF actions offer. An empty board says how to
 * start; a drawn board without a sheet leads through a sheet to the issue; a draft download and
 * an issued record are named and shown apart; the preview says what is in the PDF and what is
 * left out before anything is handed out or stored.
 */

const pdfList = (page: Page) => page.getByTestId("pdf-menu-list");

async function openPdfMenu(page: Page) {
  await press(page, page.getByTestId("pdf-menu"));
  await expect(pdfList(page)).toBeVisible();
  return pdfList(page);
}

test.describe("UI-15: output readiness", () => {
  test("on an empty board both PDF actions are off with the reason, and Insert PDF works from there", async ({
    page,
  }) => {
    await openEditor(page);
    await waitForRevisions(page);
    const menu = await openPdfMenu(page);
    for (const item of ["menu-pdf-download", "menu-pdf-issue"]) {
      await expect(menu.getByTestId(item)).toBeDisabled();
      await expect(menu.getByTestId(item)).toContainText(
        "Draw something or insert a PDF to get started.",
      );
    }
    await press(page, menu.getByTestId("menu-pdf-insert-pdf"));
    await expect(insertDialog(page)).toBeVisible();
    await openPdfInDialog(page, samplePdf([PAGE.A4]), 1);
    await chooseMode(page, "background");
    await choosePages(page, [1]);
    await confirmInsert(page);
    await skipAuthorPrompt(page);
    await expect.poll(async () => (await sheetsOnCanvas(page)).length).toBe(1);

    // A sheet from the PDF page: the board is ready, and both actions are on.
    await andWaitForSave(page, () =>
      drawShape(page, "ellipse", { x: 0.48, y: 0.48 }, { x: 0.52, y: 0.52 }),
    );
    const ready = await openPdfMenu(page);
    await expect(ready.getByTestId("menu-pdf-download")).toBeEnabled();
    await expect(ready.getByTestId("menu-pdf-issue")).toBeEnabled();
    await expect(ready.getByTestId("menu-pdf-insert-pdf")).toHaveCount(0);
  });

  test("a drawn board without a sheet: Issue revision… goes through Fit to drawing to the preview, and the draft is a casual export", async ({
    page,
  }) => {
    await openEditor(page);
    await waitForRevisions(page);
    await andWaitForSave(page, () =>
      drawShape(page, "rectangle", { x: 0.45, y: 0.4 }, { x: 0.6, y: 0.55 }),
    );

    // "Download draft PDF" asks what to put on one page (OUT-4), and gives a DRAFT.
    await chooseFromPdfMenu(page, "download");
    const casual = casualExportDialog(page);
    await expect(casual).toBeVisible();
    const draft = await downloadFrom(page, () => press(page, casual.getByTestId("casual-export")));
    expect(draft.fileName).toMatch(/DRAFT\.pdf$/);
    expect((await readPdf(draft.bytes)).pageTexts[0]).toContain("DRAFT");
    expect(await sheetsOnCanvas(page)).toHaveLength(0);

    // "Issue revision…" offers a sheet first, then carries on without being asked again.
    await chooseFromPdfMenu(page, "issue");
    const offer = page.getByTestId("no-sheet-dialog");
    await expect(offer).toBeVisible();
    await press(page, offer.getByTestId("confirm-ok"));
    await skipAuthorPrompt(page);
    await expect(issueDialog(page)).toBeVisible();
    await expect(page.getByTestId("issue-steps").locator('[aria-current="step"]')).toHaveText(
      /Details/,
    );
    await fillIssueDetails(page);
    expect(await previewShown(page)).toBe(1);
    await press(page, page.getByTestId("preview-confirm"));
    await expect(previewDialog(page)).toHaveCount(0, { timeout: 30_000 });
    await expect
      .poll(async () => (await storedRevisions(page)).map((rev) => rev.label))
      .toEqual(["A"]);
  });

  test("Place sheet… from the issue also carries on to the details", async ({ page }) => {
    await openEditor(page);
    await waitForRevisions(page);
    await andWaitForSave(page, () =>
      drawShape(page, "rectangle", { x: 0.45, y: 0.4 }, { x: 0.6, y: 0.55 }),
    );
    await chooseFromPdfMenu(page, "issue");
    await press(page, page.getByTestId("no-sheet-place"));
    await expect(page.getByTestId("paper-dialog")).toBeVisible();
    await press(page, page.getByTestId("paper-confirm"));
    await skipAuthorPrompt(page);
    await expect(issueDialog(page)).toBeVisible();
  });

  test("the preview shows the sheet count, the file name and what is left out before confirming; then Rev A issued offers its PDF", async ({
    page,
  }) => {
    await openEditor(page);
    const sheet = await boardWithSheet(page);
    // Scratch beside the sheet: left out of the PDF.
    await zoomOutTo(page, 0.5);
    const edge = sheet.x + sheet.width;
    await andWaitForSave(page, async () => {
      await selectTool(page, "ellipse");
      await dragInDrawing(
        page,
        { x: edge + 60, y: sheet.y + 40 },
        { x: edge + 200, y: sheet.y + 140 },
      );
    });

    await chooseFromPdfMenu(page, "issue");
    await fillIssueDetails(page, { description: "For review" });
    await previewShown(page);
    const preview = previewDialog(page);
    await expect(preview.getByTestId("issue-steps").locator('[aria-current="step"]')).toHaveText(
      /Preview/,
    );
    await expect(preview.getByTestId("preview-sheet-count")).toHaveAttribute("data-count", "1");
    await expect(preview.getByTestId("preview-file-name")).toHaveText("Rev A Untitled sketch.pdf");
    await expect(preview.getByTestId("preview-outside-count")).toHaveAttribute("data-count", "1");
    await expect(preview.getByTestId("preview-confirm-line")).toHaveText(
      "Rev A · 1 page · Rev A Untitled sketch.pdf",
    );

    // The switch lists what is left out; the PDF's pages are not touched by it.
    const pages = await preview.getByTestId("preview-page").count();
    const outsideSwitch = preview.getByTestId("preview-outside-switch");
    await expect(outsideSwitch).toHaveAttribute("aria-checked", "false");
    await expect(preview.getByTestId("outside-list")).toHaveCount(0);
    await press(page, outsideSwitch);
    await expect(outsideSwitch).toHaveAttribute("aria-checked", "true");
    await expect(preview.getByTestId("outside-item")).toHaveCount(1);
    await expect(preview.getByTestId("outside-item")).toHaveAttribute("data-type", "ellipse");
    expect(await preview.getByTestId("preview-page").count()).toBe(pages);

    await press(page, page.getByTestId("preview-confirm"));
    await expect(preview).toHaveCount(0, { timeout: 30_000 });
    const [issued] = await storedRevisions(page);
    if (!issued) throw new Error("Nothing was issued");

    // "Rev A issued", with its PDF, byte for byte.
    const notice = page.getByTestId("notice").filter({ hasText: "Rev A issued" });
    await expect(notice).toBeVisible();
    const file = await downloadFrom(page, () =>
      press(page, notice.getByRole("button", { name: "Download issued PDF" })),
    );
    expect(file.fileName).toBe("Rev A Untitled sketch.pdf");
    expect(file.bytes.equals(await storedBlob(page, issued.pdfBlob))).toBe(true);

    // Nothing changed since: the menu names the issued PDF.
    const menu = await openPdfMenu(page);
    await expect(menu.getByTestId("menu-pdf-download")).toHaveText("Download issued PDF (Rev A)");
    await page.keyboard.press("Escape");
  });

  test("Download draft PDF shows the DRAFT PDF with its facts before handing it out", async ({
    page,
  }) => {
    await openEditor(page);
    await boardWithSheet(page);
    await chooseFromPdfMenu(page, "download");
    const preview = page.getByTestId("draft-preview-dialog");
    await expect(preview).toBeVisible({ timeout: 30_000 });
    await expect(preview.getByTestId("preview-file-name")).toHaveText("Untitled sketch DRAFT.pdf");
    await expect(preview.getByTestId("preview-sheet-count")).toContainText("marked DRAFT");
    const file = await downloadFrom(page, () => downloadFromDraftPreview(page));
    expect(file.fileName).toBe("Untitled sketch DRAFT.pdf");
    expect((await readPdf(file.bytes)).pageTexts[0]).toContain("DRAFT");
    expect(await storedRevisions(page)).toEqual([]);
  });
});
