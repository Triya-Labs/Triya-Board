import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CSP_HEADER, CSP_META } from "./csp.ts";

describe("Content Security Policy (PRV-1)", () => {
  it("public/_headers carries exactly the policy the meta tag is built from", () => {
    const headers = readFileSync(new URL("../public/_headers", import.meta.url), "utf8");
    const line = headers.split("\n").find((l) => l.trim().startsWith("Content-Security-Policy:"));
    expect(line?.trim()).toBe(`Content-Security-Policy: ${CSP_HEADER}`);
  });

  it("allows no origin other than the app's own", () => {
    for (const policy of [CSP_META, CSP_HEADER]) {
      expect(policy).not.toMatch(/https?:|wss?:|\*/);
      expect(policy).toContain("default-src 'self'");
      expect(policy).toContain("connect-src 'self'");
    }
  });

  it("never allows inline or evaluated scripts", () => {
    for (const policy of [CSP_META, CSP_HEADER]) {
      const scriptSources = policy
        .split("; ")
        .filter((directive) => directive.startsWith("script-src "))
        .flatMap((directive) => directive.split(" ").slice(1));
      // WebAssembly from the bundle may be compiled; JavaScript may never be evaluated or inlined.
      expect(scriptSources).toEqual(["'self'", "'wasm-unsafe-eval'"]);
    }
  });

  it("lets pictures be shown from blob: addresses, as board thumbnails are (UI-19)", () => {
    for (const policy of [CSP_META, CSP_HEADER]) {
      const imageSources = policy
        .split("; ")
        .find((directive) => directive.startsWith("img-src "))
        ?.split(" ")
        .slice(1);
      expect(imageSources).toContain("'self'");
      expect(imageSources).toContain("blob:");
    }
  });
});
