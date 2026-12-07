import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Triya Board's own screens work by finger and pencil, which cannot hover (PRD §2, ARCHITECTURE
 * §11). A `:hover` rule may make something look different, never make it appear, disappear or
 * start taking taps: a control that only a hover shows would be out of reach on a tablet.
 */
const SRC = new URL("..", import.meta.url).pathname;
const SHOWS_OR_HIDES =
  /^\s*(display|visibility|opacity|pointer-events|content|width|height|max-height|transform)\s*:/;

function cssFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return cssFiles(path);
    return name.endsWith(".css") ? [path] : [];
  });
}

/** Each rule's selector and declarations, from a style sheet without nested blocks of note. */
function rules(css: string): { selector: string; body: string }[] {
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, "");
  return [...plain.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((match) => ({
    selector: (match[1] ?? "").trim(),
    body: match[2] ?? "",
  }));
}

describe("nothing is reachable only by hover", () => {
  const files = cssFiles(SRC);

  it("finds the style sheets", () => {
    expect(files.length).toBeGreaterThan(10);
  });

  it("no :hover rule shows, hides or enables anything", () => {
    const offending = files.flatMap((file) =>
      rules(readFileSync(file, "utf8"))
        .filter((rule) => rule.selector.includes(":hover"))
        .filter((rule) => rule.body.split(";").some((line) => SHOWS_OR_HIDES.test(line)))
        .map((rule) => `${file.slice(SRC.length)}: ${rule.selector}`),
    );
    expect(offending).toEqual([]);
  });

  it("would notice one that did", () => {
    const sample = ".row .menu { display: none } .row:hover .menu { display: block }";
    const found = rules(sample).filter(
      (rule) =>
        rule.selector.includes(":hover") &&
        rule.body.split(";").some((line) => SHOWS_OR_HIDES.test(line)),
    );
    expect(found).toHaveLength(1);
  });
});
