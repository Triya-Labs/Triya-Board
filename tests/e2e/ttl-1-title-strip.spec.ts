import type { Page } from "@playwright/test";
import { andWaitForSave, drawShape, openEditor, selectTool, waitForCanvas } from "./canvas.ts";
import { closeDock } from "./dock.ts";
import { expect, press, test } from "./fixtures.ts";
import {
  createBoard,
  createProject,
  leaveBoard,
  rowAction,
  startAtHome,
  storedRows,
  treeRow,
} from "./home.ts";
import type { SheetOnCanvas } from "./sheets.ts";
import {
  clickInDrawing,
  dragInDrawing,
  drawnTypes,
  openSheetList,
  placeSheet,
  redo,
  sheetInView,
  sheetRow,
  sheetsOnCanvas,
  undo,
} from "./sheets.ts";
import type { StripPart } from "./strip.ts";
import {
  authorDialog,
  chooseStripVariant,
  skipAuthorPrompt,
  stripFields,
  stripParts,
  stripTexts,
  todayOnStrip,
  waitForStoredStrips,
} from "./strip.ts";

const mm = (value: number) => (value * 96) / 25.4;

/** How far the strip stands in from the sheet's edges, and how high it is, on paper. */
const INSET = mm(5);
const HEIGHT = mm(15);

/** The parts of one sheet's strip, by part name. */
async function stripOf(page: Page, sheetId: string): Promise<Record<string, StripPart>> {
  const parts: Record<string, StripPart> = {};
  for (const part of await stripParts(page)) {
    if (part.sheetId === sheetId) parts[part.part] = part;
  }
  return parts;
}

/** Each strip part's id and version, to tell whether anything was written again. */
const versions = (parts: readonly StripPart[]) =>
  parts.map((part) => `${part.id}@${part.version}`).sort();

/** Waits until the sheet's strip is on the canvas, and returns its parts. */
async function stripOn(page: Page, sheet: SheetOnCanvas): Promise<Record<string, StripPart>> {
  await expect
    .poll(async () => Object.keys(await stripOf(page, sheet.id)).length, {
      message: "the sheet has its title strip",
    })
    .toBeGreaterThan(0);
  return stripOf(page, sheet.id);
}

/** Renames the open board through its title in the board bar. */
async function renameBoard(page: Page, title: string): Promise<void> {
  await press(page, page.getByTestId("board-title"));
  await expect(page.getByTestId("rename-dialog")).toBeVisible();
  await page.getByTestId("rename-input").fill(title);
  await press(page, page.getByTestId("rename-save"));
  await expect(page.getByTestId("rename-dialog")).toHaveCount(0);
}

test.describe("TTL-1, TTL-2: every sheet carries a title strip", () => {
  test("a placed sheet gets its strip along the bottom edge, filled in from the board", async ({
    page,
  }) => {
    await openEditor(page);
    const sheet = await placeSheet(page);
    const strip = await stripOn(page, sheet);

    // A quick sketch in Unfiled: no project, no number, and no author was given.
    expect(await stripFields(page, sheet.id)).toEqual({
      title: "Untitled sketch",
      revision: "–",
      date: await todayOnStrip(page),
      sheet: "1 of 1",
      scale: "NTS",
    });
    const texts = await stripTexts(page, sheet.id);
    expect(texts).toMatchObject({
      "label:title": "TITLE",
      "label:revision": "REV",
      "label:date": "DATE",
      "label:sheet": "SHEET",
      "label:scale": "SCALE",
    });
    expect(Object.keys(texts).filter((part) => /project|number|author/.test(part))).toEqual([]);

    // The strip stands inside the sheet, along its bottom edge, the same distance from the
    // left, the right and the bottom.
    const frame = strip.frame;
    if (!frame) throw new Error("The strip has no outline");
    expect(frame.type).toBe("rectangle");
    expect(frame.x).toBeCloseTo(sheet.x + INSET, 6);
    expect(frame.width).toBeCloseTo(sheet.width - 2 * INSET, 6);
    expect(frame.height).toBeCloseTo(HEIGHT, 6);
    expect(frame.y + frame.height).toBeCloseTo(sheet.y + sheet.height - INSET, 6);

    // It is made of ordinary shapes: rectangles, lines and text in the clean font, all locked,
    // grouped, and on the sheet's frame. Every part lies inside the strip's outline.
    const parts = Object.values(strip);
    expect(new Set(parts.map((part) => part.type))).toEqual(new Set(["rectangle", "line", "text"]));
    for (const part of parts) {
      expect(part.locked, part.part).toBe(true);
      expect(part.frameId, part.part).toBe(sheet.id);
      expect(part.groupIds, part.part).toEqual([`${sheet.id}:strip`]);
      expect(part.id, part.part).toBe(`${sheet.id}:strip:${part.part}`);
      expect(part.x, part.part).toBeGreaterThanOrEqual(frame.x - 0.01);
      expect(part.y, part.part).toBeGreaterThanOrEqual(frame.y - 0.01);
      expect(part.x + part.width, part.part).toBeLessThanOrEqual(frame.x + frame.width + 0.01);
      expect(part.y + part.height, part.part).toBeLessThanOrEqual(frame.y + frame.height + 0.01);
      if (part.type === "text") {
        // FONT_FAMILY.Nunito, Excalidraw's "Normal" font: the strip never follows the board's
        // drawing style.
        expect(part.fontFamily, part.part).toBe(6);
        expect(part.width, part.part).toBeGreaterThan(0);
        expect(part.height, part.part).toBeGreaterThan(0);
      }
    }

    // The strip is no part of what the person drew.
    expect(await drawnTypes(page)).toEqual(["frame"]);
  });

  test("renaming the board updates the strip on every sheet", async ({ page }) => {
    await openEditor(page);
    const first = await placeSheet(page);
    const second = await placeSheet(page, { size: "A4", orientation: "portrait" });
    await stripOn(page, second);
    const before = await stripOf(page, first.id);

    await renameBoard(page, "Pump skid, general arrangement");
    for (const sheet of [first, second]) {
      await expect
        .poll(async () => (await stripFields(page, sheet.id)).title)
        .toBe("Pump skid, general arrangement");
    }

    // Only the title was written again: every other part of the strip is as it was.
    const after = await stripOf(page, first.id);
    const rewritten = Object.keys(after).filter(
      (part) => after[part]?.version !== before[part]?.version,
    );
    expect(rewritten).toEqual(["field:title"]);
  });

  test("a long title and project wrap to a second line and are then cut short, inside their cells", async ({
    page,
  }) => {
    const project = "Plant 2 cooling water system retrofit and debottlenecking study";
    const title =
      "Cooling water pump skid with duplex strainer and bypass, general arrangement, sections and details";
    await startAtHome(page);
    await createProject(page, { name: project, prefix: "SK-" });
    await createBoard(page, "project", project, { title });
    // The narrowest paper: the least room for the two cells that stretch.
    const sheet = await placeSheet(page, { size: "A4", orientation: "portrait" });
    await stripOn(page, sheet);

    const fields = await stripFields(page, sheet.id);
    // Two lines each, broken between words, the second ending in an ellipsis.
    expect(fields.title).toMatch(/^Cooling water [^\n]*\n[^\n]*…$/);
    expect(fields.project).toMatch(/^Plant 2 [^\n]*\n[^\n]*…$/);
    expect(fields.number).toBe("SK-001");

    const strip = await stripOf(page, sheet.id);
    const frame = strip.frame;
    if (!frame) throw new Error("The strip has no outline");
    // Each stays short of the rule that begins the next cell, and above the strip's bottom.
    for (const [field, next] of [
      ["project", "title"],
      ["title", "number"],
    ] as const) {
      const shown = strip[`field:${field}`];
      const rule = strip[`rule:${next}`];
      if (!shown || !rule) throw new Error("The strip is not complete");
      expect(shown.x + shown.width, field).toBeLessThanOrEqual(rule.x);
      expect(shown.y + shown.height, field).toBeLessThanOrEqual(frame.y + frame.height);
    }
    // The strip itself is as high as on any other sheet: it never grows.
    expect(frame.height).toBeCloseTo(HEIGHT, 6);
  });

  test("“X of Y” follows the sheets as they are added, reordered and removed", async ({ page }) => {
    await openEditor(page);
    const first = await placeSheet(page);
    await expect.poll(async () => (await stripFields(page, first.id)).sheet).toBe("1 of 1");
    const second = await placeSheet(page, { size: "A4", orientation: "portrait" });
    const third = await placeSheet(page, { size: "Letter", orientation: "landscape" });
    const numbers = async () => [
      (await stripFields(page, first.id)).sheet,
      (await stripFields(page, second.id)).sheet,
      (await stripFields(page, third.id)).sheet,
    ];
    await expect.poll(numbers).toEqual(["1 of 3", "2 of 3", "3 of 3"]);

    // The third sheet moves to the front: every strip says its new place.
    await openSheetList(page);
    await press(page, sheetRow(page, 3).getByTestId("sheet-up"));
    await press(page, sheetRow(page, 2).getByTestId("sheet-up"));
    await expect.poll(numbers).toEqual(["2 of 3", "3 of 3", "1 of 3"]);

    // One step back in the history, and the strips follow.
    await undo(page);
    await expect.poll(numbers).toEqual(["1 of 3", "3 of 3", "2 of 3"]);
    await redo(page);
    await expect.poll(numbers).toEqual(["2 of 3", "3 of 3", "1 of 3"]);

    // The second sheet (now the last) is removed: its strip goes with it, and the others count
    // to two. (The canvas's Undo and Redo are outside the dock, which closes on a tap outside.)
    await openSheetList(page);
    await press(page, sheetRow(page, 3).getByTestId("sheet-remove"));
    await expect.poll(numbers).toEqual(["2 of 2", undefined, "1 of 2"]);
    expect(await stripOf(page, second.id)).toEqual({});
    expect(await drawnTypes(page)).toEqual(["frame", "frame"]);
  });

  test("a board in a project shows its project and number", async ({ page }) => {
    await startAtHome(page);
    await createProject(page, { name: "Plant 2 retrofit", prefix: "SK-" });
    await createBoard(page, "project", "Plant 2 retrofit", { title: "Valve pit" });
    const sheet = await placeSheet(page);
    await stripOn(page, sheet);

    expect(await stripFields(page, sheet.id)).toEqual({
      project: "Plant 2 retrofit",
      title: "Valve pit",
      number: "SK-001",
      revision: "–",
      date: await todayOnStrip(page),
      sheet: "1 of 1",
      scale: "NTS",
    });
    expect(await stripTexts(page, sheet.id)).toMatchObject({
      "label:project": "PROJECT",
      "label:number": "NUMBER",
    });

    // The cells stand side by side in their order, and fill the strip from end to end.
    const strip = await stripOf(page, sheet.id);
    const order = ["project", "title", "number", "revision", "date", "sheet", "scale"];
    const lefts = order.map((field) => strip[`field:${field}`]?.x ?? Number.NaN);
    expect(lefts).toEqual([...lefts].sort((a, b) => a - b));

    // Taking the number away closes the strip up: no empty box is left behind.
    await press(page, page.getByTestId("board-title"));
    await page.getByTestId("number-input").fill("");
    await press(page, page.getByTestId("rename-save"));
    await expect(page.getByTestId("rename-dialog")).toHaveCount(0);
    await expect
      .poll(async () => Object.keys(await stripFields(page, sheet.id)))
      .not.toContain("number");
    const closed = await stripOf(page, sheet.id);
    expect(Object.keys(closed).filter((part) => part.includes("number"))).toEqual([]);
    // The cells to its right stay where they were; project and title share the room it left.
    expect(closed["rule:revision"]?.x).toBeCloseTo(strip["rule:revision"]?.x ?? Number.NaN, 6);
    expect(closed["rule:title"]?.x).toBeGreaterThan((strip["rule:title"]?.x ?? Number.NaN) + 1);
    expect(Object.keys(closed).filter((part) => part.startsWith("rule:"))).toHaveLength(5);
  });

  test("the strip moves and grows with its sheet, and prints at the same size", async ({
    page,
  }) => {
    await openEditor(page);
    const sheet = await placeSheet(page);
    await stripOn(page, sheet);

    // Take the sheet by its left edge and move it, up, so that the corner pulled next stays clear
    // of the view group in the bottom row of a 720 px window.
    const hold = { x: sheet.x, y: sheet.y + sheet.height * 0.3 };
    await dragInDrawing(page, hold, { x: hold.x + 90, y: hold.y - 60 });
    await expect.poll(async () => (await sheetsOnCanvas(page))[0]?.x).not.toBeCloseTo(sheet.x, 0);
    const [moved] = await sheetsOnCanvas(page);
    if (!moved) throw new Error("The sheet is gone");
    await expect
      .poll(async () => {
        const frame = (await stripOf(page, sheet.id)).frame;
        return frame ? [frame.x - moved.x, frame.y + frame.height - moved.y] : [];
      })
      .toEqual([expect.closeTo(INSET, 6), expect.closeTo(moved.height - INSET, 6)]);

    // Pull the sheet's corner out: what is drawn on it now prints smaller, the strip does not.
    await clickInDrawing(page, { x: moved.x, y: moved.y + moved.height / 2 });
    await expect
      .poll(() => page.evaluate(() => window.__triyaCanvas?.getSelectedElementIds()))
      .toEqual([sheet.id]);
    const corner = { x: moved.x + moved.width, y: moved.y + moved.height };
    await dragInDrawing(page, corner, { x: corner.x + 300, y: corner.y + 200 }, { x: 4, y: 4 });
    await expect
      .poll(async () => (await sheetsOnCanvas(page))[0]?.width ?? 0)
      .toBeGreaterThan(moved.width + 100);
    // A corner pulled by hand leaves the frame in some other shape for a moment; the sheet rule
    // then gives it its paper's shape again, and the strip follows that. Read the sheet only
    // once it has settled, or the strip is compared with a sheet that no longer exists.
    const paperShape = sheet.height / sheet.width;
    await expect
      .poll(
        async () => {
          const [now] = await sheetsOnCanvas(page);
          return now ? Math.abs(now.height / now.width - paperShape) : Number.NaN;
        },
        { message: "the grown sheet has its paper's shape again" },
      )
      .toBeLessThan(1e-9);
    const [grown] = await sheetsOnCanvas(page);
    if (!grown) throw new Error("The sheet is gone");
    const scale = grown.width / sheet.width;
    await expect
      .poll(async () => (await stripOf(page, sheet.id)).frame?.height ?? 0)
      .toBeCloseTo(HEIGHT * scale, 6);
    const strip = await stripOf(page, sheet.id);
    expect(strip.frame?.x).toBeCloseTo(grown.x + INSET * scale, 6);
    expect(strip.frame?.width).toBeCloseTo(grown.width - 2 * INSET * scale, 6);
    expect((strip.frame?.y ?? 0) + (strip.frame?.height ?? 0)).toBeCloseTo(
      grown.y + grown.height - INSET * scale,
      6,
    );
    // 9 pt on paper, whatever the sheet's size on the canvas.
    expect(strip["field:title"]?.fontSize).toBeCloseTo(((9 * 96) / 72) * scale, 6);
  });

  test("undo after placing a sheet takes the strip with it, and redo brings both back", async ({
    page,
  }) => {
    await openEditor(page);
    const sheet = await placeSheet(page);
    await stripOn(page, sheet);

    await undo(page);
    await expect.poll(() => sheetsOnCanvas(page)).toEqual([]);
    await expect.poll(() => stripParts(page)).toEqual([]);

    await redo(page);
    await expect.poll(async () => (await sheetsOnCanvas(page)).length).toBe(1);
    await expect.poll(async () => (await stripFields(page, sheet.id)).sheet).toBe("1 of 1");
  });
});

test.describe("TTL-1: the strip is the app's, not the drawing's", () => {
  test("strip elements cannot be selected or moved on the canvas", async ({ page }) => {
    await openEditor(page);
    const sheet = await placeSheet(page);
    const strip = await stripOn(page, sheet);
    const before = await stripParts(page);
    const title = strip["field:title"];
    const frame = strip.frame;
    if (!title || !frame) throw new Error("The strip is not complete");
    const selected = () => page.evaluate(() => window.__triyaCanvas?.getSelectedElementIds());
    await selectTool(page, "selection");

    // A click on the title, and one on the strip's outline: nothing is selected.
    await clickInDrawing(page, { x: title.x + title.width / 2, y: title.y + title.height / 2 });
    expect(await selected()).toEqual([]);
    await clickInDrawing(page, { x: frame.x + frame.width / 2, y: frame.y });
    expect(await selected()).toEqual([]);

    // A drag that starts on the strip moves nothing.
    const hold = { x: title.x + title.width / 2, y: title.y + title.height / 2 };
    await dragInDrawing(page, hold, { x: hold.x + 120, y: hold.y - 160 });
    expect(await selected()).toEqual([]);
    expect(await stripParts(page)).toEqual(before);

    // A selection box drawn across the whole strip, from inside the sheet, takes none of it.
    await dragInDrawing(
      page,
      { x: frame.x + frame.width * 0.2, y: frame.y - 40 },
      { x: frame.x + frame.width * 0.8, y: frame.y + frame.height / 2 },
    );
    expect(await selected()).toEqual([]);
    expect(await stripParts(page)).toEqual(before);
    const [still] = await sheetsOnCanvas(page);
    expect(still).toEqual(sheet);
  });

  test("a strip part that was unlocked, retyped, moved or deleted is put back", async ({
    page,
  }) => {
    await openEditor(page);
    const sheet = await placeSheet(page);
    await stripOn(page, sheet);
    const before = await stripParts(page);
    const plain = (parts: readonly StripPart[]) =>
      parts.map(({ version: _version, ...part }) => part).sort((a, b) => a.id.localeCompare(b.id));

    // What "Unlock all" and an edit in the app would leave behind: the title unlocked, moved
    // and retyped, the outline unlocked, and a rule deleted.
    await page.evaluate((sheetId) => {
      const canvas = window.__triyaCanvas;
      if (!canvas) throw new Error("The canvas test hook is missing");
      const changed = canvas
        .getElements()
        .filter((element) => element.id !== `${sheetId}:strip:rule:revision`)
        .map((element) => {
          if (element.id === `${sheetId}:strip:field:title`) {
            return { ...element, locked: false, x: element.x + 40, text: "Mine now" };
          }
          if (element.id === `${sheetId}:strip:frame`) return { ...element, locked: false };
          return element;
        });
      canvas.applyElements(changed, { undoable: true });
    }, sheet.id);

    await expect.poll(async () => plain(await stripParts(page))).toEqual(plain(before));
    // The rest of the strip was not written again.
    const after = await stripParts(page);
    const rewritten = after
      .filter((part) => part.version !== before.find((was) => was.id === part.id)?.version)
      .map((part) => part.part)
      .sort();
    expect(rewritten).toEqual(["field:title", "frame", "rule:revision"]);
  });

  test("the strip is left alone by other edits and by a reload", async ({ page }) => {
    await openEditor(page);
    const sheet = await placeSheet(page);
    await stripOn(page, sheet);
    const placed = versions(await waitForStoredStrips(page));

    // Drawing next to the sheet and on it does not touch the strip.
    await andWaitForSave(page, () =>
      drawShape(page, "rectangle", { x: 0.55, y: 0.4 }, { x: 0.65, y: 0.5 }),
    );
    expect(versions(await stripParts(page))).toEqual(placed);

    // The stored strip is what the app would make again: after a reload nothing is rewritten,
    // and nothing is saved.
    await page.reload();
    await waitForCanvas(page);
    await sheetStripSettled(page, sheet.id);
    expect(versions(await stripParts(page))).toEqual(placed);
    expect(versions(await waitForStoredStrips(page))).toEqual(placed);
    await expect(page.getByTestId("save-status")).toHaveAttribute("data-save-count", "0");
  });
});

/** Gives the reconciler time to run after a board was opened: the strip is on the canvas, and its font is in. */
async function sheetStripSettled(page: Page, sheetId: string): Promise<void> {
  await expect
    .poll(async () => Object.keys(await stripOf(page, sheetId)).length)
    .toBeGreaterThan(0);
  await page.evaluate(() => document.fonts.ready);
  // Two frames: the reconciler runs on the settled scene, after the canvas has painted.
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
}

test.describe("TTL-1: which strip a board carries", () => {
  test("“None” removes the strip, and “Minimal” brings it back; the choice is kept", async ({
    page,
  }) => {
    await openEditor(page);
    const sheet = await placeSheet(page);
    await stripOn(page, sheet);

    await chooseStripVariant(page, "none");
    await expect.poll(() => stripParts(page)).toEqual([]);
    expect(await drawnTypes(page)).toEqual(["frame"]);
    // Kept with the board, and gone from its stored drawing.
    await expect.poll(async () => (await storedRows(page, "boards"))[0]?.stripVariant).toBe("none");
    await andWaitForSave(page, () =>
      drawShape(page, "rectangle", { x: 0.55, y: 0.4 }, { x: 0.65, y: 0.5 }),
    );

    await page.reload();
    await waitForCanvas(page);
    expect(await stripParts(page)).toEqual([]);
    // A new sheet on this board gets none either.
    const second = await placeSheet(page, { size: "A4", orientation: "portrait" });
    await sheetInView(page, second);
    expect(await stripParts(page)).toEqual([]);

    await chooseStripVariant(page, "minimal");
    for (const each of [sheet, second]) {
      await expect.poll(async () => (await stripFields(page, each.id)).scale).toBe("NTS");
    }
  });

  test("“With revision table” shows the table on Sheet 1 only", async ({ page }) => {
    await openEditor(page);
    const first = await placeSheet(page);
    const second = await placeSheet(page, { size: "A4", orientation: "portrait" });
    await stripOn(page, second);
    const revisionParts = async (sheet: SheetOnCanvas) =>
      Object.keys(await stripOf(page, sheet.id))
        .filter((part) => part.startsWith("rev:"))
        .sort();

    await chooseStripVariant(page, "minimal-with-revisions");
    // No revisions yet: the headings and one empty row.
    await expect
      .poll(() => revisionParts(first))
      .toEqual([
        "rev:frame",
        "rev:head:date",
        "rev:head:description",
        "rev:head:revision",
        "rev:line:1",
        "rev:rule:date",
        "rev:rule:description",
      ]);
    expect(await revisionParts(second)).toEqual([]);
    expect(await stripTexts(page, first.id)).toMatchObject({
      "rev:head:revision": "REV",
      "rev:head:date": "DATE",
      "rev:head:description": "DESCRIPTION",
    });
    // Both sheets still have the strip itself.
    expect((await stripFields(page, first.id)).sheet).toBe("1 of 2");
    expect((await stripFields(page, second.id)).sheet).toBe("2 of 2");

    // The table stands on the strip's right end, inside the sheet, and is locked like the rest.
    const strip = await stripOf(page, first.id);
    const table = strip["rev:frame"];
    const frame = strip.frame;
    if (!table || !frame) throw new Error("The strip is not complete");
    expect(table.locked).toBe(true);
    expect(table.y + table.height).toBeCloseTo(frame.y, 6);
    expect(table.x + table.width).toBeCloseTo(frame.x + frame.width, 6);
    expect(table.y).toBeGreaterThan(first.y);

    // The table follows Sheet 1: when the second sheet becomes the first, it moves there.
    await openSheetList(page);
    await press(page, sheetRow(page, 2).getByTestId("sheet-up"));
    await expect.poll(() => revisionParts(second)).toHaveLength(7);
    expect(await revisionParts(first)).toEqual([]);

    await chooseStripVariant(page, "minimal");
    await expect.poll(() => revisionParts(second)).toEqual([]);
    expect((await stripFields(page, second.id)).sheet).toBe("1 of 2");
  });

  test("a board follows its project's choice until it makes its own", async ({ page }) => {
    await startAtHome(page);
    // A new project starts with "Minimal".
    await press(page, page.getByTestId("new-project"));
    await expect(page.getByTestId("project-strip-minimal").locator("input")).toBeChecked();
    await page.getByTestId("project-name").fill("Plant");
    await press(page, page.getByTestId("project-strip-none"));
    await press(page, page.getByTestId("project-save"));
    await expect(page.getByTestId("project-dialog")).toHaveCount(0);

    await createBoard(page, "project", "Plant", { title: "Valve pit" });
    const sheet = await placeSheet(page);
    await sheetInView(page, sheet);
    expect(await stripParts(page)).toEqual([]);
    await openSheetList(page);
    await expect(page.getByTestId("strip-variant")).toHaveAttribute("data-variant", "none");
    await expect(page.getByTestId("strip-follows-project")).toBeVisible();

    // The board makes its own choice…
    await press(page, page.getByTestId("strip-minimal"));
    // The device's first strip: the question for the author's name comes with it (TTL-3).
    await expect(authorDialog(page)).toBeVisible();
    await skipAuthorPrompt(page);
    await expect.poll(async () => (await stripFields(page, sheet.id)).project).toBe("Plant");
    await expect(page.getByTestId("strip-follows-project")).toHaveCount(0);
    // …and can go back to its project's (UI-12: "Reset to project default").
    await expect(page.getByTestId("strip-source")).toContainText("project default is None");
    await press(page, page.getByTestId("strip-use-project"));
    await expect.poll(() => stripParts(page)).toEqual([]);
    await expect(page.getByTestId("strip-follows-project")).toBeVisible();
    await expect(page.getByTestId("strip-source")).toHaveText("Project default · None");
    await closeDock(page);

    // The project changes its mind: the board, which follows it, has the strip when opened.
    await leaveBoard(page);
    await rowAction(page, "project", "Plant", "settings");
    await expect(page.getByTestId("project-strip-none").locator("input")).toBeChecked();
    await press(page, page.getByTestId("project-strip-minimal-with-revisions"));
    await press(page, page.getByTestId("project-save"));
    await expect(page.getByTestId("project-dialog")).toHaveCount(0);
    await press(page, treeRow(page, "board", "Valve pit").getByTestId("tree-link"));
    await waitForCanvas(page);
    await expect.poll(async () => (await stripFields(page, sheet.id)).title).toBe("Valve pit");
    await expect
      .poll(async () => Object.keys(await stripOf(page, sheet.id)))
      .toContain("rev:frame");
  });
});
