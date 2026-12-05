import type { BrowserContext, Locator, Page } from "@playwright/test";
import { test as base, expect } from "@playwright/test";

/**
 * The egress guard (PRV-1, docs/TESTING.md). It is an automatic fixture, so it is on for every
 * spec that imports `test` from this file, and every spec must.
 *
 * It fails a test when the browser:
 *   1. requests any URL outside the app's own origin (pages, workers and service workers), or
 *   2. opens a WebSocket outside the app's own origin, or
 *   3. reports a Content-Security-Policy violation. The CSP stops off-origin requests before
 *      they are sent, so the network never sees them; the violation report is how they show up.
 */
export interface EgressGuard {
  /** Everything recorded so far. */
  readonly violations: readonly string[];
  /** Also treat this origin as the app's own (used for the bench page). */
  allowOrigin(origin: string): void;
  /** Returns what was recorded and clears it. Only for the tests of the guard itself. */
  takeViolations(): string[];
}

declare global {
  interface Window {
    __TRIYA_E2E__?: boolean;
    __triyaReportCsp?: (report: string) => void;
  }
}

/**
 * Starts watching a browser context. The `egress` fixture does this for the default context;
 * a spec that opens its own contexts must call it for each one and check the result itself.
 */
export async function watchEgress(
  context: BrowserContext,
  appOrigin: string,
): Promise<EgressGuard> {
  const violations: string[] = [];
  const allowedOrigins = new Set([appOrigin]);

  const isAllowed = (rawUrl: string): boolean => {
    let url: URL;
    try {
      url = new URL(rawUrl);
    } catch {
      return false;
    }
    if (url.protocol === "data:" || url.protocol === "about:") return true;
    // The origin of a blob: URL is the origin that created it.
    const origin = url.protocol === "blob:" ? new URL(url.pathname).origin : url.origin;
    const normalised = origin.replace(/^ws/, "http");
    return allowedOrigins.has(normalised);
  };

  context.on("request", (request) => {
    if (!isAllowed(request.url())) {
      violations.push(`request ${request.method()} ${request.url()}`);
    }
  });
  const watchPage = (page: Page) => {
    page.on("websocket", (socket) => {
      if (!isAllowed(socket.url())) violations.push(`websocket ${socket.url()}`);
    });
  };
  for (const page of context.pages()) watchPage(page);
  context.on("page", watchPage);

  await context.exposeBinding("__triyaReportCsp", (_source, report: string) => {
    violations.push(`csp ${report}`);
  });
  await context.addInitScript(() => {
    // Lets the app expose its canvas to the tests (src/excalidraw/testHook.ts).
    window.__TRIYA_E2E__ = true;
    document.addEventListener("securitypolicyviolation", (event) => {
      window.__triyaReportCsp?.(
        `${event.effectiveDirective} blocked ${event.blockedURI || "(inline)"} on ${event.documentURI}`,
      );
    });
  });

  return {
    violations,
    allowOrigin: (origin) => void allowedOrigins.add(origin),
    takeViolations: () => violations.splice(0, violations.length),
  };
}

export const EGRESS_MESSAGE = "No request may leave the app's own origin (PRV-1)";

export const test = base.extend<{ egress: EgressGuard }>({
  egress: [
    async ({ context, baseURL }, use) => {
      if (!baseURL) throw new Error("baseURL is not configured");
      const guard = await watchEgress(context, new URL(baseURL).origin);

      await use(guard);

      expect(guard.violations, EGRESS_MESSAGE).toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

/** Taps on touch projects and clicks elsewhere, so specs read the same on both. */
export async function press(page: Page, target: Locator): Promise<void> {
  const hasTouch = await page.evaluate(() => navigator.maxTouchPoints > 0);
  if (hasTouch) await target.tap();
  else await target.click();
}
