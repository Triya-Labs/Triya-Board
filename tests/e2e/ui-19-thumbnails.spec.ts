import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { BENCH_URL } from "../../playwright.config.ts";
import {
  andWaitForSave,
  boardPath,
  drawShape,
  dropFiles,
  interactiveCanvas,
  openEditor,
  selectTool,
  waitForCanvas,
} from "./canvas.ts";
import { expect, press, test } from "./fixtures.ts";
import { deleteRow, gotoHome, leaveBoard, openTrash, startAtHome, storedRows } from "./home.ts";

/**
 * UI-19, Phase 18: board thumbnails. A picture of each board, made on this device after saves and
 * by Home for boards that have none, kept as a cache (D-075). Where Home shows them is Phase 19.
 */

interface Job {
  readonly boardId: string;
  readonly by: "editor" | "home";
  readonly outcome: string;
  readonly pointerDownAtStart: boolean;
  readonly pressedDuring: boolean;
  readonly startedAt: number;
  readonly endedAt: number;
}

declare global {
  interface Window {
    /** Thumbnail work, recorded by the app for tests (src/features/thumbnails/trace.ts). */
    __triyaThumbnails?: { readonly jobs: Job[] };
  }
}

/** Thumbnail work the page has done, as the app records it for tests. */
function jobs(page: Page): Promise<Job[]> {
  return page.evaluate(() => [...(window.__triyaThumbnails?.jobs ?? [])]);
}

async function thumbnails(page: Page) {
  return storedRows(page, "thumbnails");
}

async function boardRow(page: Page, id: string) {
  return (await storedRows(page, "boards")).find((row) => row.id === id);
}

const idOf = (page: Page) => boardPath(page).replace("/b/", "");

/** The stored picture of a board, decoded in the page: its size and how much of it is drawn. */
function decodedPicture(page: Page, boardId: string) {
  return page.evaluate(async (id) => {
    const open = indexedDB.open("triya-g1");
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    try {
      const request = db.transaction("thumbnails").objectStore("thumbnails").get(id);
      const row = await new Promise<{ bytes: ArrayBuffer; mimeType: string } | undefined>(
        (resolve, reject) => {
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        },
      );
      if (!row) return undefined;
      const bitmap = await createImageBitmap(new Blob([row.bytes], { type: row.mimeType }));
      const canvas = document.createElement("canvas");
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("No 2D context");
      context.drawImage(bitmap, 0, 0);
      const { data } = context.getImageData(0, 0, bitmap.width, bitmap.height);
      let inked = 0;
      for (let at = 0; at < data.length; at += 4) {
        if ((data[at] ?? 255) < 200 || (data[at + 1] ?? 255) < 200 || (data[at + 2] ?? 255) < 200)
          inked += 1;
      }
      return { width: bitmap.width, height: bitmap.height, inked, mimeType: row.mimeType };
    } finally {
      db.close();
    }
  }, boardId);
}

/**
 * Scrolls the board with a wheel turn sent to the canvas (the iPad's WebKit has no mouse wheel in
 * Playwright) and waits until the new view is saved.
 */
async function scrollAndWaitForSave(page: Page, id: string, deltaY: number): Promise<void> {
  const scrollY = async () =>
    (
      (await storedRows(page, "drafts")).find((row) => row.boardId === id)?.appState as
        | { scrollY?: number }
        | undefined
    )?.scrollY;
  const before = await scrollY();
  await page.evaluate((deltaY) => {
    const canvas = document.querySelector("canvas.excalidraw__canvas.interactive");
    if (!canvas) throw new Error("No canvas");
    const box = canvas.getBoundingClientRect();
    canvas.dispatchEvent(
      new WheelEvent("wheel", {
        deltaY,
        clientX: box.left + box.width * 0.3,
        clientY: box.top + box.height * 0.3,
        bubbles: true,
        cancelable: true,
      }),
    );
  }, deltaY);
  await expect.poll(scrollY, { message: "the scroll is saved" }).not.toBe(before);
}

/** Draws a rectangle and waits until the board's picture is stored for what was drawn. */
async function drawAndWaitForPicture(page: Page): Promise<string> {
  await andWaitForSave(page, () => drawShape(page, "rectangle"));
  const id = idOf(page);
  await expect
    .poll(async () => (await thumbnails(page)).find((row) => row.boardId === id)?.draftHash, {
      message: "the board's picture is made after the save",
      timeout: 20_000,
    })
    .toBe((await boardRow(page, id))?.draftHash);
  return id;
}

test.describe("UI-19: board thumbnails", () => {
  test("after a save the board's picture is stored for its draft hash, and not made again when nothing changed", async ({
    page,
  }) => {
    await openEditor(page);
    const id = await drawAndWaitForPicture(page);

    const [row] = await thumbnails(page);
    expect(row).toMatchObject({ boardId: id, width: 480, height: 270 });
    expect(row?.mimeType).toMatch(/^image\/(webp|png)$/);
    const picture = await decodedPicture(page, id);
    expect(picture).toMatchObject({ width: 480, height: 270 });
    // The rectangle is in it: the picture is not blank paper.
    expect(picture?.inked).toBeGreaterThan(100);
    const madeAt = row?.madeAt;

    // A save that changes only the view (the board scrolled) needs no new picture.
    await scrollAndWaitForSave(page, id, 120);
    await page.waitForTimeout(4_000);
    expect((await thumbnails(page))[0]?.madeAt).toBe(madeAt);
    expect((await jobs(page)).filter((job) => job.outcome === "made")).toHaveLength(1);

    // Nor does opening the board again and saving the same drawing.
    await page.reload();
    // The board must be open and saving before the scroll: since Phase 14 the save status is on
    // the first frame, before the canvas, so it no longer says that.
    await waitForCanvas(page);
    await scrollAndWaitForSave(page, id, -120);
    await expect
      .poll(async () => (await jobs(page)).map((job) => job.outcome), { timeout: 15_000 })
      .toEqual(["unchanged"]);
    expect((await thumbnails(page))[0]?.madeAt).toBe(madeAt);
  });

  test("no thumbnail work runs while a pointer is down (PERF-1)", async ({ page }) => {
    await openEditor(page);
    await drawShape(page, "rectangle");
    // The save follows in half a second; the pointer goes down again before a picture is due,
    // on empty canvas, as for a selection box.
    await selectTool(page, "selection");
    const box = await interactiveCanvas(page).boundingBox();
    if (!box) throw new Error("No canvas");
    await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.3);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.22, box.y + box.height * 0.32, { steps: 4 });
    await expect(page.getByTestId("save-status")).toHaveAttribute("data-state", "saved");
    // Held well past the save, the quiet time and the idle wait: nothing may start.
    await page.waitForTimeout(5_000);
    expect(await jobs(page)).toEqual([]);
    const liftedAt = await page.evaluate(() => performance.now());
    await page.mouse.up();

    await expect
      .poll(async () => (await jobs(page)).filter((job) => job.outcome === "made").length, {
        timeout: 20_000,
      })
      .toBeGreaterThan(0);
    const all = await jobs(page);
    for (const job of all) {
      expect(job.pointerDownAtStart).toBe(false);
      expect(job.pressedDuring).toBe(false);
    }
    // The first one waited for the pointer to be lifted, and a quiet moment after it.
    expect(all[0]?.startedAt).toBeGreaterThan(liftedAt + 1_500);
  });

  test("emptying the Trash removes the trashed board's picture; until then a restore would keep it", async ({
    page,
  }) => {
    await openEditor(page);
    const id = await drawAndWaitForPicture(page);
    await leaveBoard(page);

    await deleteRow(page, "board", "Untitled sketch");
    expect((await thumbnails(page)).map((row) => row.boardId)).toEqual([id]);

    await openTrash(page);
    await press(page, page.getByTestId("empty-trash"));
    await press(page, page.getByTestId("empty-trash-dialog").getByTestId("confirm-ok"));
    await expect(page.getByTestId("trash-empty")).toBeVisible();
    await expect.poll(() => thumbnails(page)).toEqual([]);
  });

  test("Home makes missing pictures, at most ten a visit; a start that goes straight to a board makes none", async ({
    page,
  }) => {
    await openEditor(page);
    const first = await drawAndWaitForPicture(page);
    // Twelve boards drawn on another device, say, and brought here: none has a picture.
    const ids = await page.evaluate(async (source) => {
      const open = indexedDB.open("triya-g1");
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        open.onsuccess = () => resolve(open.result);
        open.onerror = () => reject(open.error);
      });
      const done = (request: IDBRequest) =>
        new Promise<unknown>((resolve, reject) => {
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
      try {
        const read = db.transaction(["boards", "drafts"]);
        const board = (await done(read.objectStore("boards").get(source))) as Record<
          string,
          unknown
        >;
        const draft = (await done(read.objectStore("drafts").get(source))) as Record<
          string,
          unknown
        >;
        const write = db.transaction(["boards", "drafts", "thumbnails"], "readwrite");
        const made: string[] = [];
        for (let index = 0; index < 11; index += 1) {
          const id = `copy-${index}`;
          made.push(id);
          write.objectStore("boards").put({ ...board, id, title: `Copy ${index}` });
          write.objectStore("drafts").put({ ...draft, boardId: id });
        }
        write.objectStore("thumbnails").clear();
        await new Promise<void>((resolve, reject) => {
          write.oncomplete = () => resolve();
          write.onerror = () => reject(write.error);
        });
        return made;
      } finally {
        db.close();
      }
    }, first);
    expect(await thumbnails(page)).toEqual([]);

    // Straight to a board, as a link or a reload does: no pictures for the others.
    await page.goto(`/b/${first}`);
    await expect(page.getByTestId("save-status")).toBeVisible();
    await page.waitForTimeout(5_000);
    expect(await thumbnails(page)).toEqual([]);
    expect((await jobs(page)).filter((job) => job.by === "home")).toEqual([]);

    // Home: ten pictures, then no more on this visit.
    await gotoHome(page);
    await expect.poll(async () => (await thumbnails(page)).length, { timeout: 30_000 }).toBe(10);
    await page.waitForTimeout(3_000);
    expect(await thumbnails(page)).toHaveLength(10);
    const homeJobs = (await jobs(page)).filter((job) => job.by === "home");
    expect(homeJobs).toHaveLength(10);
    expect(homeJobs.every((job) => !job.pointerDownAtStart)).toBe(true);

    // The next visit makes the other two.
    await page.reload();
    await expect(page.getByTestId("home")).toBeVisible();
    await expect.poll(async () => (await thumbnails(page)).length, { timeout: 30_000 }).toBe(12);
    const rows = await thumbnails(page);
    expect(rows.map((row) => row.boardId).sort()).toEqual([first, ...ids].sort());
    const boards = await storedRows(page, "boards");
    for (const row of rows) {
      expect(row.draftHash).toBe(boards.find((board) => board.id === row.boardId)?.draftHash);
    }
  });

  test("a board opened from a file gets its picture from Home, pictures in the drawing included", async ({
    page,
  }) => {
    await startAtHome(page);
    await dropFiles(page, page.getByTestId("home"), [
      {
        name: "Pump room.excalidraw",
        mimeType: "application/json",
        bytes: readFileSync(new URL("../fixtures/pump-room.excalidraw", import.meta.url)),
      },
    ]);
    await page.waitForURL(/\/b\//);
    const id = idOf(page);
    // Opening a file is no save in the editor: Home makes its picture.
    await leaveBoard(page);
    await expect
      .poll(async () => (await thumbnails(page)).find((row) => row.boardId === id)?.draftHash, {
        timeout: 20_000,
      })
      .toBe((await boardRow(page, id))?.draftHash);
    const picture = await decodedPicture(page, id);
    expect(picture).toMatchObject({ width: 480, height: 270 });
    // The embedded picture is a dark square: much more ink than a few outlines.
    expect(picture?.inked).toBeGreaterThan(5_000);
    expect((await jobs(page)).filter((job) => job.by === "home")).toHaveLength(1);
  });
});

test.describe("UI-19: how a board's picture is shown", () => {
  const GALLERY = `${BENCH_URL}/dev/gallery/`;
  test.beforeEach(({ egress }) => egress.allowOrigin(BENCH_URL));

  test("a picture from a blob: address, through Excalidraw's dark filter in dark mode; an icon when there is none; a paper outline when nothing is drawn", async ({
    page,
  }) => {
    await page.goto(GALLERY);
    const picture = page.getByTestId("gallery-picture-sheets").locator("img");
    await expect(picture).toBeVisible();
    expect(await picture.getAttribute("src")).toMatch(/^blob:/);
    expect(await picture.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(480);
    expect(await picture.evaluate((img) => getComputedStyle(img).filter)).toBe("none");
    // No markup of the picture is in the page.
    await expect(
      page.getByTestId("gallery-pictures").locator("svg image, foreignObject"),
    ).toHaveCount(0);

    const missing = page.getByTestId("gallery-picture-missing");
    await expect(missing).toHaveAttribute("data-state", "missing");
    await expect(missing.locator("img")).toHaveCount(0);
    await expect(missing.locator("svg")).toBeVisible();
    const blank = page.getByTestId("gallery-picture-blank");
    await expect(blank).toHaveAttribute("data-state", "blank");
    await expect(blank).toContainText("No drawing yet");

    await press(page, page.getByRole("radio", { name: "Dark" }));
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    expect(await picture.evaluate((img) => getComputedStyle(img).filter)).toBe(
      "invert(0.93) hue-rotate(180deg)",
    );
  });
});
