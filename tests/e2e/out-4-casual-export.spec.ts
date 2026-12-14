import type { Page } from "@playwright/test";
import { andWaitForSave, drawShape, openEditor, openMainMenu, typeText } from "./canvas.ts";
import { expect, press, test } from "./fixtures.ts";
import {
  casualExportDialog,
  chooseExportPdf,
  downloadFrom,
  downloadFromDraftPreview,
  readPdf,
  storedRevisions,
  textOnPage,
  waitForRevisions,
} from "./revisions.ts";
import { clickInDrawing, drawnTypes, sheetsOnCanvas } from "./sheets.ts";
import { skipAuthorPrompt } from "./strip.ts";
import { minTarget } from "./touchAudit.ts";

/** Paper sizes in points, as a PDF states them. */
const A4 = { short: 595.28, long: 841.89 };
const A3 = { short: 841.89, long: 1190.55 };

interface Drawn {
  readonly id: string;
  readonly type: string;
  readonly text?: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

async function drawn(page: Page): Promise<Drawn[]> {
  return page.evaluate(() =>
    (window.__triyaCanvas?.getElements() ?? []).map((element) => {
      const { id, type, x, y, width, height } = element;
      const { text } = element as { text?: string };
      return { id, type, text, x, y, width, height };
    }),
  );
}

const selection = (page: Page) =>
  page.evaluate(() => window.__triyaCanvas?.getSelectedElementIds() ?? []);

/** Selects nothing, with a click on a bare part of the canvas. */
async function selectNothing(page: Page): Promise<void> {
  const all = await drawn(page);
  const right = Math.max(...all.map((element) => element.x + element.width));
  const top = Math.min(...all.map((element) => element.y));
  await clickInDrawing(page, { x: right + 60, y: top - 40 });
  await expect.poll(() => selection(page)).toEqual([]);
}

/** A rectangle with two notes: a sketch on a board that has no sheet. */
async function sketch(page: Page): Promise<void> {
  await openEditor(page);
  await andWaitForSave(page, async () => {
    await drawShape(page, "rectangle", { x: 0.3, y: 0.3 }, { x: 0.42, y: 0.42 });
    await typeText(page, "Pump P-101", { x: 0.5, y: 0.5 });
    await typeText(page, "Spare nozzle", { x: 0.7, y: 0.7 });
  });
  await waitForRevisions(page);
}

test.describe("OUT-4: casual export of a board without sheets", () => {
  test("everything on the board goes on one page of the chosen paper, and nothing is kept", async ({
    page,
  }) => {
    // 44 px by touch, 36 px with a mouse (UI-3, DECISIONS D-050).
    const target = await minTarget(page);
    await sketch(page);
    await selectNothing(page);
    const before = await drawn(page);

    await chooseExportPdf(page);
    const dialog = casualExportDialog(page);
    await expect(dialog).toBeVisible();
    // Nothing is selected, so there is nothing to choose between, and the dialog says why.
    await expect(dialog.getByTestId("casual-scope-everything")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(dialog.getByTestId("casual-scope-selection")).toBeDisabled();
    await expect(dialog.getByTestId("casual-no-selection")).toBeVisible();
    // The paper offered is the smallest the sketch fits on at its drawn size, turned the way
    // the sketch is.
    const wide =
      Math.max(...before.map((element) => element.x + element.width)) -
      Math.min(...before.map((element) => element.x));
    const high =
      Math.max(...before.map((element) => element.y + element.height)) -
      Math.min(...before.map((element) => element.y));
    await expect(dialog.getByTestId("paper-size-A4")).toHaveAttribute("aria-checked", "true");
    await expect(
      dialog.getByTestId(`paper-orientation-${high > wide ? "portrait" : "landscape"}`),
    ).toHaveAttribute("aria-checked", "true");
    // Every choice is large enough for a finger.
    for (const id of ["casual-scope-everything", "paper-size-A3", "casual-export", "casual-fit"]) {
      const box = await dialog.getByTestId(id).boundingBox();
      expect(box?.height, id).toBeGreaterThanOrEqual(target);
      expect(box?.width, id).toBeGreaterThanOrEqual(target);
    }

    await press(page, dialog.getByTestId("paper-size-A3"));
    await press(page, dialog.getByTestId("paper-orientation-portrait"));
    const file = await downloadFrom(page, () => press(page, dialog.getByTestId("casual-export")));
    await expect(dialog).toHaveCount(0);

    // One page of A3 portrait, marked as a draft: it is not a revision.
    expect(file.fileName).toBe("Untitled sketch DRAFT.pdf");
    const pdf = await readPdf(file.bytes);
    expect(pdf.pageCount).toBe(1);
    expect(pdf.pageSizes[0]?.width).toBeCloseTo(A3.short, 1);
    expect(pdf.pageSizes[0]?.height).toBeCloseTo(A3.long, 1);
    expect(pdf.pageTexts[0]).toContain("DRAFT");

    // Both notes are on it as real text, at their drawn size: nothing had to be reduced.
    const texts = await textOnPage(file.bytes);
    const pump = texts.find((item) => item.text === "Pump P-101");
    const spare = texts.find((item) => item.text === "Spare nozzle");
    expect(pump, "the first note is real text").toBeDefined();
    expect(spare, "the second note is real text").toBeDefined();
    const note = before.find((element) => element.text === "Pump P-101");
    const fontSize = await page.evaluate(
      (id) =>
        (
          window.__triyaCanvas?.getElements().find((element) => element.id === id) as
            | { fontSize?: number }
            | undefined
        )?.fontSize ?? 0,
      note?.id ?? "",
    );
    expect(pump?.size).toBeCloseTo(fontSize * 0.75, 1);

    // The sketch sits in the middle of the page.
    const left = Math.min(...before.map((element) => element.x));
    const right = Math.max(...before.map((element) => element.x + element.width));
    const middle = (left + right) / 2;
    const pumpStart = (note?.x ?? 0) - middle;
    expect(pump?.x).toBeCloseTo(A3.short / 2 + pumpStart * 0.75, 0);

    // The board is as it was: no sheet, no revision, nothing new drawn.
    expect(await drawn(page)).toEqual(before);
    expect(await sheetsOnCanvas(page)).toEqual([]);
    expect(await storedRevisions(page)).toEqual([]);
  });

  test("only what is selected goes on the page when that is chosen", async ({ page }) => {
    await sketch(page);
    await selectNothing(page);
    const all = await drawn(page);
    const pump = all.find((element) => element.text === "Pump P-101");
    if (!pump) throw new Error("The note was not written");
    await clickInDrawing(page, { x: pump.x + pump.width / 2, y: pump.y + pump.height / 2 });
    await expect.poll(() => selection(page)).toEqual([pump.id]);

    await chooseExportPdf(page);
    const dialog = casualExportDialog(page);
    // A selection is what the user came with: it is the first answer.
    await expect(dialog.getByTestId("casual-scope-selection")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(dialog.getByTestId("casual-no-selection")).toHaveCount(0);
    await press(page, dialog.getByTestId("paper-size-A4"));
    await press(page, dialog.getByTestId("paper-orientation-landscape"));
    const file = await downloadFrom(page, () => press(page, dialog.getByTestId("casual-export")));

    const pdf = await readPdf(file.bytes);
    expect(pdf.pageCount).toBe(1);
    expect(pdf.pageSizes[0]?.width).toBeCloseTo(A4.long, 1);
    expect(pdf.pageSizes[0]?.height).toBeCloseTo(A4.short, 1);
    const texts = (await textOnPage(file.bytes)).filter((item) => !item.text.includes("DRAFT"));
    expect(texts.map((item) => item.text)).toEqual(["Pump P-101"]);
    // The one note is in the middle of the page, left to right: its box on the canvas is.
    const [only] = texts;
    expect(only?.x).toBeCloseTo(A4.long / 2 - (pump.width / 2) * 0.75, 0);

    // Everything on the board is still one press away.
    await selectNothing(page);
    await clickInDrawing(page, { x: pump.x + pump.width / 2, y: pump.y + pump.height / 2 });
    await expect.poll(() => selection(page)).toEqual([pump.id]);
    await chooseExportPdf(page);
    await press(page, dialog.getByTestId("casual-scope-everything"));
    const whole = await downloadFrom(page, () => press(page, dialog.getByTestId("casual-export")));
    const wholeTexts = (await textOnPage(whole.bytes)).map((item) => item.text);
    expect(wholeTexts).toEqual(expect.arrayContaining(["Pump P-101", "Spare nozzle"]));
    expect(await storedRevisions(page)).toEqual([]);
  });

  test("a sketch larger than the paper is reduced to fit on it", async ({ page }) => {
    await openEditor(page);
    await andWaitForSave(page, async () => {
      await drawShape(page, "rectangle", { x: 0.3, y: 0.3 }, { x: 0.42, y: 0.42 });
      await typeText(page, "North end", { x: 0.5, y: 0.5 });
    });
    await waitForRevisions(page);
    // A second note far away: the two no longer fit on A4 at their drawn size.
    const far = await page.evaluate(() => {
      const canvas = window.__triyaCanvas;
      const note = canvas?.getElements().find((element) => element.type === "text");
      if (!canvas || !note) throw new Error("The note was not written");
      const copy = { ...note, id: "far-note", x: note.x + 4000, y: note.y + 1500 };
      canvas.applyElements([...canvas.getElements(), copy], { undoable: true });
      return { from: note.x, to: copy.x };
    });
    await expect.poll(async () => (await drawn(page)).length).toBe(3);

    await chooseExportPdf(page);
    const dialog = casualExportDialog(page);
    await press(page, dialog.getByTestId("casual-scope-everything"));
    // The largest paper is offered for a drawing no paper holds at its drawn size.
    await expect(dialog.getByTestId("paper-size-A2")).toHaveAttribute("aria-checked", "true");
    await press(page, dialog.getByTestId("paper-size-A4"));
    const file = await downloadFrom(page, () => press(page, dialog.getByTestId("casual-export")));

    const pdf = await readPdf(file.bytes);
    expect(pdf.pageSizes[0]?.width).toBeCloseTo(A4.long, 1);
    const notes = (await textOnPage(file.bytes)).filter((item) => item.text === "North end");
    expect(notes).toHaveLength(2);
    // Both are on the page, inside its margins, and as far apart as the reduction leaves them.
    const [first, second] = [...notes].sort((a, b) => a.x - b.x);
    expect(first?.x).toBeGreaterThan(20);
    expect((second?.x ?? 0) + (second?.width ?? 0)).toBeLessThan(A4.long - 20);
    const reduction = ((far.to - far.from) * 0.75) / ((second?.x ?? 0) - (first?.x ?? 0));
    expect(reduction).toBeGreaterThan(3);
    expect(first?.size).toBeCloseTo(second?.size ?? 0, 3);
  });

  test("the dialog can give the board a sheet instead, and an empty board has nothing to export", async ({
    page,
  }) => {
    await openEditor(page);
    await waitForRevisions(page);
    // Nothing drawn: there is nothing to ask.
    await chooseExportPdf(page);
    await expect(page.getByTestId("notice").last()).toContainText(
      "Draw something or insert a PDF to get started.",
    );
    await expect(casualExportDialog(page)).toHaveCount(0);

    await andWaitForSave(page, () =>
      drawShape(page, "rectangle", { x: 0.4, y: 0.4 }, { x: 0.55, y: 0.55 }),
    );
    await chooseExportPdf(page);
    const dialog = casualExportDialog(page);
    await expect(dialog).toBeVisible();
    // Cancel leaves everything as it was.
    await press(page, dialog.getByTestId("casual-cancel"));
    await expect(dialog).toHaveCount(0);
    expect(await drawnTypes(page)).toEqual(["rectangle"]);

    await chooseExportPdf(page);
    await press(page, dialog.getByTestId("casual-fit"));
    await expect(dialog).toHaveCount(0);
    await skipAuthorPrompt(page);
    await expect.poll(async () => (await sheetsOnCanvas(page)).length).toBe(1);

    // With a sheet, "Download draft PDF" is the board's PDF again: one page for the sheet, no
    // question; it is shown before it is handed out (UI-15).
    await openMainMenu(page);
    const file = await downloadFrom(page, async () => {
      await press(page, page.getByTestId("menu-export-pdf"));
      await downloadFromDraftPreview(page);
    });
    await expect(casualExportDialog(page)).toHaveCount(0);
    expect((await readPdf(file.bytes)).pageCount).toBe(1);
  });
});
