import type { Page } from "@playwright/test";
import type { Drawn } from "./annotations.ts";
import { annotations, drawn, drawWithTool, fromCentre, typeLabel } from "./annotations.ts";
import { dragPointer, openEditor, selectTool } from "./canvas.ts";
import { expect, press, test } from "./fixtures.ts";
import { dragInDrawing, onScreen, undo } from "./sheets.ts";

/**
 * The drawing aids while a line is drawn (ANN-2, DECISIONS D-110, D-111): Shift keeps a line,
 * an arrow, a dimension or a leader truly horizontal or vertical, and Snap catches their ends on
 * the corners, middles and centres of the shapes nearby, marking the point it caught on.
 */

type At = { x: number; y: number };

/** The ends of a line or an arrow, in the drawing. */
function ends(element: Drawn | undefined): [At, At] {
  if (!element?.points) throw new Error("Not a line");
  const first = element.points[0] ?? [0, 0];
  const last = element.points[element.points.length - 1] ?? [0, 0];
  return [
    { x: element.x + first[0], y: element.y + first[1] },
    { x: element.x + last[0], y: element.y + last[1] },
  ];
}

/** The newest element of a type. */
async function newest(page: Page, type: string): Promise<Drawn | undefined> {
  return (await drawn(page)).filter((element) => element.type === type).at(-1);
}

/** Draws with one of Excalidraw's tools from one place in the drawing to another. */
async function drawWith(page: Page, tool: "line" | "arrow" | "rectangle", from: At, to: At) {
  const before = (await drawn(page)).length;
  await selectTool(page, tool);
  await dragInDrawing(page, from, to);
  await expect.poll(async () => (await drawn(page)).length).toBe(before + 1);
}

/** Draws while Shift is held. */
async function withShift(page: Page, draw: () => Promise<void>): Promise<void> {
  await page.keyboard.down("Shift");
  try {
    await draw();
  } finally {
    await page.keyboard.up("Shift");
  }
}

/** A box to snap to, right of the middle of the view (clear of the iPad's shape panel). */
async function drawBox(page: Page): Promise<Drawn> {
  await drawWith(
    page,
    "rectangle",
    await fromCentre(page, 40, -60),
    await fromCentre(page, 200, 40),
  );
  const box = await newest(page, "rectangle");
  if (!box) throw new Error("No box was drawn");
  // Nothing selected, so the next tool starts afresh.
  await page.keyboard.press("Escape");
  return box;
}

async function turnSnapOn(page: Page): Promise<void> {
  await press(page, page.getByTestId("toggle-snap"));
  await expect(page.getByTestId("toggle-snap")).toHaveAttribute("aria-checked", "true");
}

test.describe("ANN-2: Shift keeps a line horizontal or vertical", () => {
  test("a line and an arrow drawn with Shift held are exactly level or upright, not 15° off", async ({
    page,
  }) => {
    await openEditor(page);
    // 8.5° off level: Excalidraw's own 15° steps would make this 15°.
    const start = await fromCentre(page, 20, -80);
    await withShift(page, () =>
      drawWith(page, "line", start, { x: start.x + 200, y: start.y + 30 }),
    );
    const [lineStart, lineEnd] = ends(await newest(page, "line"));
    expect(lineEnd.y).toBe(lineStart.y);
    expect(lineEnd.x - lineStart.x).toBeCloseTo(200, 0);

    // Nearer upright than level: it goes straight down.
    const top = await fromCentre(page, 120, -40);
    await withShift(page, () => drawWith(page, "arrow", top, { x: top.x - 25, y: top.y + 180 }));
    const [arrowStart, arrowEnd] = ends(await newest(page, "arrow"));
    expect(arrowEnd.x).toBe(arrowStart.x);
    expect(arrowEnd.y - arrowStart.y).toBeCloseTo(180, 0);

    // Without Shift the same drag keeps its slope.
    const free = await fromCentre(page, 20, 120);
    await drawWith(page, "line", free, { x: free.x + 200, y: free.y + 30 });
    const [freeStart, freeEnd] = ends(await newest(page, "line"));
    expect(freeEnd.y - freeStart.y).toBeCloseTo(30, 0);
  });

  test("a dimension and a leader drawn with Shift held are exactly level or upright", async ({
    page,
  }) => {
    await openEditor(page);
    const from = await fromCentre(page, 0, -60);
    await withShift(page, () =>
      drawWithTool(page, "dimension", from, { x: from.x + 220, y: from.y + 28 }),
    );
    await typeLabel(page, "1200");
    const [dimension] = await annotations(page, "dimension");
    const [dimStart, dimEnd] = ends(dimension);
    expect(dimEnd.y).toBe(dimStart.y);
    expect(dimEnd.x - dimStart.x).toBeCloseTo(220, 0);

    const target = await fromCentre(page, 120, 40);
    await withShift(page, () =>
      drawWithTool(page, "leader", target, { x: target.x + 20, y: target.y + 150 }),
    );
    await typeLabel(page, "Weld");
    const leader = (await annotations(page, "leader")).find((element) => element.type === "arrow");
    const [leaderStart, leaderEnd] = ends(leader);
    expect(leaderEnd.x).toBe(leaderStart.x);
  });
});

test.describe("ANN-2: Snap catches line ends on the shapes nearby", () => {
  test("with Snap on, a line's ends catch on a box's corner and the middle of its side, with a mark while drawing", async ({
    page,
  }) => {
    await openEditor(page);
    const box = await drawBox(page);
    const corner = { x: box.x, y: box.y };
    const rightMiddle = { x: box.x + box.width, y: box.y + box.height / 2 };
    // Ends drawn a few pixels off the corner and the middle.
    const nearCorner = { x: corner.x - 4, y: corner.y - 5 };
    const nearMiddle = { x: rightMiddle.x + 6, y: rightMiddle.y + 3 };

    // With Snap off, the line goes where the pointer went. It is taken back, so that the next
    // line has only the box to catch on.
    await drawWith(page, "line", nearCorner, nearMiddle);
    const [offStart, offEnd] = ends(await newest(page, "line"));
    expect(offStart.x).toBeCloseTo(nearCorner.x, 0);
    expect(offEnd.y).toBeCloseTo(nearMiddle.y, 0);
    await undo(page);
    await expect.poll(async () => (await drawn(page)).length).toBe(1);

    await turnSnapOn(page);
    await selectTool(page, "line");
    const preview = page.getByTestId("annotation-preview");
    const start = await onScreen(page, nearCorner);
    const end = await onScreen(page, nearMiddle);
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move((start.x + end.x) / 2, (start.y + end.y) / 2 + 40, { steps: 4 });
    await page.mouse.move(end.x, end.y, { steps: 4 });
    // While the end is caught, the point it caught on is marked.
    await expect(preview).toHaveAttribute("data-mark", `${rightMiddle.x},${rightMiddle.y}`);
    // The last move in a frame of its own, as `dragPointer` does: Excalidraw takes one per frame.
    await page.mouse.move(end.x - 1, end.y);
    await page.evaluate(
      () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())),
    );
    await page.mouse.move(end.x, end.y);
    await page.mouse.up();
    await expect(preview).toHaveAttribute("data-mark", "");

    const [onStart, onEnd] = ends(await newest(page, "line"));
    expect(onStart).toEqual(corner);
    expect(onEnd).toEqual(rightMiddle);
  });

  test("with Snap on, an arrow's end catches on the end of a line", async ({ page }) => {
    await openEditor(page);
    await turnSnapOn(page);
    const lineStart = await fromCentre(page, 40, -60);
    await drawWith(page, "line", lineStart, { x: lineStart.x + 150, y: lineStart.y + 90 });
    await page.keyboard.press("Escape");
    const [, lineEnd] = ends(await newest(page, "line"));

    const from = await fromCentre(page, 260, 140);
    await drawWith(page, "arrow", from, { x: lineEnd.x + 5, y: lineEnd.y - 6 });
    const [, arrowEnd] = ends(await newest(page, "arrow"));
    expect(arrowEnd.x).toBeCloseTo(lineEnd.x, 6);
    expect(arrowEnd.y).toBeCloseTo(lineEnd.y, 6);
  });

  test("with Snap on, a dimension's ends catch on a box's corners", async ({ page }) => {
    await openEditor(page);
    const box = await drawBox(page);
    await turnSnapOn(page);
    await drawWithTool(
      page,
      "dimension",
      { x: box.x + 5, y: box.y - 4 },
      { x: box.x + box.width - 6, y: box.y + 3 },
    );
    await typeLabel(page, "800");
    const [dimension] = await annotations(page, "dimension");
    const [start, end] = ends(dimension);
    expect(start).toEqual({ x: box.x, y: box.y });
    expect(end).toEqual({ x: box.x + box.width, y: box.y });
  });

  test("Snap and Shift together: the end stays level and lines up with the box's side", async ({
    page,
  }) => {
    await openEditor(page);
    const box = await drawBox(page);
    await turnSnapOn(page);
    // From left of the box, level with its middle, to just past its right side and a little low.
    const from = { x: box.x - 200, y: box.y + box.height / 2 };
    await withShift(page, async () => {
      await selectTool(page, "line");
      const start = await onScreen(page, from);
      const end = await onScreen(page, { x: box.x + box.width + 4, y: box.y + box.height + 8 });
      await dragPointer(page, start, end, 5);
    });
    const [start, end] = ends(await newest(page, "line"));
    expect(end.y).toBe(start.y);
    expect(end.x).toBe(box.x + box.width);
  });
});
