import type { Page } from "@playwright/test";
import { openEditor, waitForCanvas } from "./canvas.ts";
import { expect, test } from "./fixtures.ts";
import { switchTheme } from "./ui.ts";

/*
 * UI-20: no blank screen and no theme flash at start-up. The first frame the browser draws
 * already has the remembered theme and the skeleton (or the canvas) on it.
 */

interface FirstFrame {
  readonly theme: string | null;
  readonly background: string;
  readonly shown: boolean;
}

declare global {
  interface Window {
    __firstFrame?: Promise<FirstFrame>;
    __themesSeen?: (string | null)[];
  }
}

/** Records what the first frame shows, and every theme the page goes through. */
async function watchStartUp(page: Page): Promise<void> {
  await page.addInitScript(() => {
    window.__themesSeen = [];
    window.__firstFrame = new Promise((resolve) => {
      // A frame that comes while the parser is still in the head (WebKit can run one while
      // `theme.js` loads) has no page to paint yet: the first frame with a body is the first
      // one the person can see.
      const look = () => {
        if (!document.body) {
          requestAnimationFrame(look);
          return;
        }
        resolve({
          theme: document.documentElement.dataset.theme ?? null,
          background: getComputedStyle(document.body).backgroundColor,
          shown: document.querySelector(".tb-skeleton i, .excalidraw canvas") !== null,
        });
      };
      requestAnimationFrame(look);
    });
    // The root element may not exist yet: watch the whole document for it.
    new MutationObserver(() => {
      window.__themesSeen?.push(document.documentElement?.dataset.theme ?? null);
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ["data-theme"] });
  });
}

const firstFrame = (page: Page) => page.evaluate(() => window.__firstFrame);

test.describe("UI-20: start-up", () => {
  test("a remembered dark theme is on the first painted frame, and stays", async ({ page }) => {
    await openEditor(page);
    await switchTheme(page, "dark");
    await page.waitForTimeout(300);

    await watchStartUp(page);
    await page.reload();
    await waitForCanvas(page);
    const frame = await firstFrame(page);
    expect(frame?.theme).toBe("dark");
    // Excalidraw's dark background, not white.
    expect(frame?.background).toBe("rgb(18, 18, 18)");
    expect(frame?.shown).toBe(true);
    // Never light on the way, not even for the moment before storage has answered.
    expect(await page.evaluate(() => window.__themesSeen)).not.toContain("light");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  });

  test("a light choice is kept on a system that prefers dark", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await openEditor(page);
    await switchTheme(page, "light");
    await page.waitForTimeout(300);

    await watchStartUp(page);
    await page.reload();
    await waitForCanvas(page);
    expect((await firstFrame(page))?.theme).toBe("light");
    expect(await page.evaluate(() => window.__themesSeen)).not.toContain("dark");
  });

  test("a cold first start never shows a blank page: the skeleton, then the canvas", async ({
    page,
  }) => {
    await watchStartUp(page);
    await page.goto("/");
    const frame = await firstFrame(page);
    expect(frame?.shown).toBe(true);
    // No remembered theme yet: the system's (light here), with no attribute needed.
    expect(frame?.background).toBe("rgb(255, 255, 255)");
    await waitForCanvas(page);
    await expect(page.locator(".tb-skeleton")).toHaveCount(0);
  });
});
