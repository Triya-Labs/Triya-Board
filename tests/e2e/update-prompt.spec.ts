import type { Page } from "@playwright/test";
import { drawShape, elementTypes, interactiveCanvas, openEditor, waitForCanvas } from "./canvas.ts";
import type { DistServer } from "./distServer.ts";
import { serveDist } from "./distServer.ts";
import { test as base, expect, press } from "./fixtures.ts";
import { minTarget } from "./touchAudit.ts";

/**
 * These tests need to "deploy a new version" while the app is open, so each one serves the build
 * from its own small server (see distServer.ts) instead of the shared preview server.
 */
const test = base.extend<{ server: DistServer }>({
  server: async ({ egress }, use) => {
    const server = await serveDist();
    egress.allowOrigin(server.origin);
    await use(server);
    await server.close();
  },
});

/** Deploys a new version on the test's server and asks the browser to look for it. */
async function publishNewVersion(page: Page, server: DistServer): Promise<void> {
  server.publishNewVersion();
  await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready;
    await registration.update();
  });
}

test.describe("ARCHITECTURE §11: a new version is offered, never forced", () => {
  for (const visit of ["first", "later"] as const) {
    test(`on a ${visit} visit, a waiting update shows 'Reload to update' and applies only when asked`, async ({
      page,
      server,
    }) => {
      // 44 px by touch, 36 px with a mouse (UI-3, DECISIONS D-050).
      const target = await minTarget(page);
      await openEditor(page, `${server.origin}/`);
      await page.evaluate(() => navigator.serviceWorker.ready);
      if (visit === "later") {
        // Come back to the app: this time the page starts under the service worker's control.
        await page.reload();
        await expect(interactiveCanvas(page)).toBeVisible();
        expect(await page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
      }
      await expect(page.getByTestId("update-prompt")).toHaveCount(0);

      await publishNewVersion(page, server);

      // The update waits. The drawing session carries on untouched.
      const prompt = page.getByTestId("update-prompt");
      await expect(prompt).toBeVisible();
      await expect(prompt).toContainText("A new version of Triya Board is ready.");
      await drawShape(page, "rectangle");
      expect(await elementTypes(page)).toEqual(["rectangle"]);

      const reload = prompt.getByRole("button", { name: "Reload to update" });
      const box = await reload.boundingBox();
      expect(box?.height).toBeGreaterThanOrEqual(target);

      const reloaded = page.waitForEvent("load");
      await press(page, reload);
      await reloaded;

      // The page is running under the new version: it is controlled and nothing is left waiting.
      // (The worker's `state` is not asserted: WebKit keeps reporting "activating" to a page
      // that loaded during activation, although the worker is serving it.)
      await expect(interactiveCanvas(page)).toBeVisible();
      await expect(page.getByTestId("update-prompt")).toHaveCount(0);
      await expect
        .poll(() =>
          page.evaluate(async () => {
            const registration = await navigator.serviceWorker.ready;
            return {
              waiting: registration.waiting !== null,
              installing: registration.installing !== null,
              controlled: navigator.serviceWorker.controller !== null,
            };
          }),
        )
        .toEqual({ waiting: false, installing: false, controlled: true });

      // And the cycle can repeat: the next deployment is offered again.
      await publishNewVersion(page, server);
      await expect(page.getByTestId("update-prompt")).toBeVisible();
    });
  }

  test("'Reload to update' keeps a change made a moment before, still waiting to be saved", async ({
    page,
    server,
  }) => {
    await openEditor(page, `${server.origin}/`);
    await page.evaluate(() => navigator.serviceWorker.ready);
    await drawShape(page, "rectangle");
    await publishNewVersion(page, server);
    const prompt = page.getByTestId("update-prompt");
    await expect(prompt).toBeVisible();

    // Drawn and at once followed by the reload: the autosave is still waiting out its delay.
    await drawShape(page, "ellipse", { x: 0.55, y: 0.65 }, { x: 0.75, y: 0.8 });
    const reloaded = page.waitForEvent("load");
    await press(page, prompt.getByRole("button", { name: "Reload to update" }));
    await reloaded;

    await waitForCanvas(page);
    expect(await elementTypes(page)).toEqual(["rectangle", "ellipse"]);
    await expect(page.getByTestId("update-prompt")).toHaveCount(0);
  });

  test("if the new version does not take over when told, 'Reload to update' asks it again and reloads", async ({
    page,
    server,
  }) => {
    // As when Chrome leaves the new version waiting (DECISIONS D-089): the first request to take
    // over is lost.
    await page.addInitScript(() => {
      const original = ServiceWorker.prototype.postMessage;
      let dropped = false;
      ServiceWorker.prototype.postMessage = function (
        this: ServiceWorker,
        ...args: Parameters<ServiceWorker["postMessage"]>
      ) {
        const [message] = args as unknown[];
        if (!dropped && (message as { type?: string } | null)?.type === "SKIP_WAITING") {
          dropped = true;
          return;
        }
        return (original as (...rest: unknown[]) => void).apply(this, args);
      } as ServiceWorker["postMessage"];
    });
    await openEditor(page, `${server.origin}/`);
    await page.evaluate(() => navigator.serviceWorker.ready);
    await drawShape(page, "rectangle");
    await publishNewVersion(page, server);
    const prompt = page.getByTestId("update-prompt");
    await expect(prompt).toBeVisible();

    const reloaded = page.waitForEvent("load");
    await press(page, prompt.getByRole("button", { name: "Reload to update" }));
    await expect(prompt.getByRole("button", { name: "Updating…" })).toBeVisible();
    await reloaded;

    await waitForCanvas(page);
    expect(await elementTypes(page)).toEqual(["rectangle"]);
    await expect(page.getByTestId("update-prompt")).toHaveCount(0);
    await expect
      .poll(() =>
        page.evaluate(async () => {
          const registration = await navigator.serviceWorker.ready;
          return registration.waiting !== null;
        }),
      )
      .toBe(false);
  });

  test("'Later' dismisses the prompt without reloading", async ({ page, server }) => {
    await openEditor(page, `${server.origin}/`);
    await page.evaluate(() => navigator.serviceWorker.ready);
    await publishNewVersion(page, server);
    const prompt = page.getByTestId("update-prompt");
    await expect(prompt).toBeVisible();
    await drawShape(page, "ellipse");

    await press(page, prompt.getByRole("button", { name: "Later" }));

    await expect(prompt).toHaveCount(0);
    expect(await elementTypes(page)).toEqual(["ellipse"]);
  });
});
