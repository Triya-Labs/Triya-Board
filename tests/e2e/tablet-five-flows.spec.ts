import { boardPath, waitForCanvas } from "./canvas.ts";
import { expect, test } from "./fixtures.ts";
import { imagesOnCanvas, PAGE, samplePdf } from "./pdfInsert.ts";
import { downloadFrom, previewShown, readPdf, storedRevisions } from "./revisions.ts";
import { drawnTypes, sheetsOnCanvas } from "./sheets.ts";
import { strokeOnCanvas, tapTool, touchOnly } from "./touch.ts";

/**
 * The tablet acceptance test of PRD §2, as far as a browser engine can stand in for an iPad:
 * the five flows, in one go, with fingers and a pencil only. The keyboard and the mouse are taken
 * away (`touchOnly`), so a step that needs a key press or a hover fails. Gate M4 repeats it on a
 * real iPad with an Apple Pencil, which this cannot replace.
 */
test.describe("PRD §2: the five tablet flows, by touch and pencil, without a keyboard", () => {
  test("quick sketch, place a sheet, issue a revision, export the PDF, insert a PDF page", async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== "webkit", "The iPad project");
    test.setTimeout(120_000);
    const forbidden = await touchOnly(page);
    const menuItem = async (id: string) => {
      await page.getByTestId("main-menu-trigger").tap();
      await page.getByTestId(`menu-${id}`).tap();
    };

    // The very first start opens a blank board (HOME-3); from there, home.
    await page.goto("/");
    await waitForCanvas(page);
    await page.getByTestId("board-home").tap();
    await expect(page.getByTestId("home")).toBeVisible();

    await test.step("1. Quick sketch", async () => {
      await page.getByTestId("quick-sketch").tap();
      await expect(page).toHaveURL(/\/b\//);
      await waitForCanvas(page);
      // A box with a finger, a line with the pencil.
      await tapTool(page, "rectangle");
      await strokeOnCanvas(page, "touch", [
        { x: 0.5, y: 0.42 },
        { x: 0.62, y: 0.55 },
      ]);
      await tapTool(page, "freedraw");
      await strokeOnCanvas(page, "pen", [
        { x: 0.52, y: 0.6 },
        { x: 0.56, y: 0.64 },
        { x: 0.6, y: 0.6 },
        { x: 0.64, y: 0.64 },
      ]);
      await expect.poll(() => drawnTypes(page)).toEqual(["rectangle", "freedraw"]);
    });

    await test.step("2. Place a sheet", async () => {
      // "Sheets (0)" in the menu opens the dock's Sheets tab, with "Add sheet" on top (UI-12).
      await menuItem("sheets");
      await page.getByTestId("sheet-add").tap();
      await expect(page.getByTestId("paper-dialog")).toBeVisible();
      await page.getByTestId("paper-size-A4").tap();
      await page.getByTestId("paper-orientation-landscape").tap();
      await page.getByTestId("paper-confirm").tap();
      // The author's name is asked once, and is optional (TTL-3).
      await expect(page.getByTestId("author-dialog")).toBeVisible();
      await page.getByTestId("author-skip").tap();
      await expect(page.getByTestId("author-dialog")).toHaveCount(0);
      await expect.poll(async () => (await sheetsOnCanvas(page)).length).toBe(1);
      await page.locator(".sidebar.triya-dock").getByTestId("sidebar-close").tap();
      await expect(page.locator(".sidebar.triya-dock")).toHaveCount(0);
    });

    await test.step("3. Issue a revision", async () => {
      await menuItem("issue-revision");
      await expect(page.getByTestId("issue-dialog")).toBeVisible();
      // The label (A) and today's date are suggested: nothing needs typing.
      await expect(page.getByTestId("issue-label")).toHaveValue("A");
      await page.getByTestId("issue-preview").tap();
      expect(await previewShown(page)).toBe(1);
      await page.getByTestId("preview-confirm").tap();
      await expect(page.getByTestId("preview-dialog")).toHaveCount(0, { timeout: 30_000 });
      await expect
        .poll(async () => (await storedRevisions(page)).map((rev) => rev.label))
        .toEqual(["A"]);
    });

    await test.step("4. Export the PDF", async () => {
      const pdf = await downloadFrom(page, () => menuItem("export-pdf"));
      expect(pdf.fileName).toMatch(/Rev A.*\.pdf$/);
      const read = await readPdf(pdf.bytes);
      expect(read.pageCount).toBe(1);
      // A4 landscape, in points.
      expect(Math.round(read.pageSizes[0]?.width ?? 0)).toBe(842);
    });

    await test.step("5. Insert a PDF page", async () => {
      await menuItem("insert-pdf");
      await expect(page.getByTestId("insert-pdf-dialog")).toBeVisible();
      const [chooser] = await Promise.all([
        page.waitForEvent("filechooser"),
        page.getByTestId("insert-choose").tap(),
      ]);
      await chooser.setFiles({
        name: "drawing.pdf",
        mimeType: "application/pdf",
        buffer: samplePdf([PAGE.A4, PAGE.A4]),
      });
      const tile = page.getByTestId("insert-page-2");
      await expect(tile).toBeVisible();
      await tile.tap();
      await expect(tile).toHaveAttribute("aria-pressed", "true");
      await page.getByTestId("insert-confirm").tap();
      await expect(page.getByTestId("insert-pdf-dialog")).toHaveCount(0, { timeout: 30_000 });
      await expect.poll(async () => (await imagesOnCanvas(page)).length).toBe(1);
    });

    // All of it stayed on this board, and nothing needed a key.
    expect(boardPath(page)).toMatch(/^\/b\//);
    expect((await forbidden()).keys).toEqual([]);
  });
});
