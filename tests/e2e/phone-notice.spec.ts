import { interactiveCanvas } from "./canvas.ts";
import { expect, test } from "./fixtures.ts";

test.describe("PRD §2: phones get a notice, not the app", () => {
  test("a phone-sized viewport shows the notice and never loads the canvas", async ({ page }) => {
    const scripts: string[] = [];
    page.on("request", (request) => {
      if (request.resourceType() === "script") scripts.push(request.url());
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");

    await expect(page.getByRole("alertdialog")).toContainText("Triya Board needs a bigger screen");
    await expect(page.getByRole("alertdialog")).toContainText("desktops, laptops and tablets");
    await expect(interactiveCanvas(page)).toHaveCount(0);
    await expect(page.getByTestId("editor")).toHaveCount(0);

    // Excalidraw is never downloaded on a phone.
    await page.waitForLoadState("networkidle");
    expect(scripts.filter((url) => /ExcalidrawCanvas/.test(url))).toEqual([]);
    // Nor is the storage layer, and no database is created.
    expect(scripts.filter((url) => /storageRuntime/.test(url))).toEqual([]);
    const databases = await page.evaluate(async () =>
      (await indexedDB.databases()).map((database) => database.name),
    );
    expect(databases.filter((name) => name?.startsWith("triya-"))).toEqual([]);
  });

  test("a phone held sideways still gets the notice", async ({ page }) => {
    await page.setViewportSize({ width: 844, height: 390 });
    await page.goto("/");
    await expect(page.getByRole("alertdialog")).toBeVisible();
    await expect(interactiveCanvas(page)).toHaveCount(0);
  });

  test("the app appears once the viewport is large enough, and survives shrinking", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await expect(page.getByRole("alertdialog")).toBeVisible();

    await page.setViewportSize({ width: 1024, height: 768 });
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await expect(interactiveCanvas(page)).toBeVisible();

    // Shrinking covers the app with the notice; it does not throw the canvas away.
    await page.setViewportSize({ width: 500, height: 768 });
    await expect(page.getByRole("alertdialog")).toBeVisible();
    await expect(page.getByTestId("editor")).toHaveCount(1);

    await page.setViewportSize({ width: 1024, height: 768 });
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await expect(interactiveCanvas(page)).toBeVisible();
  });

  test("tablets and desktops get the app", async ({ page }) => {
    await page.goto("/");
    await expect(interactiveCanvas(page)).toBeVisible();
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
  });
});
