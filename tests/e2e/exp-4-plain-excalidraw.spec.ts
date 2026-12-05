import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { APP_URL, BENCH_URL } from "../../playwright.config.ts";
import { boardPath, drawShape, dropFiles, openEditor, typeText } from "./canvas.ts";
import { expect, test } from "./fixtures.ts";
import { storedRows } from "./home.ts";
import { placeSheet, waitForStoredSheets } from "./sheets.ts";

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
  readonly customData?: unknown;
}

test.describe("EXP-4, ANN-3: a board with sheets opens in plain Excalidraw", () => {
  test("its file shows named frames and all the content there, with no errors", async ({
    page,
    context,
    egress,
  }) => {
    egress.allowOrigin(BENCH_URL);

    // A board with a drawing on a sheet, and a second, empty sheet.
    await openEditor(page);
    await drawShape(page, "rectangle", { x: 0.5, y: 0.45 }, { x: 0.6, y: 0.55 });
    await typeText(page, "Strainer, DN 80", { x: 0.62, y: 0.5 });
    const first = await placeSheet(page);
    const second = await placeSheet(page, { size: "A4", orientation: "portrait" });
    const names = ["Sheet 1 — A3 landscape", "Sheet 2 — A4 portrait"];
    await waitForStoredSheets(page, names);

    // The board as it is kept on the device, written out in the plain file format.
    const boardId = boardPath(page).replace("/b/", "");
    const draft = (await storedRows(page, "drafts")).find((row) => row.boardId === boardId);
    const stored = ((draft?.elements ?? []) as Stored[]).filter((element) => !element.isDeleted);
    expect(stored.map((element) => element.type)).toEqual(["rectangle", "text", "frame", "frame"]);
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
          customData: element.customData,
        })),
      );
    await expect
      .poll(async () => (await shown()).map((element) => element.type))
      .toEqual(["rectangle", "text", "frame", "frame"]);
    const elements = await shown();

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
