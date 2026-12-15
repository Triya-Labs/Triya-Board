import type { Page } from "@playwright/test";
import packageJson from "../../package.json" with { type: "json" };
import { HELP_SECTIONS } from "../../src/core/help.ts";
import { openEditor, openMainMenu } from "./canvas.ts";
import { expect, press, test } from "./fixtures.ts";
import { homeMenuAction, startAtHome } from "./home.ts";
import { minTarget } from "./touchAudit.ts";

/**
 * HELP-1 to HELP-4: Triya Board's own help page, opened in a new tab from the help button, the
 * canvas menu, Home and About; Excalidraw's own help kept as "Keyboard shortcuts" only; the page
 * itself, its pictures, its theme and its working offline. The egress guard covers the new tab.
 */

const helpButton = (page: Page) => page.getByTestId("help-button");
const helpMenu = (page: Page) => page.getByTestId("help-menu");

/** Runs `open` and returns the tab it opens. */
async function opensTab(page: Page, open: () => Promise<void>): Promise<Page> {
  const [tab] = await Promise.all([page.context().waitForEvent("page"), open()]);
  await tab.waitForLoadState();
  return tab;
}

/** Loads every picture on the help page, lazy ones included, and returns those that failed. */
async function brokenPictures(help: Page): Promise<string[]> {
  return help.evaluate(async () => {
    const pictures = [...document.querySelectorAll("img")];
    const broken: string[] = [];
    for (const img of pictures) {
      img.loading = "eager";
      try {
        await img.decode();
      } catch {
        broken.push(img.getAttribute("src") ?? "?");
      }
      if (img.naturalWidth === 0) broken.push(img.getAttribute("src") ?? "?");
    }
    return broken;
  });
}

/** Resolves once the service worker has installed (everything precached) and is active. */
async function waitForServiceWorker(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready;
    if (registration.active?.state !== "activated") {
      await new Promise<void>((resolve) => {
        const worker = registration.active;
        worker?.addEventListener("statechange", () => {
          if (worker.state === "activated") resolve();
        });
      });
    }
  });
}

test.describe("HELP-2: the help button in the editor", () => {
  test("replaces Excalidraw's ? button, at touch size, and offers help, shortcuts and About", async ({
    page,
  }) => {
    await openEditor(page);
    await expect(helpButton(page)).toBeVisible();
    await expect(helpButton(page)).toHaveAccessibleName("Help");
    // Excalidraw's own "?" in the same corner is hidden: one help button, Triya Board's.
    await expect(page.locator(".excalidraw .help-icon")).toBeHidden();
    const box = await helpButton(page).boundingBox();
    const size = await minTarget(page);
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(size);
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(size);

    await press(page, helpButton(page));
    await expect(helpMenu(page)).toBeVisible();
    await expect(helpButton(page)).toHaveAttribute("aria-expanded", "true");
    const ids = await helpMenu(page)
      .locator('[data-testid^="menu-"]')
      .evaluateAll((items) => items.map((item) => item.getAttribute("data-testid")));
    const withoutFeedback = ["menu-help", "menu-shortcuts", "menu-about"];
    const withFeedback = ["menu-help", "menu-shortcuts", "menu-feedback", "menu-about"];
    expect([withoutFeedback, withFeedback]).toContainEqual(ids);
    await expect(helpMenu(page).getByTestId("menu-help")).toHaveText(/Triya Board help/);
    await expect(helpMenu(page).getByTestId("menu-shortcuts")).toHaveText(/Keyboard shortcuts/);

    await page.keyboard.press("Escape");
    await expect(helpMenu(page)).toHaveCount(0);
    await expect(helpButton(page)).toBeFocused();
  });

  test("'Triya Board help' opens the help page in a new tab, the editor staying as it was", async ({
    page,
  }) => {
    await openEditor(page);
    const editorUrl = page.url();
    await press(page, helpButton(page));
    const help = await opensTab(page, () => press(page, helpMenu(page).getByTestId("menu-help")));

    expect(new URL(help.url()).pathname).toBe("/help/");
    await expect(help).toHaveTitle("Triya Board help");
    await expect(help.getByRole("heading", { level: 1 })).toHaveText("Triya Board help");
    expect(page.url()).toBe(editorUrl);
    await help.close();
  });

  test("'Keyboard shortcuts' and the ? key open Excalidraw's own help, for reference", async ({
    page,
  }) => {
    await openEditor(page);
    const excalidrawHelp = page.locator(".HelpDialog");

    await press(page, helpButton(page));
    await press(page, helpMenu(page).getByTestId("menu-shortcuts"));
    await expect(excalidrawHelp).toBeVisible();
    await expect(page.locator(".Modal :focus")).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(excalidrawHelp).toHaveCount(0);

    // The key Excalidraw has always used still works.
    await page.keyboard.press("?");
    await expect(excalidrawHelp).toBeVisible();
  });

  test("the canvas menu's Help group is the same as the help button's menu", async ({ page }) => {
    await openEditor(page);
    await openMainMenu(page);
    const menu = page.getByTestId("dropdown-menu").first();
    await expect(menu.getByTestId("menu-help")).toHaveText(/Triya Board help/);
    const help = await opensTab(page, () => press(page, menu.getByTestId("menu-help")));
    expect(new URL(help.url()).pathname).toBe("/help/");
    await help.close();
  });
});

test.describe("HELP-2: help from Home and About", () => {
  test("Home's menu and the About panel open the help page", async ({ page }) => {
    await startAtHome(page);
    const fromHome = await opensTab(page, () => homeMenuAction(page, "help"));
    expect(new URL(fromHome.url()).pathname).toBe("/help/");
    await fromHome.close();

    await homeMenuAction(page, "about");
    const about = page.getByTestId("about-dialog");
    await expect(about).toBeVisible();
    const link = about.getByTestId("about-help");
    await expect(link).toHaveAttribute("href", "/help/");
    await expect(link).toHaveAttribute("target", "_blank");
    const fromAbout = await opensTab(page, () => press(page, link));
    expect(new URL(fromAbout.url()).pathname).toBe("/help/");
    await fromAbout.close();
  });
});

test.describe("HELP-1, HELP-4: the help page", () => {
  test("has every section, its contents, and every picture loads", async ({ page }) => {
    await page.goto("/help/");
    await expect(page).toHaveTitle("Triya Board help");
    const sections = await page
      .locator("main section[id]")
      .evaluateAll((all) => all.map((section) => section.id));
    expect(sections).toEqual([...HELP_SECTIONS]);
    await expect(page.getByTestId("help-contents").locator("a")).toHaveCount(HELP_SECTIONS.length);
    expect(await brokenPictures(page)).toEqual([]);

    // A section by its address, as the app links to one.
    await page.goto("/help/#revisions");
    await expect(page.locator("#revisions h2")).toBeInViewport();

    // Back to the app.
    await expect(page.getByTestId("help-open-app")).toHaveAttribute("href", "/");
    // Excalidraw's documentation is offered for reference, as a link the user follows.
    const docs = page.getByTestId("help-excalidraw-docs");
    await expect(docs).toHaveAttribute("href", "https://docs.excalidraw.com");
    await expect(docs).toHaveAttribute("target", "_blank");
  });

  test("reports bugs to the address the app was built with, or says it has none (HELP-3)", async ({
    page,
  }) => {
    await page.goto("/help/#report-bugs");
    const address = process.env.VITE_FEEDBACK_EMAIL?.trim();
    if (address) {
      const link = page.getByTestId("help-report-bugs");
      await expect(link).toHaveText("Report bugs by email");
      const href = (await link.getAttribute("href")) ?? "";
      expect(href.startsWith(`mailto:${address}?subject=`)).toBe(true);
      expect(decodeURIComponent(href.split("subject=")[1] ?? "")).toBe(
        `Triya Board bug report (version ${packageJson.version})`,
      );
    } else {
      await expect(page.getByTestId("help-report-bugs-none")).toBeVisible();
    }
  });

  test("follows the app's theme", async ({ page }) => {
    await page.goto("/help/");
    await page.evaluate(() => localStorage.setItem("triya:theme", "dark"));
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    const colours = await page.evaluate(() => {
      const style = getComputedStyle(document.body);
      return { text: style.color, background: style.backgroundColor };
    });
    expect(colours.text).not.toBe(colours.background);

    await page.evaluate(() => localStorage.setItem("triya:theme", "light"));
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  });

  test("works offline after one visit to the app, pictures included (PRV-2)", async ({
    page,
    context,
  }) => {
    await openEditor(page);
    await waitForServiceWorker(page);

    await context.setOffline(true);
    await page.goto("/help/#backup");
    await expect(page).toHaveTitle("Triya Board help");
    await expect(page.locator("#backup h2")).toBeVisible();
    expect(await brokenPictures(page)).toEqual([]);
  });
});
