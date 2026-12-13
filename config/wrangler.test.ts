import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * The Cloudflare Workers configuration (docs/DEPLOY.md, DECISIONS D-042). These are the parts a
 * careless edit could break without any other test noticing: the address production answers on,
 * staging staying a separate origin, and no code of ours running on Cloudflare (PRV-1).
 */

interface Route {
  pattern: string;
  custom_domain?: boolean;
}

interface WorkerConfig {
  name: string;
  main?: string;
  compatibility_date: string;
  assets?: { directory?: string; not_found_handling?: string; binding?: string };
  workers_dev?: boolean;
  preview_urls?: boolean;
  routes?: Route[];
  observability?: { enabled?: boolean };
  env?: Record<string, Omit<WorkerConfig, "env">>;
}

const PRODUCTION_HOST = "triya-board.openengtools.com";

/** wrangler.jsonc allows comments; this file keeps them on lines of their own. */
function readConfig(): WorkerConfig {
  const text = readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8");
  const json = text
    .split("\n")
    .filter((line) => !line.trim().startsWith("//"))
    .join("\n");
  return JSON.parse(json) as WorkerConfig;
}

describe("Cloudflare Workers configuration", () => {
  const config = readConfig();
  const staging = config.env?.staging;

  it("keeps comments on lines of their own, so the file stays plain JSON underneath", () => {
    expect(() => readConfig()).not.toThrow();
  });

  it("serves the built site as static assets with no Worker script (PRV-1)", () => {
    expect(config.main).toBeUndefined();
    expect(config.assets?.binding).toBeUndefined();
    expect(config.assets?.directory).toBe("./dist");
    // The app handles its own routes, so unknown paths get index.html.
    expect(config.assets?.not_found_handling).toBe("single-page-application");
    expect(staging?.main).toBeUndefined();
  });

  it("answers production only on triya-board.openengtools.com", () => {
    expect(config.name).toBe("triya-board");
    expect(config.routes).toEqual([{ pattern: PRODUCTION_HOST, custom_domain: true }]);
    expect(config.workers_dev).toBe(false);
    expect(config.preview_urls).toBe(false);
  });

  it("keeps staging a separate Worker on a separate origin", () => {
    expect(staging).toBeDefined();
    expect(staging?.name).not.toBe(config.name);
    const hosts = (staging?.routes ?? []).map((route) => route.pattern);
    expect(hosts.length).toBeGreaterThan(0);
    expect(hosts).not.toContain(PRODUCTION_HOST);
    for (const route of staging?.routes ?? []) expect(route.custom_domain).toBe(true);
  });

  it("keeps no request logs in either environment (PRV-1)", () => {
    expect(config.observability?.enabled).toBe(false);
    expect(staging?.observability?.enabled).toBe(false);
  });
});
