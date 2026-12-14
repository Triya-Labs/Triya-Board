import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { THEME_COPY_KEY } from "@/core/theme";

describe("the theme copy read before the first paint (UI-20)", () => {
  it("is read by public/theme.js under the key the app writes", () => {
    const script = readFileSync(new URL("../../public/theme.js", import.meta.url), "utf8");
    expect(script).toContain(`localStorage.getItem("${THEME_COPY_KEY}")`);
    // Only a known theme is applied, to the root element that tokens.css styles by.
    expect(script).toMatch(/(\w+) === "dark" \|\| \1 === "light"/);
    expect(script).toMatch(/document\.documentElement\.dataset\.theme = \w+/);
  });

  it("is a plain script in index.html's head, before any stylesheet or module", () => {
    const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
    const head = html.slice(0, html.indexOf("</head>"));
    expect(head).toMatch(/<script src="\/theme\.js"><\/script>/);
    expect(head).not.toMatch(/theme\.js"[^>]*(type="module"|async|defer)/);
  });
});
