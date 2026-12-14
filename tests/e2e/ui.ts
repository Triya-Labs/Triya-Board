import type { Page } from "@playwright/test";
import { openMainMenu } from "./canvas.ts";
import { expect, press } from "./fixtures.ts";

/** Switches the screen theme from the canvas menu and waits until it is on. */
export async function switchTheme(page: Page, theme: "light" | "dark"): Promise<void> {
  if ((await page.locator("html").getAttribute("data-theme")) === theme) return;
  await openMainMenu(page);
  await press(page, page.getByTestId("menu-toggle-theme"));
  await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
}

export interface Box {
  readonly name: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** The boxes of every visible element that matches, named after `name`. */
export async function boxes(page: Page, name: string, selector: string): Promise<Box[]> {
  return page.locator(selector).evaluateAll(
    (elements, label) =>
      elements
        .filter((element) => {
          const style = getComputedStyle(element);
          return style.display !== "none" && style.visibility !== "hidden";
        })
        .map((element, index) => {
          const box = element.getBoundingClientRect();
          return {
            name: `${label}#${index}`,
            x: box.x,
            y: box.y,
            width: box.width,
            height: box.height,
          };
        })
        .filter((box) => box.width > 0 && box.height > 0),
    name,
  );
}

/** Pairs of boxes from `a` and `b` that overlap by more than half a pixel, described. */
export function overlaps(a: readonly Box[], b: readonly Box[]): string[] {
  const found: string[] = [];
  for (const one of a) {
    for (const other of b) {
      const width = Math.min(one.x + one.width, other.x + other.width) - Math.max(one.x, other.x);
      const height =
        Math.min(one.y + one.height, other.y + other.height) - Math.max(one.y, other.y);
      if (width > 0.5 && height > 0.5) found.push(`${one.name} overlaps ${other.name}`);
    }
  }
  return found;
}

/** The seven viewports of the zone test (REDESIGN.md §5.3). */
export const VIEWPORTS = [
  { name: "desktop 1920", width: 1920, height: 1080, ipad: false },
  { name: "desktop 1440", width: 1440, height: 900, ipad: false },
  { name: "laptop 1280", width: 1280, height: 800, ipad: false },
  { name: "small 1024", width: 1024, height: 768, ipad: false },
  { name: "iPad landscape", width: 1180, height: 820, ipad: true },
  { name: "iPad upright 768", width: 768, height: 1024, ipad: true },
  { name: "iPad upright 820", width: 820, height: 1180, ipad: true },
] as const;
