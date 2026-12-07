/**
 * Renders the PNG app icons from the SVG sources in public/icons.
 * Run by hand after changing an SVG: `node scripts/make-icons.ts`. The PNGs are committed.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";
import {
  APPLE_TOUCH_ICON_SIZES,
  appleTouchIconFile,
  ICON_SIZES,
  iconFile,
  MASKABLE_ICON_SIZES,
  maskableIconFile,
} from "../config/manifest.ts";

const ICONS_DIR = new URL("../public/icons/", import.meta.url);

// The ordinary icon has rounded corners on a clear ground; the maskable one fills its square and
// keeps its drawing inside the safe circle, which is also what an iPad's home screen wants (it
// rounds the corners itself and shows any clear part as black). The favicon is the small PNG
// that browsers without SVG favicons use.
const TARGETS = [
  ...ICON_SIZES.map((size) => ({ source: "icon.svg", file: iconFile(size), size })),
  { source: "icon.svg", file: "favicon-32.png", size: 32 },
  ...MASKABLE_ICON_SIZES.map((size) => ({
    source: "icon-maskable.svg",
    file: maskableIconFile(size),
    size,
  })),
  ...APPLE_TOUCH_ICON_SIZES.map((size) => ({
    source: "icon-maskable.svg",
    file: appleTouchIconFile(size),
    size,
  })),
];

const browser = await chromium.launch(
  process.env.PW_CHROMIUM_EXECUTABLE ? { executablePath: process.env.PW_CHROMIUM_EXECUTABLE } : {},
);
try {
  for (const { source, file, size } of TARGETS) {
    const svg = readFileSync(new URL(source, ICONS_DIR), "utf8");
    const page = await browser.newPage({ viewport: { width: size, height: size } });
    await page.setContent(
      `<style>html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`,
    );
    const png = await page.screenshot({ omitBackground: true, type: "png" });
    writeFileSync(new URL(file, ICONS_DIR), png);
    await page.close();
    console.log(`wrote public/icons/${file}`);
  }
} finally {
  await browser.close();
}
