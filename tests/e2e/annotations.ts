import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { interactiveCanvas } from "./canvas.ts";
import { press } from "./fixtures.ts";
import { dragInDrawing, onScreen, viewCentre } from "./sheets.ts";

/**
 * Helpers for the annotation tools (ANN-1, ANN-2). The tool strip is pressed with `press()`, so
 * the same spec runs with a mouse and by touch; things on the canvas are drawn with the pointer,
 * at places in the drawing worked out from the view.
 */

export type AnnotationKind = "dimension" | "leader" | "revcloud" | "balloon";

/** An element as the tests read it off the canvas. */
export interface Drawn {
  readonly id: string;
  readonly type: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly text?: string;
  readonly originalText?: string;
  readonly containerId?: string | null;
  readonly groupIds?: readonly string[];
  readonly boundElements?: readonly { readonly id: string; readonly type: string }[] | null;
  readonly points?: readonly (readonly [number, number])[];
  readonly startArrowhead?: string | null;
  readonly endArrowhead?: string | null;
  readonly roughness?: number;
  readonly fontFamily?: number;
  readonly strokeColor?: string;
  readonly frameId?: string | null;
  readonly customData?: {
    readonly triya?: { readonly kind?: string; readonly role?: string; readonly n?: number };
  };
}

/** Everything on the canvas, in z-order. */
export async function drawn(page: Page): Promise<Drawn[]> {
  return page.evaluate(() => {
    const canvas = window.__triyaCanvas;
    if (!canvas) throw new Error("The canvas test hook is missing");
    return JSON.parse(JSON.stringify(canvas.getElements())) as Drawn[];
  });
}

export const kindOf = (element: Drawn): string | undefined => element.customData?.triya?.kind;

/** The elements of one kind of annotation, in z-order. */
export async function annotations(page: Page, kind: AnnotationKind): Promise<Drawn[]> {
  return (await drawn(page)).filter((element) => kindOf(element) === kind);
}

/** Turns an annotation tool on with its button in the strip. */
export async function pickTool(page: Page, kind: AnnotationKind): Promise<void> {
  const button = page.getByTestId(`annotation-tool-${kind}`);
  await press(page, button);
  await expect(button).toHaveAttribute("aria-pressed", "true");
}

/** A place in the drawing, relative to the middle of the view, in scene units. */
export async function fromCentre(
  page: Page,
  dx: number,
  dy: number,
): Promise<{ x: number; y: number }> {
  const centre = await viewCentre(page);
  return { x: centre.x + dx, y: centre.y + dy };
}

/** Draws with the active annotation tool from one place in the drawing to another. */
export async function drawWithTool(
  page: Page,
  kind: AnnotationKind,
  from: { x: number; y: number },
  to: { x: number; y: number },
): Promise<void> {
  await pickTool(page, kind);
  await dragInDrawing(page, from, to);
}

/** The circles of the balloons on the canvas. */
export async function balloons(page: Page): Promise<Drawn[]> {
  return (await annotations(page, "balloon")).filter((element) => element.type === "ellipse");
}

/**
 * Taps a place in the drawing with the balloon tool. The tool is turned on first, unless it is
 * on already (with the tool lock).
 */
export async function placeBalloon(
  page: Page,
  at: { x: number; y: number },
  options: { toolIsOn?: boolean } = {},
): Promise<void> {
  const before = (await balloons(page)).length;
  if (!options.toolIsOn) await pickTool(page, "balloon");
  const point = await onScreen(page, at);
  await page.mouse.click(point.x, point.y);
  await expect.poll(async () => (await balloons(page)).length).toBe(before + 1);
}

/** The text box Excalidraw opens for typing. */
export const textEditor = (page: Page) => page.locator("textarea.excalidraw-wysiwyg");

/** Types into the label that a dimension or a leader opens, and closes it. */
export async function typeLabel(page: Page, text: string): Promise<void> {
  await expect(textEditor(page)).toBeFocused();
  await page.keyboard.type(text);
  await page.keyboard.press("Escape");
  await expect(textEditor(page)).toHaveCount(0);
}

/** The numbers the balloons show, in the order they were made. */
export async function balloonNumbers(page: Page): Promise<string[]> {
  const elements = await drawn(page);
  return elements
    .filter((element) => element.type === "ellipse" && kindOf(element) === "balloon")
    .sort((a, b) => (a.customData?.triya?.n ?? 0) - (b.customData?.triya?.n ?? 0))
    .map((circle) => {
      const label = elements.find((element) => element.containerId === circle.id);
      return label?.originalText ?? "";
    });
}

/** Clicks a bare place of the canvas with the selection tool, which selects nothing. */
export async function clickNothing(page: Page): Promise<void> {
  const box = await interactiveCanvas(page).boundingBox();
  if (!box) throw new Error("The canvas is not visible");
  await page.keyboard.press("Escape");
  await page.mouse.click(box.x + box.width * 0.92, box.y + box.height * 0.85);
}

/**
 * How much is drawn on the canvas around a place in the drawing: the share of pixels in a small
 * square there that are not the paper's colour. Excalidraw places an arrow's label when it draws
 * it, so where a label is shown is read off the picture.
 */
export async function inkAround(
  page: Page,
  point: { x: number; y: number },
  half = 6,
): Promise<number> {
  const at = await onScreen(page, point);
  return page.locator("canvas.excalidraw__canvas.static").evaluate(
    (element, { x, y, half }) => {
      const canvas = element as HTMLCanvasElement;
      const box = canvas.getBoundingClientRect();
      const scale = canvas.width / box.width;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("No 2D context");
      const size = Math.round(2 * half * scale);
      const data = context.getImageData(
        Math.round((x - box.left - half) * scale),
        Math.round((y - box.top - half) * scale),
        size,
        size,
      ).data;
      let inked = 0;
      for (let index = 0; index < data.length; index += 4) {
        const light = ((data[index] ?? 0) + (data[index + 1] ?? 0) + (data[index + 2] ?? 0)) / 3;
        if (light < 160) inked += 1;
      }
      return inked / (size * size);
    },
    { x: at.x, y: at.y, half },
  );
}

/**
 * Drags a finger across the canvas from one place in the drawing to another: the pointer events
 * a touch screen sends, with `pointerType` "touch". Playwright's touch screen only taps.
 */
export async function touchDrag(
  page: Page,
  from: { x: number; y: number },
  to: { x: number; y: number },
): Promise<void> {
  const start = await onScreen(page, from);
  const end = await onScreen(page, to);
  await page.evaluate(
    async ({ start, end }) => {
      const target = document.querySelector("canvas.excalidraw__canvas.interactive");
      if (!target) throw new Error("No canvas");
      // A pointer made up by a script has no real contact behind it, so the browser refuses to
      // capture it. Capture only keeps events coming when the finger leaves the canvas, which
      // these gestures never do.
      const capture = Element.prototype.setPointerCapture;
      Element.prototype.setPointerCapture = function (this: Element, id: number) {
        try {
          capture.call(this, id);
        } catch {
          // No real pointer with that id.
        }
      };
      const send = (type: string, x: number, y: number, on: EventTarget) =>
        on.dispatchEvent(
          new PointerEvent(type, {
            pointerId: 7,
            pointerType: "touch",
            isPrimary: true,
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
      // A real finger that moves also sends touch events. Excalidraw opens its context menu half
      // a second after a touch goes down unless a touchmove came first, so a made-up drag that
      // takes that long on a busy machine needs one too, or the menu opens in the middle of it.
      const moved = start.x !== end.x || start.y !== end.y;
      send("pointerdown", start.x, start.y, target);
      for (let step = 1; step <= 6; step += 1) {
        await frame();
        const share = step / 6;
        if (moved) target.dispatchEvent(new Event("touchmove", { bubbles: true }));
        send(
          "pointermove",
          start.x + (end.x - start.x) * share,
          start.y + (end.y - start.y) * share,
          target,
        );
      }
      await frame();
      send("pointerup", end.x, end.y, target);
      Element.prototype.setPointerCapture = capture;
    },
    { start, end },
  );
}
