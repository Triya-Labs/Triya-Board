import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  APPLE_TOUCH_ICON_SIZES,
  appleTouchIconFile,
  BACKGROUND_COLOR,
  MANIFEST,
  THEME_COLOR,
} from "./manifest";

const publicDir = new URL("../public/", import.meta.url);

/** Width and height of a PNG, from its header. */
function pngSize(path: string): { width: number; height: number } {
  const bytes = readFileSync(new URL(path.replace(/^\//, ""), publicDir));
  expect(bytes.subarray(1, 4).toString("latin1"), path).toBe("PNG");
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

describe("the web app manifest (PRV-2)", () => {
  it("names what an installable app needs", () => {
    expect(MANIFEST.name).toBe("Triya Board");
    expect(MANIFEST.short_name.length).toBeLessThanOrEqual(12);
    expect(MANIFEST.display).toBe("standalone");
    expect(MANIFEST.start_url).toBe("/");
    expect(MANIFEST.id).toBe("/");
    expect(MANIFEST.theme_color).toBe(THEME_COLOR);
    expect(MANIFEST.background_color).toBe(BACKGROUND_COLOR);
  });

  it("has every icon it names, at the size it claims", () => {
    const icons = [...MANIFEST.icons, ...MANIFEST.shortcuts.flatMap((shortcut) => shortcut.icons)];
    for (const icon of icons) {
      if (icon.type === "image/svg+xml") {
        expect(readFileSync(new URL(icon.src.slice(1), publicDir), "utf8")).toContain("<svg");
        continue;
      }
      const [width, height] = icon.sizes.split("x").map(Number);
      expect(pngSize(icon.src), icon.src).toEqual({ width, height });
    }
  });

  it("has icons of 192 and 512 pixels, ordinary and maskable, as installing asks", () => {
    const sizes = (purpose: string) =>
      MANIFEST.icons
        .filter((icon) => ("purpose" in icon ? icon.purpose : "any") === purpose)
        .map((icon) => icon.sizes);
    expect(sizes("any")).toEqual(expect.arrayContaining(["192x192", "512x512"]));
    expect(sizes("maskable")).toEqual(["192x192", "512x512"]);
  });

  it("offers a new quick sketch from the app icon (HOME-4)", () => {
    expect(MANIFEST.shortcuts).toEqual([
      expect.objectContaining({ name: "New quick sketch", url: "/?action=quick-sketch" }),
    ]);
  });

  it("gives the iPad a home-screen icon at each size it asks for, all linked from index.html", () => {
    const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
    for (const size of APPLE_TOUCH_ICON_SIZES) {
      const file = appleTouchIconFile(size);
      expect(pngSize(`/icons/${file}`)).toEqual({ width: size, height: size });
      expect(html).toContain(`href="/icons/${file}" sizes="${size}x${size}"`);
    }
    expect(html).toContain(`<meta name="theme-color" content="${THEME_COLOR}" />`);
  });
});
