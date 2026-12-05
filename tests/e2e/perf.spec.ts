import type { Browser } from "@playwright/test";
import { APP_URL, BENCH_URL } from "../../playwright.config.ts";
import { MAX_STARTUP_RATIO_VS_PLAIN_EXCALIDRAW } from "../../src/core/limits.ts";
import { EGRESS_MESSAGE, expect, test, watchEgress } from "./fixtures.ts";

/**
 * PERF-1 start-up guard (ARCHITECTURE §12, docs/TESTING.md).
 *
 * Compares how long the Triya Board editor takes to show a canvas that accepts input with how
 * long plain Excalidraw takes, built from the same package and served the same way (the bench
 * page). It is a guard against regressions, not the PRD's side-by-side check against
 * excalidraw.com, which is done by hand at milestone M4.
 *
 * Every measurement is a cold start in a fresh browser context: empty cache, no service worker.
 * App and bench runs alternate so that drift on the machine affects both equally, the first
 * pair is thrown away as warm-up, and the medians are compared.
 */
const MEASURED_RUNS = 25;

declare global {
  interface Window {
    __canvasReadyAt?: number;
  }
}

async function timeToInteractiveCanvas(browser: Browser, url: string): Promise<number> {
  const context = await browser.newContext();
  try {
    const guard = await watchEgress(context, new URL(url).origin);
    const page = await context.newPage();
    // Record, inside the page, the moment the canvas that takes pointer input first exists.
    // performance.now() counts from the start of the navigation.
    await page.addInitScript(() => {
      const check = () => {
        if (
          window.__canvasReadyAt === undefined &&
          document.querySelector("canvas.excalidraw__canvas.interactive")
        ) {
          window.__canvasReadyAt = performance.now();
          observer.disconnect();
        }
      };
      const observer = new MutationObserver(check);
      observer.observe(document, { childList: true, subtree: true });
    });
    await page.goto(url);
    await page.waitForFunction(() => window.__canvasReadyAt !== undefined);
    const readyAt = await page.evaluate(() => window.__canvasReadyAt ?? Number.NaN);
    expect(guard.violations, EGRESS_MESSAGE).toEqual([]);
    return readyAt;
  } finally {
    await context.close();
  }
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const value =
    sorted.length % 2 === 1
      ? sorted[middle]
      : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
  if (value === undefined) throw new Error("No measurements");
  return value;
}

test("PERF-1: the editor is interactive no more than 10 % later than plain Excalidraw", async ({
  browser,
}, testInfo) => {
  test.setTimeout(180_000);

  // Warm-up pair: lets the browser and both servers settle. Not counted.
  await timeToInteractiveCanvas(browser, `${BENCH_URL}/`);
  await timeToInteractiveCanvas(browser, `${APP_URL}/`);

  const app: number[] = [];
  const bench: number[] = [];
  for (let run = 0; run < MEASURED_RUNS; run += 1) {
    // Alternate which page goes first, so neither always gets the quieter slot.
    if (run % 2 === 0) {
      bench.push(await timeToInteractiveCanvas(browser, `${BENCH_URL}/`));
      app.push(await timeToInteractiveCanvas(browser, `${APP_URL}/`));
    } else {
      app.push(await timeToInteractiveCanvas(browser, `${APP_URL}/`));
      bench.push(await timeToInteractiveCanvas(browser, `${BENCH_URL}/`));
    }
  }

  const appMedian = median(app);
  const benchMedian = median(bench);
  const ratio = appMedian / benchMedian;
  const round = (values: number[]) => values.map((value) => Math.round(value));
  const summary = [
    `Triya Board editor: median ${appMedian.toFixed(0)} ms  ${JSON.stringify(round(app))}`,
    `Plain Excalidraw:   median ${benchMedian.toFixed(0)} ms  ${JSON.stringify(round(bench))}`,
    `Ratio: ${ratio.toFixed(3)} (limit ${MAX_STARTUP_RATIO_VS_PLAIN_EXCALIDRAW})`,
  ].join("\n");
  console.log(summary);
  await testInfo.attach("startup-timings.txt", { body: summary, contentType: "text/plain" });

  expect(ratio, summary).toBeLessThanOrEqual(MAX_STARTUP_RATIO_VS_PLAIN_EXCALIDRAW);
});
