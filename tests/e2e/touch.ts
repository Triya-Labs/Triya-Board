import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { interactiveCanvas } from "./canvas.ts";

/**
 * Helpers for the tablet's own way of working: fingers and a pencil, no keyboard, no mouse and so
 * no hover (PRD §2, the tablet acceptance test).
 */

/** Something a test sent that a tablet with only a pencil and fingers cannot send. */
export interface ForbiddenInput {
  /** Keyboard events the page received. */
  readonly keys: string[];
}

/**
 * Takes the keyboard and the mouse away from a page: using either from the test throws, and the
 * page records any key event that reaches it anyway. Call before the page is opened. A step that
 * needs a key press or a hover then fails.
 */
export async function touchOnly(page: Page): Promise<() => Promise<ForbiddenInput>> {
  const refuse = (what: string) => () => {
    throw new Error(`${what} used: a tablet with a pencil and no keyboard has none`);
  };
  for (const method of ["down", "up", "press", "type", "insertText"] as const) {
    page.keyboard[method] = refuse(`The keyboard (${method})`);
  }
  for (const method of ["move", "down", "up", "click", "dblclick", "wheel"] as const) {
    page.mouse[method] = refuse(`The mouse (${method})`);
  }
  await page.addInitScript(() => {
    const keys: string[] = [];
    (window as unknown as { __triyaKeys: string[] }).__triyaKeys = keys;
    for (const type of ["keydown", "keyup", "keypress"]) {
      window.addEventListener(
        type,
        (event) => keys.push(`${type} ${(event as KeyboardEvent).key}`),
        {
          capture: true,
        },
      );
    }
  });
  return async () => ({
    keys: await page.evaluate(() => (window as unknown as { __triyaKeys: string[] }).__triyaKeys),
  });
}

/**
 * A stroke on the canvas with a finger or the pencil: the pointer events a touch screen sends
 * (Playwright's touch screen only taps). Places are fractions of the canvas, from left and top.
 * Drawn in a few steps, one per frame, through the middle points given.
 */
export async function strokeOnCanvas(
  page: Page,
  pointerType: "touch" | "pen",
  points: readonly { x: number; y: number }[],
): Promise<void> {
  const box = await interactiveCanvas(page).boundingBox();
  if (!box) throw new Error("The canvas is not visible");
  const onScreen = points.map((point) => ({
    x: box.x + box.width * point.x,
    y: box.y + box.height * point.y,
  }));
  await page.evaluate(
    async ({ onScreen, pointerType }) => {
      const target = document.querySelector("canvas.excalidraw__canvas.interactive");
      if (!target) throw new Error("No canvas");
      // A pointer made up by a script has no real contact behind it, so the browser refuses to
      // capture it. Capture only keeps events coming when the pencil leaves the canvas, which
      // these strokes never do.
      const capture = Element.prototype.setPointerCapture;
      Element.prototype.setPointerCapture = function (this: Element, id: number) {
        try {
          capture.call(this, id);
        } catch {
          // No real pointer with that id.
        }
      };
      const send = (type: string, x: number, y: number) =>
        target.dispatchEvent(
          new PointerEvent(type, {
            pointerId: pointerType === "pen" ? 11 : 7,
            pointerType,
            isPrimary: true,
            pressure: type === "pointerup" ? 0 : 0.5,
            clientX: x,
            clientY: y,
            button: type === "pointermove" ? -1 : 0,
            buttons: type === "pointerup" ? 0 : 1,
            bubbles: true,
            cancelable: true,
            composed: true,
          }),
        );
      const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
      const [first, ...rest] = onScreen;
      if (!first) return;
      send("pointerdown", first.x, first.y);
      let last = first;
      for (const point of rest) {
        for (let step = 1; step <= 4; step += 1) {
          await frame();
          const share = step / 4;
          send(
            "pointermove",
            last.x + (point.x - last.x) * share,
            last.y + (point.y - last.y) * share,
          );
        }
        last = point;
      }
      await frame();
      send("pointerup", last.x, last.y);
      Element.prototype.setPointerCapture = capture;
    },
    { onScreen, pointerType },
  );
}

/** Taps a tool in Excalidraw's toolbar. */
export async function tapTool(page: Page, tool: string): Promise<void> {
  const button = page.locator(`label:has([data-testid="toolbar-${tool}"])`);
  await button.tap();
  await expect(page.getByTestId(`toolbar-${tool}`)).toBeChecked();
}
