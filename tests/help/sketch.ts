import type { Page } from "@playwright/test";
import type { StoredElement } from "../../src/core/model.ts";

/**
 * The sketch the help page's pictures show: a small pump skid, drawn in the clean style. Made
 * for this repository by the code below; coordinates are in scene units, and the canvas puts
 * the whole drawing in the middle of the view.
 */

export type SketchStyle = "clean" | "hand-drawn";

/** Excalidraw's numbers for each style (src/core/style.ts). */
const LOOK = {
  clean: { roughness: 0, fontFamily: 6, roundness: null },
  "hand-drawn": { roughness: 1, fontFamily: 5, roundness: { type: 3 } },
} as const;

let look: (typeof LOOK)[SketchStyle] = LOOK.clean;

let nextSeed = 1;
const seed = () => {
  nextSeed += 1;
  return nextSeed;
};

function box(id: string, type: string, x: number, y: number, width: number, height: number) {
  return {
    id,
    type,
    x,
    y,
    width,
    height,
    strokeWidth: 2,
    strokeColor: "#1e1e1e",
    roughness: look.roughness,
    roundness: type === "rectangle" ? look.roundness : null,
    backgroundColor: "transparent",
    fillStyle: "solid",
    seed: seed(),
  };
}

function line(id: string, points: readonly (readonly [number, number])[], arrow = false) {
  const [first] = points;
  if (!first) throw new Error("A line needs points");
  const [x0, y0] = first;
  const relative = points.map(([x, y]) => [x - x0, y - y0]);
  const xs = relative.map(([x]) => x ?? 0);
  const ys = relative.map(([, y]) => y ?? 0);
  return {
    id,
    type: arrow ? "arrow" : "line",
    x: x0,
    y: y0,
    width: Math.max(...xs) - Math.min(...xs),
    height: Math.max(...ys) - Math.min(...ys),
    points: relative,
    strokeWidth: 2,
    strokeColor: "#1e1e1e",
    roughness: look.roughness,
    backgroundColor: "transparent",
    fillStyle: "solid",
    startArrowhead: null,
    endArrowhead: arrow ? "arrow" : null,
    seed: seed(),
  };
}

/** A label. Its size is measured in the page before it is placed (drawPumpSkid). */
function label(id: string, text: string, x: number, y: number, fontSize = 20) {
  return {
    id,
    type: "text",
    x,
    y,
    width: 10,
    height: fontSize,
    text,
    originalText: text,
    fontSize,
    fontFamily: look.fontFamily,
    textAlign: "left",
    verticalAlign: "top",
    autoResize: true,
    containerId: null,
    strokeColor: "#1e1e1e",
    backgroundColor: "transparent",
    fillStyle: "solid",
    roughness: look.roughness,
    strokeWidth: 2,
    seed: seed(),
  };
}

/** A gate valve: two triangles point to point, drawn as one closed line. */
function valve(id: string, x: number, y: number) {
  return line(id, [
    [x, y - 14],
    [x + 40, y + 14],
    [x + 40, y - 14],
    [x, y + 14],
    [x, y - 14],
  ]);
}

/** The parts of the skid that the small version keeps: tank, valve and one pump. */
const SMALL = new Set(["tank", "tank-tag", "tank-name", "suction", "valve", "header-b", "pump-a"]);

/**
 * The pump skid: a day tank, a suction line with a valve, two pumps and the discharge. The
 * small version is the tank, the valve and one pump.
 */
export function pumpSkid(
  style: SketchStyle = "clean",
  size: "full" | "small" = "full",
): StoredElement[] {
  nextSeed = style === "clean" ? 1 : 101;
  look = LOOK[style];
  const elements = [
    box("tank", "rectangle", 0, 0, 160, 260),
    label("tank-tag", "T-101", 44, 96, 24),
    label("tank-name", "Day tank", 36, 132, 18),
    // Suction header from the tank to both pumps.
    line("suction", [
      [160, 220],
      [250, 220],
    ]),
    valve("valve", 250, 220),
    line("header", [
      [400, 220],
      [400, 300],
      [560, 300],
    ]),
    line("header-b", [
      [290, 220],
      [560, 220],
    ]),
    box("pump-a", "ellipse", 560, 180, 80, 80),
    box("pump-b", "ellipse", 560, 260, 80, 80),
    label("pump-a-tag", "P-101A", 660, 196, 18),
    label("pump-b-tag", "P-101B", 660, 300, 18),
    // Discharge from both pumps to the outlet.
    line("discharge-a", [
      [600, 180],
      [600, 100],
      [800, 100],
    ]),
    line("discharge-b", [
      [640, 300],
      [760, 300],
      [760, 100],
    ]),
    line(
      "outlet",
      [
        [800, 100],
        [900, 100],
      ],
      true,
    ),
    label("outlet-label", "To process", 820, 60, 18),
    label("suction-size", "DN150", 170, 186, 16),
    label("discharge-size", "DN100", 660, 66, 16),
    // The skid's base frame.
    box("skid", "rectangle", -30, 360, 960, 30),
    label("skid-label", "Skid base frame", 340, 400, 16),
  ];
  const kept =
    size === "small"
      ? [
          label("style-name", style === "clean" ? "Clean" : "Hand-drawn", 0, -64, 28),
          ...elements.filter((part) => SMALL.has(part.id)),
        ]
      : elements;
  return kept.map((part) => ({ ...part, id: `${style}-${part.id}` })) as unknown as StoredElement[];
}

/**
 * Puts a sketch in the middle of the view and selects nothing. Each label is measured in its
 * font first, as the canvas measures typed text, so none is cut off. Returns the new ids.
 */
export async function place(page: Page, elements: readonly StoredElement[]): Promise<string[]> {
  return page.evaluate(async (json) => {
    const canvas = window.__triyaCanvas;
    if (!canvas) throw new Error("The canvas test hook is missing");
    const parts = JSON.parse(json) as Record<string, unknown>[];
    const context = document.createElement("canvas").getContext("2d");
    if (!context) throw new Error("No 2D context");
    for (const part of parts) {
      if (part.type !== "text") continue;
      const text = String(part.text);
      const fontSize = Number(part.fontSize);
      if (part.fontFamily === 6) {
        // The clean font, measured as the canvas measures it.
        for (let attempt = 0; ; attempt += 1) {
          const size = canvas.measureText(text, fontSize);
          if (size) {
            part.width = size.width;
            part.height = size.height;
            part.lineHeight = size.lineHeight;
            break;
          }
          if (attempt > 50) throw new Error("The clean font did not arrive");
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
      } else {
        // Excalidraw's hand-drawn font, 1.25 lines.
        await document.fonts.load(`${fontSize}px Excalifont`);
        context.font = `${fontSize}px Excalifont`;
        part.width = Math.ceil(context.measureText(text).width);
        part.height = Math.ceil(fontSize * 1.25);
        part.lineHeight = 1.25;
      }
    }
    const ids = canvas.placeElements(parts as never);
    canvas.selectElements([]);
    return ids;
  }, JSON.stringify(elements));
}

/** Puts the pump skid in the middle of the view, in the clean style. */
export async function drawPumpSkid(page: Page): Promise<void> {
  await place(page, pumpSkid());
}
