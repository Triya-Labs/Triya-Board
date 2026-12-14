import type { Locator, Page } from "@playwright/test";

/**
 * Helpers for drag and drop in the Explorer (TREE-9): with the mouse, and with a finger the way
 * iPad Safari sends it. A finger drag is made of steps, so a spec can look at the ghost and the
 * target half-way through.
 */

export interface Point {
  readonly x: number;
  readonly y: number;
}

/** A point on a row, left of its middle, clear of the buttons at its right end. */
export async function pointOn(target: Locator): Promise<Point> {
  const box = await target.boundingBox();
  if (!box) throw new Error("The row is not on screen");
  return { x: box.x + Math.min(120, box.width / 3), y: box.y + box.height / 2 };
}

/** Presses the mouse on a row and moves it past the drag threshold: the drag is under way. */
export async function mouseDragStart(page: Page, from: Locator): Promise<Point> {
  const start = await pointOn(from);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + 4, start.y + 8, { steps: 2 });
  return { x: start.x + 4, y: start.y + 8 };
}

/** Moves the dragging mouse to a point, in a few steps as a hand would. */
export async function mouseDragTo(page: Page, to: Point): Promise<void> {
  await page.mouse.move(to.x, to.y, { steps: 8 });
}

/**
 * Puts a finger on a row and holds it there for `holdMs`: long enough, at 400 ms, to lift the
 * row; at 500 ms the row menu opens as well. Pointer events as a finger sends them; nothing
 * moves yet.
 */
export async function touchDragStart(page: Page, from: Locator, holdMs = 480): Promise<Point> {
  const start = await pointOn(from);
  await from.evaluate((row, at) => {
    const state = { row, x: at.x, y: at.y };
    (window as unknown as { __triyaTouchDrag: typeof state }).__triyaTouchDrag = state;
    row.dispatchEvent(
      new PointerEvent("pointerdown", {
        pointerId: 7,
        pointerType: "touch",
        isPrimary: true,
        clientX: at.x,
        clientY: at.y,
        button: 0,
        buttons: 1,
        bubbles: true,
        cancelable: true,
        composed: true,
      }),
    );
  }, start);
  await page.waitForTimeout(holdMs);
  return start;
}

/**
 * Moves the held finger to a point, a step a frame. Each step sends a `touchmove` first, as a real
 * finger does (Phase 12 notes: without it a slow made-up gesture looks like a held finger).
 * Events go to the row the finger went down on, as a touch screen sends them.
 */
export async function touchDragTo(page: Page, to: Point, steps = 6): Promise<void> {
  await page.evaluate(
    async ({ to, steps }) => {
      const state = (
        window as unknown as { __triyaTouchDrag: { row: Element; x: number; y: number } }
      ).__triyaTouchDrag;
      const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
      const from = { x: state.x, y: state.y };
      for (let step = 1; step <= steps; step += 1) {
        await frame();
        const share = step / steps;
        state.x = from.x + (to.x - from.x) * share;
        state.y = from.y + (to.y - from.y) * share;
        state.row.dispatchEvent(new Event("touchmove", { bubbles: true, cancelable: true }));
        state.row.dispatchEvent(
          new PointerEvent("pointermove", {
            pointerId: 7,
            pointerType: "touch",
            isPrimary: true,
            clientX: state.x,
            clientY: state.y,
            button: -1,
            buttons: 1,
            bubbles: true,
            cancelable: true,
            composed: true,
          }),
        );
      }
      await frame();
    },
    { to, steps },
  );
}

/** Lifts the finger where it is. */
export async function touchDragEnd(page: Page): Promise<void> {
  await page.evaluate(() => {
    const state = (
      window as unknown as { __triyaTouchDrag: { row: Element; x: number; y: number } }
    ).__triyaTouchDrag;
    state.row.dispatchEvent(
      new PointerEvent("pointerup", {
        pointerId: 7,
        pointerType: "touch",
        isPrimary: true,
        clientX: state.x,
        clientY: state.y,
        button: 0,
        buttons: 0,
        bubbles: true,
        cancelable: true,
        composed: true,
      }),
    );
  });
}

/**
 * Drags by finger or mouse, the same way for both: `start` picks the row up, `to` moves over a
 * point, `drop` lets go. Specs run the mouse on the desktop project and a finger on the iPad one.
 */
export interface DragHand {
  start(from: Locator): Promise<void>;
  to(point: Point): Promise<void>;
  drop(): Promise<void>;
}

export function dragHand(page: Page, touch: boolean): DragHand {
  if (touch) {
    return {
      start: async (from) => {
        await touchDragStart(page, from);
      },
      to: (point) => touchDragTo(page, point),
      drop: () => touchDragEnd(page),
    };
  }
  return {
    start: async (from) => {
      await mouseDragStart(page, from);
    },
    to: (point) => mouseDragTo(page, point),
    drop: () => page.mouse.up(),
  };
}

/** The ghost that follows a drag. */
export function dragGhost(page: Page): Locator {
  return page.getByTestId("tree-drag-ghost");
}
