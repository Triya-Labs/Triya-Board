import type { Locator, Page } from "@playwright/test";
import { MIN_POINTER_TARGET_PX, MIN_TOUCH_TARGET_PX } from "../../src/core/limits.ts";

/** The smallest target a finger can hit reliably, in CSS pixels (ARCHITECTURE §11). */
export const MIN_TARGET_PX = MIN_TOUCH_TARGET_PX;

/**
 * The smallest target for the page's main pointer (UI-3, DECISIONS D-050): 44 px where it is a
 * finger or a pencil (`webkit-ipad`), 36 px with a mouse (`chromium`), like Excalidraw's own
 * buttons.
 */
export async function minTarget(page: Page): Promise<number> {
  const coarse = await page.evaluate(() => window.matchMedia("(pointer: coarse)").matches);
  return coarse ? MIN_TOUCH_TARGET_PX : MIN_POINTER_TARGET_PX;
}

/**
 * Every control inside `root` that is on screen and smaller than 44 × 44 CSS pixels, described
 * as "what (width × height)". A checkbox or radio button counts by the label around it, which is
 * what a finger presses; a control inside a larger target that is itself a control counts by
 * that.
 */
export async function smallTargets(root: Locator, min = MIN_TARGET_PX): Promise<string[]> {
  return root.evaluateAll((roots, min) => {
    const selector = [
      "button",
      "a[href]",
      "input:not([type=hidden])",
      "select",
      "textarea",
      "summary",
      "[role=button]",
      "[role=menuitem]",
      "[role=tab]",
      "[role=option]",
      "[role=checkbox]",
      "[role=switch]",
      "[tabindex]:not([tabindex='-1'])",
    ].join(",");
    const found: string[] = [];
    const seen = new Set<Element>();
    for (const container of roots) {
      for (const control of container.querySelectorAll(selector)) {
        // What the finger actually presses: the label around a checkbox, or an enclosing control.
        const target = control.closest("label") ?? control;
        if (seen.has(target)) continue;
        seen.add(target);
        const style = getComputedStyle(target);
        if (style.visibility === "hidden" || style.display === "none") continue;
        const box = target.getBoundingClientRect();
        if (box.width === 0 && box.height === 0) continue;
        // A visually hidden input (a file input behind its button) is not a target.
        if (control instanceof HTMLInputElement && box.width <= 1 && box.height <= 1) continue;
        // Round down to a tenth of a pixel: layout gives 43.99 for a 44 px box at some zooms.
        const width = Math.round(box.width * 10) / 10;
        const height = Math.round(box.height * 10) / 10;
        if (width + 0.05 >= min && height + 0.05 >= min) continue;
        const name =
          target.getAttribute("data-testid") ??
          target.getAttribute("aria-label") ??
          (target.textContent ?? "").trim().slice(0, 40) ??
          target.tagName;
        found.push(`${name} (${width} × ${height})`);
      }
    }
    return found;
  }, min);
}

/**
 * Whether a dialog fits the window: it lies inside the viewport and, when its content is taller,
 * it scrolls and its last control can be scrolled into view. Returns what is wrong, or nothing.
 */
export async function dialogFitProblems(page: Page, dialog: Locator): Promise<string[]> {
  const viewport = page.viewportSize();
  if (!viewport) throw new Error("No viewport");
  return dialog.evaluate(
    (element, { width, height }) => {
      const problems: string[] = [];
      const box = element.getBoundingClientRect();
      if (box.left < -0.5 || box.top < -0.5) problems.push("starts outside the window");
      if (box.right > width + 0.5) problems.push(`is ${Math.round(box.width)} px wide`);
      if (box.bottom > height + 0.5) problems.push(`is ${Math.round(box.height)} px tall`);
      // Content taller than the dialog must be reachable by scrolling, in the dialog or within it.
      const scrollers = [element, ...element.querySelectorAll("*")].filter((node) => {
        const overflow = getComputedStyle(node).overflowY;
        return (
          node.scrollHeight > node.clientHeight + 1 &&
          (overflow === "auto" || overflow === "scroll")
        );
      });
      const clipped = [element, ...element.querySelectorAll("*")].filter((node) => {
        const overflow = getComputedStyle(node).overflowY;
        // Text kept for screen readers in a 1 px box clips on purpose; it is not shown.
        const box = node.getBoundingClientRect();
        if (box.width <= 1 || box.height <= 1) return false;
        return node.scrollHeight > node.clientHeight + 1 && overflow === "hidden";
      });
      for (const node of clipped) {
        if (!scrollers.some((scroller) => scroller.contains(node))) {
          problems.push(`cuts off content in ${node.className || node.tagName}`);
        }
      }
      return problems;
    },
    { width: viewport.width, height: viewport.height },
  );
}
