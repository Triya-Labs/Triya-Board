import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { EXCALIDRAW_DOCS_URL, HELP_SECTIONS } from "@/core/help";
import { THEME_COPY_KEY } from "@/core/theme";

/**
 * The help page (HELP-1, HELP-4) is plain HTML with no script of its own, so its links and
 * pictures are checked here, as text: every section the app links to is on it, every link on it
 * goes somewhere, and every picture is there at the size the page says.
 */

const page = readFileSync(new URL("../../help/index.html", import.meta.url), "utf8");
const IMAGES = new URL("../../help/images/", import.meta.url);

function attributes(tag: string): Map<string, string> {
  const found = new Map<string, string>();
  for (const match of tag.matchAll(/([a-z-]+)="([^"]*)"/g)) {
    found.set(match[1] ?? "", match[2] ?? "");
  }
  return found;
}

function tags(name: string): Map<string, string>[] {
  return [...page.matchAll(new RegExp(`<${name}\\b[^>]*>`, "g"))].map((match) =>
    attributes(match[0]),
  );
}

/** A WebP picture's size in pixels, from its header (lossy, lossless or extended). */
function webpSize(bytes: Buffer): { width: number; height: number } {
  if (bytes.toString("ascii", 0, 4) !== "RIFF" || bytes.toString("ascii", 8, 12) !== "WEBP") {
    throw new Error("not a WebP file");
  }
  const chunk = bytes.toString("ascii", 12, 16);
  if (chunk === "VP8 ") {
    return { width: bytes.readUInt16LE(26) & 0x3fff, height: bytes.readUInt16LE(28) & 0x3fff };
  }
  if (chunk === "VP8L") {
    const bits = bytes.readUInt32LE(21);
    return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
  }
  if (chunk === "VP8X") {
    return { width: bytes.readUIntLE(24, 3) + 1, height: bytes.readUIntLE(27, 3) + 1 };
  }
  throw new Error(`unknown WebP chunk ${chunk}`);
}

describe("the help page (HELP-1)", () => {
  const sections = [...page.matchAll(/<section id="([^"]+)"/g)].map((match) => match[1]);

  it("has every section the app links to, in the same order, and no other", () => {
    expect(sections).toEqual([...HELP_SECTIONS]);
  });

  it("lists every section in its contents, in order", () => {
    const start = page.indexOf('data-testid="help-contents"');
    const contents = page.slice(start, page.indexOf("</nav>", start));
    const listed = [...contents.matchAll(/href="#([^"]+)"/g)].map((match) => match[1]);
    expect(listed).toEqual([...HELP_SECTIONS]);
  });

  it("has every id once, and every link inside the page goes to one of them", () => {
    const ids = [...page.matchAll(/\sid="([^"]+)"/g)].map((match) => match[1]);
    expect(new Set(ids).size).toBe(ids.length);
    for (const anchor of tags("a")) {
      const href = anchor.get("href") ?? "";
      if (href.startsWith("#")) expect(ids, href).toContain(href.slice(1));
    }
  });

  it("links outside the app only to Excalidraw's documentation, in a new tab", () => {
    const outside = tags("a").filter((anchor) => /^[a-z]+:/.test(anchor.get("href") ?? ""));
    expect(outside).toHaveLength(1);
    const [docs] = outside;
    expect(docs?.get("href")).toBe(EXCALIDRAW_DOCS_URL);
    expect(docs?.get("target")).toBe("_blank");
    expect(docs?.get("rel")?.split(" ")).toEqual(
      expect.arrayContaining(["noopener", "noreferrer"]),
    );
  });

  it("loads nothing from another origin and runs only the theme script (PRV-1)", () => {
    for (const [name, attribute] of [
      ["img", "src"],
      ["script", "src"],
      ["link", "href"],
    ] as const) {
      for (const tag of tags(name)) expect(tag.get(attribute) ?? "", name).toMatch(/^\/[^/]/);
    }
    expect(tags("script").map((script) => script.get("src"))).toEqual(["/help-theme.js"]);
    expect(page).not.toMatch(/<script>|\son[a-z]+="/);
    expect(page).toContain('<meta name="referrer" content="no-referrer" />');
  });

  it("keeps the place for the bug report address in the Report bugs section (HELP-3)", () => {
    const at = page.indexOf("<!-- triya:report-bugs -->");
    expect(at).toBeGreaterThan(page.indexOf('<section id="report-bugs"'));
    expect(page.indexOf("<!-- triya:report-bugs -->", at + 1)).toBe(-1);
  });

  it("follows the app's theme before its first paint", () => {
    const script = readFileSync(new URL("../../public/help-theme.js", import.meta.url), "utf8");
    expect(script).toContain(`localStorage.getItem("${THEME_COPY_KEY}")`);
    expect(script).toContain("prefers-color-scheme: dark");
    const head = page.slice(0, page.indexOf("</head>"));
    expect(head.indexOf('src="/help-theme.js"')).toBeLessThan(head.indexOf('rel="stylesheet"'));
  });
});

describe("the help page's pictures (HELP-4)", () => {
  const pictures = tags("img").filter((img) => img.get("src")?.startsWith("/help/images/"));
  const files = readdirSync(IMAGES).filter((name) => !name.startsWith("."));

  it("are WebP files in help/images, each shown at least once", () => {
    expect(pictures.length).toBeGreaterThan(10);
    const shown = new Set(pictures.map((img) => img.get("src")?.slice("/help/images/".length)));
    expect([...shown].sort()).toEqual([...files].sort());
    for (const file of files) expect(file).toMatch(/^[a-z0-9-]+\.webp$/);
  });

  it("each say what they show and load lazily", () => {
    for (const img of pictures) {
      expect(img.get("alt")?.length ?? 0, img.get("src")).toBeGreaterThan(10);
      expect(img.get("loading"), img.get("src")).toBe("lazy");
    }
  });

  it("are taken at twice their size on the page, as width and height say", () => {
    // Taken by `npm run help:shots` at a device scale of 2. After retaking a picture, set its
    // width and height on the page to half its size in pixels.
    for (const img of pictures) {
      const name = img.get("src")?.slice("/help/images/".length) ?? "";
      const size = webpSize(readFileSync(new URL(name, IMAGES)));
      expect({ width: Number(img.get("width")), height: Number(img.get("height")) }, name).toEqual({
        width: size.width / 2,
        height: size.height / 2,
      });
    }
  });
});
