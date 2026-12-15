import type { Page } from "@playwright/test";
import packageJson from "../../package.json" with { type: "json" };
import { openEditor, openMainMenu } from "./canvas.ts";
import { expect, press, test } from "./fixtures.ts";
import { homeMenuAction, startAtHome } from "./home.ts";
import { minTarget } from "./touchAudit.ts";

/**
 * PRV-3 (feedback through the user's own email), the About panel, and the browser's offer to
 * install the app.
 *
 * The feedback address is a build-time constant, VITE_FEEDBACK_EMAIL. One build serves every
 * test, so the tests stand in for it with `window.__triyaFeedbackEmail`, which the app reads only
 * under the tests (src/ui/feedback.ts). Which address a real build has is up to its build.
 */

const ADDRESS = "feedback@example.com";

/** Makes the app see a feedback address, and records links handed to the email program. */
async function withFeedbackAddress(page: Page, address: string | null): Promise<void> {
  await page.addInitScript((value) => {
    // An empty string is no address at all: it stands in for a build without one.
    (window as unknown as { __triyaFeedbackEmail: string }).__triyaFeedbackEmail = value ?? "";
    const opened: string[] = [];
    (window as unknown as { __openedLinks: string[] }).__openedLinks = opened;
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
      // The email program is outside the browser; the test only notes what it was handed.
      if (this.protocol === "mailto:") opened.push(this.href);
      else click.call(this);
    };
  }, address);
}

const openedLinks = (page: Page) =>
  page.evaluate(() => (window as unknown as { __openedLinks: string[] }).__openedLinks);

/** Watches every request the page makes from now on. */
function requestsFrom(page: Page): string[] {
  const seen: string[] = [];
  page.on("request", (request) => seen.push(request.url()));
  return seen;
}

const aboutDialog = (page: Page) => page.getByTestId("about-dialog");

async function openAboutFromMenu(page: Page): Promise<void> {
  await openMainMenu(page);
  await press(page, page.getByTestId("menu-about"));
  await expect(aboutDialog(page)).toBeVisible();
}

test.describe("PRV-3: feedback opens the user's own email program", () => {
  test("'Report bugs' in the canvas menu hands a mailto: link to the email program and makes no request", async ({
    page,
  }) => {
    await withFeedbackAddress(page, ADDRESS);
    await openEditor(page);
    // The app's own start-up fetches (the service worker, registered a second after the first
    // screen) are over before anything is counted.
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await openMainMenu(page);
    const item = page.getByTestId("menu-feedback");
    await expect(item).toHaveText("Report bugs");

    const requests = requestsFrom(page);
    await press(page, item);

    await expect.poll(() => openedLinks(page)).toHaveLength(1);
    const [link] = await openedLinks(page);
    const url = new URL(link ?? "");
    expect(url.protocol).toBe("mailto:");
    expect(url.pathname).toBe(ADDRESS);
    expect(url.searchParams.get("subject")).toBe(
      `Triya Board bug report (version ${packageJson.version})`,
    );
    // No form and no request: the app hands over a link and that is all.
    expect(requests).toEqual([]);
    await expect(page.locator("form").filter({ hasText: /feedback/i })).toHaveCount(0);
  });

  test("the home screen and the About panel offer it too", async ({ page }) => {
    await withFeedbackAddress(page, ADDRESS);
    await startAtHome(page);
    // Home keeps them in its header's "…" menu (UI-18).
    await homeMenuAction(page, "feedback");
    await expect.poll(() => openedLinks(page)).toHaveLength(1);

    await homeMenuAction(page, "about");
    await expect(aboutDialog(page)).toBeVisible();
    await expect(aboutDialog(page).getByTestId("about-feedback")).toHaveText("Report bugs");
    await press(page, aboutDialog(page).getByTestId("about-feedback"));
    await expect.poll(() => openedLinks(page)).toHaveLength(2);
    expect(new Set(await openedLinks(page)).size).toBe(1);
  });

  test("a build without a feedback address offers no feedback anywhere", async ({ page }) => {
    await withFeedbackAddress(page, null);
    await openEditor(page);
    await openMainMenu(page);
    await expect(page.getByTestId("menu-about")).toBeVisible();
    await expect(page.getByTestId("menu-feedback")).toHaveCount(0);
    await press(page, page.getByTestId("menu-about"));
    await expect(aboutDialog(page)).toBeVisible();
    await expect(aboutDialog(page).getByTestId("about-feedback")).toHaveCount(0);
    await press(page, aboutDialog(page).getByTestId("about-close"));
    await expect(aboutDialog(page)).toHaveCount(0);

    await press(page, page.getByTestId("board-home"));
    await expect(page.getByTestId("home")).toBeVisible();
    await press(page, page.getByTestId("home-menu"));
    await expect(page.getByTestId("menu-about")).toBeVisible();
    await expect(page.getByTestId("menu-feedback")).toHaveCount(0);
  });
});

test.describe("About Triya Board", () => {
  test("says which version this is, its licence, what happens to the data and what it does not promise", async ({
    page,
  }) => {
    // 44 px by touch, 36 px with a mouse (UI-3, DECISIONS D-050).
    const target = await minTarget(page);
    await openEditor(page);
    await openAboutFromMenu(page);
    const about = aboutDialog(page);
    await expect(about.getByTestId("about-version")).toHaveText(
      `Version ${packageJson.version} · MIT licence`,
    );
    await expect(about).toContainText("Your data never leaves your device");
    await expect(about.getByTestId("about-limits")).toContainText("discipline, not security");
    await expect(about.getByTestId("about-limits")).toContainText("no approval");
    const source = about.getByTestId("about-source");
    await expect(source).toHaveAttribute("href", "https://github.com/Triya-Labs/Triya-Board");
    // Opened only when the user follows it, in a tab of its own, telling the site nothing.
    await expect(source).toHaveAttribute("target", "_blank");
    await expect(source).toHaveAttribute("rel", "noopener noreferrer");

    // Every control is a comfortable touch target.
    for (const control of await about.locator("button, a").all()) {
      const box = await control.boundingBox();
      expect(box?.height, (await control.textContent()) ?? "").toBeGreaterThanOrEqual(target);
      expect(box?.width, (await control.textContent()) ?? "").toBeGreaterThanOrEqual(target);
    }

    await press(page, about.getByTestId("about-close"));
    await expect(about).toHaveCount(0);
  });
});

test.describe("Installing the app", () => {
  test("the browser's offer to install is kept and offered on the home screen and in About", async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== "chromium", "Only Chrome and Edge make the offer");
    await startAtHome(page);
    await press(page, page.getByTestId("home-menu"));
    await expect(page.getByTestId("menu-about")).toBeVisible();
    await expect(page.getByTestId("menu-install")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("home-menu-list")).toHaveCount(0);

    // Chrome makes its offer with this event when the app can be installed.
    const kept = await page.evaluate(() => {
      const offer = new Event("beforeinstallprompt", { cancelable: true }) as Event & {
        prompt: () => Promise<void>;
        userChoice: Promise<{ outcome: string }>;
      };
      offer.prompt = async () => {
        (window as unknown as { __prompted: number }).__prompted =
          ((window as unknown as { __prompted?: number }).__prompted ?? 0) + 1;
      };
      offer.userChoice = Promise.resolve({ outcome: "dismissed" });
      window.dispatchEvent(offer);
      // Kept for the app's own button, instead of the browser's banner.
      return offer.defaultPrevented;
    });
    expect(kept).toBe(true);

    await homeMenuAction(page, "about");
    await expect(aboutDialog(page).getByTestId("about-install")).toBeVisible();
    await press(page, aboutDialog(page).getByTestId("about-close"));

    await homeMenuAction(page, "install");
    expect(
      await page.evaluate(() => (window as unknown as { __prompted: number }).__prompted),
    ).toBe(1);
    // An offer can be used once.
    await press(page, page.getByTestId("home-menu"));
    await expect(page.getByTestId("menu-about")).toBeVisible();
    await expect(page.getByTestId("menu-install")).toHaveCount(0);
  });

  test("on an iPad, About explains how to add the app to the Home Screen", async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== "webkit", "The iPad project");
    await openEditor(page);
    await openAboutFromMenu(page);
    await expect(aboutDialog(page).getByTestId("about-install-ipad")).toContainText(
      "Add to Home Screen",
    );
  });
});
