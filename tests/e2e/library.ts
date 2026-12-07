import { readFileSync } from "node:fs";
import type { Browser, Locator, Page } from "@playwright/test";
import type { EgressGuard } from "./fixtures.ts";
import { EGRESS_MESSAGE, expect, press, test, watchEgress } from "./fixtures.ts";
import { downloadFrom } from "./revisions.ts";

/**
 * Helpers for the library (LIB-1, LIB-2): the panel in the canvas's sidebar, its two sections,
 * and the actions of an item.
 */

export type LibrarySection = "mine" | "starter";

export const libraryPanel = (page: Page): Locator => page.getByTestId("library-panel");

/** Opens the library in the canvas's sidebar and waits until it has read the library. */
export async function openLibrary(page: Page): Promise<Locator> {
  const panel = libraryPanel(page);
  if (!(await panel.isVisible())) {
    await press(page, page.locator(".default-sidebar-trigger"));
  }
  await expect(panel).toBeVisible();
  await expect(panel).not.toHaveAttribute("aria-busy", "true");
  return panel;
}

/** Closes the sidebar the library is in, with its close button. */
export async function closeLibrary(page: Page): Promise<void> {
  await press(page, page.getByTestId("sidebar-close"));
  await expect(libraryPanel(page)).toHaveCount(0);
}

/** The names of a section's items, in the order shown. */
export async function itemNames(page: Page, section: LibrarySection): Promise<string[]> {
  return page
    .getByTestId(`library-${section}`)
    .getByTestId("library-item")
    .evaluateAll((items) => items.map((item) => item.getAttribute("data-name") ?? ""));
}

export function libraryItem(page: Page, section: LibrarySection, name: string): Locator {
  return page
    .getByTestId(`library-${section}`)
    .locator(`[data-testid="library-item"][data-name="${name}"]`);
}

/** Places an item in the middle of the view, by a tap on its tile. */
export async function placeItem(page: Page, section: LibrarySection, name: string): Promise<void> {
  await press(page, libraryItem(page, section, name).getByTestId("library-place"));
}

/** Runs one of an item's actions: "copy", "rename" or "delete". */
export async function itemAction(
  page: Page,
  section: LibrarySection,
  name: string,
  action: "copy" | "rename" | "delete",
): Promise<void> {
  await press(page, libraryItem(page, section, name).getByTestId("library-more"));
  await press(page, page.getByTestId(`action-library-${action}`));
}

export async function renameItem(page: Page, name: string, to: string): Promise<void> {
  await itemAction(page, "mine", name, "rename");
  const dialog = page.getByTestId("library-rename-dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByTestId("library-rename-input").fill(to);
  await press(page, dialog.getByTestId("library-rename-save"));
  await expect(dialog).toHaveCount(0);
  await expect(libraryItem(page, "mine", to)).toBeVisible();
}

/** Selects everything on the canvas, with the select-all shortcut. */
export async function selectAll(page: Page): Promise<void> {
  await page.evaluate(() => {
    const canvas = window.__triyaCanvas;
    if (!canvas) throw new Error("The canvas test hook is missing");
    canvas.selectElements(canvas.getElements().map((element) => element.id));
  });
}

/** Adds what is selected on the board to My library, and waits until it is shown. */
export async function addSelection(page: Page, expectedName: string): Promise<void> {
  await press(page, page.getByTestId("library-add-selection"));
  await expect(libraryItem(page, "mine", expectedName)).toBeVisible();
}

/** Chooses a library file to import, as the file picker would hand it over. */
export async function importLibraryFile(
  page: Page,
  file: { name: string; buffer: Buffer },
): Promise<void> {
  await page.getByTestId("library-file-input").setInputFiles({
    name: file.name,
    mimeType: "application/json",
    buffer: file.buffer,
  });
}

/** Exports My library and returns the downloaded file, under the name the app gave it. */
export async function exportLibrary(page: Page): Promise<{ name: string; text: string }> {
  const { fileName, bytes } = await downloadFrom(page, () =>
    press(page, page.getByTestId("library-export")),
  );
  return { name: fileName, text: bytes.toString("utf8") };
}

/** A library file made in Excalidraw itself (tests/fixtures/README.md). */
export const EXCALIDRAW_MADE_LIBRARY = {
  name: "excalidraw-made.excalidrawlib",
  buffer: readFileSync(new URL("../fixtures/excalidraw-made.excalidrawlib", import.meta.url)),
};

/** The library rows in browser storage, live and in the Trash. */
export async function storedLibrary(
  page: Page,
): Promise<{ id: string; name: string; trashedAt: number | null }[]> {
  return page.evaluate(async () => {
    const open = indexedDB.open("triya-g1");
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    try {
      const request = db.transaction("library").objectStore("library").getAll();
      return await new Promise<{ id: string; name: string; trashedAt: number | null }[]>(
        (resolve, reject) => {
          request.onsuccess = () =>
            resolve(
              (request.result as { id: string; name: string; trashedAt: number | null }[]).map(
                ({ id, name, trashedAt }) => ({ id, name, trashedAt }),
              ),
            );
          request.onerror = () => reject(request.error);
        },
      );
    } finally {
      db.close();
    }
  });
}

/**
 * Runs `use` with a page in a fresh profile, as on another device: same project settings, the
 * same egress guard as every test's own page.
 */
export async function inFreshProfile(
  browser: Browser,
  use: (page: Page, guard: EgressGuard) => Promise<void>,
): Promise<void> {
  const { baseURL, viewport, hasTouch, isMobile, userAgent, deviceScaleFactor } =
    test.info().project.use;
  const context = await browser.newContext({
    baseURL,
    viewport,
    hasTouch,
    isMobile,
    userAgent,
    deviceScaleFactor,
  });
  try {
    const guard = await watchEgress(context, new URL(baseURL ?? "").origin);
    await use(await context.newPage(), guard);
    expect(guard.violations, EGRESS_MESSAGE).toEqual([]);
  } finally {
    await context.close();
  }
}
