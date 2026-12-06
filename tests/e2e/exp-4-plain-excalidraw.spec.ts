import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import type { Page } from "@playwright/test";
import { PNG } from "pngjs";
import { APP_URL, BENCH_URL } from "../../playwright.config.ts";
import { backUpEverything, withoutSavePicker } from "./backup.ts";
import {
  andWaitForSave,
  boardPath,
  drawShape,
  dropFiles,
  openEditor,
  pasteImage,
  typeText,
} from "./canvas.ts";
import { expect, test } from "./fixtures.ts";
import { storedRows } from "./home.ts";
import { storedBlobCount } from "./pdfInsert.ts";
import { boardWithSheet, closeRevisionList, issueRevision } from "./revisions.ts";
import { placeSheet, waitForStoredSheets } from "./sheets.ts";
import { answerAuthorPrompt, todayOnStrip, waitForStoredStrips } from "./strip.ts";

declare global {
  interface Window {
    /** Plain Excalidraw on the bench page (bench/main.tsx). */
    __benchApi?: ExcalidrawImperativeAPI;
  }
}

interface Stored {
  readonly id: string;
  readonly type: string;
  readonly isDeleted?: boolean;
  readonly frameId?: string | null;
  readonly name?: string | null;
  readonly text?: string;
  readonly locked?: boolean;
  readonly groupIds?: readonly string[];
  readonly customData?: { readonly triya?: { readonly kind?: string; readonly part?: string } };
}

/** Whether an element is a part of a title strip, by what Triya Board wrote on it. */
const isStripPart = (element: Stored) => element.customData?.triya?.kind === "titleStrip";

test.describe("EXP-4, ANN-3: a board with sheets opens in plain Excalidraw", () => {
  test("its file shows named frames, their title strips as ordinary locked shapes and text, and all the content, with no errors", async ({
    page,
    context,
    egress,
  }) => {
    egress.allowOrigin(BENCH_URL);

    // A board with a drawing on a sheet, and a second, empty sheet.
    await openEditor(page);
    await drawShape(page, "rectangle", { x: 0.5, y: 0.45 }, { x: 0.6, y: 0.55 });
    await typeText(page, "Strainer, DN 80", { x: 0.62, y: 0.5 });
    const first = await placeSheet(page, undefined, { authorPrompt: "leave" });
    await answerAuthorPrompt(page, "S. Patil");
    const second = await placeSheet(page, { size: "A4", orientation: "portrait" });
    const names = ["Sheet 1 — A3 landscape", "Sheet 2 — A4 portrait"];
    await waitForStoredSheets(page, names);
    // Each sheet has its title strip (TTL-1), and that is in storage too.
    const storedStrips = await waitForStoredStrips(page);
    expect(new Set(storedStrips.map((part) => part.sheetId))).toEqual(
      new Set([first.id, second.id]),
    );
    const today = await todayOnStrip(page);

    // The board as it is kept on the device, written out in the plain file format.
    const boardId = boardPath(page).replace("/b/", "");
    const draft = (await storedRows(page, "drafts")).find((row) => row.boardId === boardId);
    const stored = ((draft?.elements ?? []) as Stored[]).filter((element) => !element.isDeleted);
    expect(
      stored.filter((element) => !isStripPart(element)).map((element) => element.type),
    ).toEqual(["rectangle", "text", "frame", "frame"]);
    expect(stored.filter(isStripPart)).toHaveLength(storedStrips.length);
    const file = {
      type: "excalidraw",
      version: 2,
      source: APP_URL,
      elements: draft?.elements,
      appState: {},
      files: {},
    };

    // Plain Excalidraw, with nothing of Triya Board around it.
    const bench = await context.newPage();
    await bench.goto(BENCH_URL);
    await expect(bench.locator("canvas.excalidraw__canvas.interactive")).toBeVisible();
    // Errors are listened for from here on: what opening the file brings up. The bare page says
    // two things of its own while it starts in Chromium, with no file in sight: it has no
    // favicon, and Excalidraw's "unload" listener is not allowed in a headless browser.
    const errors: string[] = [];
    bench.on("pageerror", (error) => errors.push(`page error: ${error.message}`));
    bench.on("console", (message) => {
      if (message.type() === "error") errors.push(`console error: ${message.text()}`);
    });
    await dropFiles(bench, bench.locator(".excalidraw.excalidraw-container"), [
      {
        name: "Board with sheets.excalidraw",
        mimeType: "application/json",
        bytes: Buffer.from(JSON.stringify(file)),
      },
    ]);

    const shown = () =>
      bench.evaluate(() =>
        (window.__benchApi?.getSceneElements() ?? []).map((element) => ({
          id: element.id,
          type: element.type,
          frameId: element.frameId,
          name: "name" in element ? element.name : undefined,
          text: "text" in element ? element.text : undefined,
          locked: element.locked,
          groupIds: element.groupIds,
          customData: element.customData as Stored["customData"],
        })),
      );
    await expect
      .poll(async () => (await shown()).map((element) => element.type))
      .toEqual(stored.map((element) => element.type));
    const elements: Stored[] = await shown();

    // Everything is there, the same elements as on the board.
    expect(elements.map((element) => element.id)).toEqual(stored.map((element) => element.id));
    expect(elements[1]?.text).toBe("Strainer, DN 80");
    // The sheets are ordinary frames with their names, and the drawing is still on the first.
    const frames = elements.filter((element) => element.type === "frame");
    expect(frames.map((frame) => frame.name)).toEqual(names);
    expect(frames.map((frame) => frame.id)).toEqual([first.id, second.id]);
    expect(elements[0]?.frameId).toBe(first.id);
    expect(elements[1]?.frameId).toBe(first.id);
    // What Triya Board knows about them rides along untouched, for the way back.
    expect(frames.map((frame) => frame.customData)).toEqual([
      { triya: { v: 1, kind: "sheet", size: "A3", orientation: "landscape", order: 1 } },
      { triya: { v: 1, kind: "sheet", size: "A4", orientation: "portrait", order: 2 } },
    ]);

    // The title strips are there as what they are made of: rectangles, lines and text, locked,
    // grouped per sheet and on their sheet's frame (TTL-1, ANN-3).
    for (const sheet of [first, second]) {
      const strip = elements.filter(
        (element) => isStripPart(element) && element.frameId === sheet.id,
      );
      expect(strip.length).toBeGreaterThan(10);
      expect(new Set(strip.map((element) => element.type))).toEqual(
        new Set(["rectangle", "line", "text"]),
      );
      expect(strip.every((element) => element.locked === true)).toBe(true);
      expect(new Set(strip.map((element) => element.groupIds?.join()))).toEqual(
        new Set([`${sheet.id}:strip`]),
      );
      // And they say what the board said, as plain text anyone can read there.
      const said = Object.fromEntries(
        strip
          .filter((element) => element.type === "text")
          .map((element) => [element.customData?.triya?.part, element.text]),
      );
      expect(said).toMatchObject({
        "label:title": "TITLE",
        "field:title": "Untitled sketch",
        "field:revision": "–",
        "field:date": today,
        "field:sheet": sheet.id === first.id ? "1 of 2" : "2 of 2",
        "field:author": "S. Patil",
        "field:scale": "NTS",
      });
      // The board is in Unfiled and has no number: those fields are not there.
      expect(Object.keys(said)).not.toContain("field:project");
      expect(Object.keys(said)).not.toContain("field:number");
    }
    // Plain Excalidraw left them as it found them: nothing was repaired or re-measured.
    const plainStrips = elements.filter(isStripPart);
    expect(plainStrips.map((element) => element.text)).toEqual(
      stored.filter(isStripPart).map((element) => element.text),
    );

    // And plain Excalidraw shows the frames' names on its canvas.
    await bench.evaluate(() =>
      window.__benchApi?.scrollToContent(undefined, { fitToViewport: true, animate: false }),
    );
    for (const frame of frames) {
      await expect(bench.locator(`[id$="-frame-name-${frame.id}"]`)).toHaveText(frame.name ?? "");
    }
    expect(errors).toEqual([]);
  });
});

/** The share of the picture's place on the bench page's screen that is dark. */
async function darkShareOfPicture(bench: Page): Promise<number> {
  await bench.evaluate(() => {
    const api = window.__benchApi;
    const picture = api?.getSceneElements().find((element) => element.type === "image");
    if (api && picture) {
      api.scrollToContent(picture, {
        fitToViewport: true,
        viewportZoomFactor: 0.5,
        animate: false,
      });
    }
  });
  // Let the view settle and paint.
  await bench.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
  const box = await bench.evaluate(() => {
    const api = window.__benchApi;
    const picture = api?.getSceneElements().find((element) => element.type === "image");
    if (!api || !picture) return null;
    const state = api.getAppState();
    const zoom = state.zoom.value;
    return {
      x: (picture.x + state.scrollX) * zoom + state.offsetLeft,
      y: (picture.y + state.scrollY) * zoom + state.offsetTop,
      width: picture.width * zoom,
      height: picture.height * zoom,
    };
  });
  const viewport = bench.viewportSize();
  if (!box || !viewport || box.width < 10 || box.height < 10) return 0;
  if (box.x < 0 || box.y < 0 || box.x + box.width > viewport.width) return 0;
  if (box.y + box.height > viewport.height) return 0;
  // Inside the picture's rounded corners.
  const inset = { x: box.width * 0.15, y: box.height * 0.15 };
  const shot = PNG.sync.read(
    await bench.screenshot({
      clip: {
        x: box.x + inset.x,
        y: box.y + inset.y,
        width: box.width - 2 * inset.x,
        height: box.height - 2 * inset.y,
      },
    }),
  );
  let dark = 0;
  for (let index = 0; index < shot.data.length; index += 4) {
    const luminance =
      0.2126 * (shot.data[index] ?? 255) +
      0.7152 * (shot.data[index + 1] ?? 255) +
      0.0722 * (shot.data[index + 2] ?? 255);
    if (luminance < 90) dark += 1;
  }
  return dark / (shot.width * shot.height);
}

test.describe("EXP-4: every file in an export opens in plain Excalidraw", () => {
  test("the draft and the frozen revision load in the bare bench page with their images and no errors", async ({
    page,
    context,
    egress,
  }) => {
    egress.allowOrigin(BENCH_URL);
    await withoutSavePicker(page);

    // A board with a sheet, a picture, and an issued revision, then a change after it.
    await openEditor(page);
    await boardWithSheet(page);
    await closeRevisionList(page);
    const blobs = await storedBlobCount(page);
    await andWaitForSave(page, () => pasteImage(page));
    await expect.poll(() => storedBlobCount(page)).toBe(blobs + 1);
    await issueRevision(page, { description: "For comment" });
    await closeRevisionList(page);
    await andWaitForSave(page, () =>
      drawShape(page, "ellipse", { x: 0.3, y: 0.3 }, { x: 0.36, y: 0.36 }),
    );

    const { entries } = await backUpEverything(page);
    const drawings = [...entries.keys()].filter((path) => path.endsWith(".excalidraw"));
    expect(drawings.map((path) => path.replace(/^.*\//, "")).sort()).toEqual([
      "Rev A Untitled sketch.excalidraw",
      "Untitled sketch.excalidraw",
    ]);

    for (const path of drawings) {
      const file = JSON.parse(new TextDecoder().decode(entries.get(path))) as {
        type: string;
        elements: Stored[];
        files: Record<string, { dataURL: string; mimeType: string }>;
      };
      // Standard and self-contained: the picture travels inside the file.
      expect(file.type).toBe("excalidraw");
      const pictures = file.elements.filter((element) => element.type === "image");
      expect(pictures).toHaveLength(1);
      const fileIds = Object.keys(file.files);
      expect(fileIds).toHaveLength(1);
      expect(file.files[fileIds[0] ?? ""]?.dataURL).toMatch(/^data:image\/png;base64,/);

      const bench = await context.newPage();
      await bench.goto(BENCH_URL);
      await expect(bench.locator("canvas.excalidraw__canvas.interactive")).toBeVisible();
      const errors: string[] = [];
      bench.on("pageerror", (error) => errors.push(`page error: ${error.message}`));
      bench.on("console", (message) => {
        if (message.type() === "error") errors.push(`console error: ${message.text()}`);
      });
      await dropFiles(bench, bench.locator(".excalidraw.excalidraw-container"), [
        {
          name: path.replace(/^.*\//, ""),
          mimeType: "application/json",
          bytes: Buffer.from(entries.get(path) ?? new Uint8Array()),
        },
      ]);
      await expect
        .poll(() =>
          bench.evaluate(() => (window.__benchApi?.getSceneElements() ?? []).map((e) => e.id)),
        )
        .toEqual(
          file.elements.filter((element) => !element.isDeleted).map((element) => element.id),
        );
      // Plain Excalidraw has the picture's data …
      await expect
        .poll(() =>
          bench.evaluate(() => {
            const api = window.__benchApi;
            const files = api?.getFiles() ?? {};
            return (api?.getSceneElements() ?? [])
              .filter((element) => element.type === "image")
              .map((element) => ("fileId" in element ? String(element.fileId) in files : false));
          }),
        )
        .toEqual([true]);
      // … and shows it: the app icon's dark blue fills the picture's place on screen, where a
      // picture it could not show would be a pale placeholder.
      await expect.poll(() => darkShareOfPicture(bench), { timeout: 15_000 }).toBeGreaterThan(0.3);
      // The sheet is a frame there too.
      const frames = await bench.evaluate(
        () =>
          (window.__benchApi?.getSceneElements() ?? []).filter(
            (element) => element.type === "frame",
          ).length,
      );
      expect(frames).toBe(1);
      expect(errors).toEqual([]);
      await bench.close();
    }
  });
});
