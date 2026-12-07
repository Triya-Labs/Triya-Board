/**
 * The bundled starter library (LIB-1), written as code: nine generic engineering symbols drawn
 * for this project from ordinary shapes, in the clean style. `make.ts` lays them out with
 * Excalidraw's own conversion and writes `src/features/library/starter.excalidrawlib`; the PDF
 * fidelity corpus places the same shapes on a sheet (tests/golden/scenes.ts, "library-starter").
 *
 * Nothing here measures anything (PRD principle 5): the scale bar is a picture with a label that
 * says "NTS", which the user can type over.
 *
 * Every item's shapes are drawn around (0, 0) and grouped, so an item is placed and moved as one.
 */

/** A shape as Excalidraw's skeleton conversion takes it. */
export type StarterSkeleton = Record<string, unknown> & { type: string; id: string };

export interface StarterItem {
  /** The library item's id; it begins with `triya-starter-` (src/core/library.ts). */
  readonly id: string;
  readonly name: string;
  /** The item's shapes, ids made from `prefix`, moved by (dx, dy). */
  readonly shapes: (prefix: string, dx: number, dy: number) => StarterSkeleton[];
}

const INK = "#1e1e1e";
const STAMP_RED = "#e03131";
const NUNITO = 6;
/** The clean style (CAN-2): no wobble, the clean font. */
const CLEAN = { roughness: 0, strokeColor: INK, strokeWidth: 2, opacity: 100 } as const;

/** Collects an item's shapes: ids `<prefix>-1`, `<prefix>-2`, …, all in one group. */
function shapes(
  prefix: string,
  dx: number,
  dy: number,
  draw: (add: (type: string, props: Record<string, unknown>) => void) => void,
): StarterSkeleton[] {
  const list: StarterSkeleton[] = [];
  const group = `${prefix}-group`;
  draw((type, props) => {
    const x = typeof props.x === "number" ? props.x + dx : dx;
    const y = typeof props.y === "number" ? props.y + dy : dy;
    list.push({
      ...CLEAN,
      ...props,
      type,
      id: `${prefix}-${list.length + 1}`,
      x,
      y,
      groupIds: [group],
    });
  });
  return list;
}

/** Text whose middle is at `x`: Excalidraw's conversion centres it there once it has measured it. */
const text = (value: string, x: number, y: number, fontSize = 20) => ({
  x,
  y,
  text: value,
  fontSize,
  fontFamily: NUNITO,
  textAlign: "center",
});

const line = (x: number, y: number, points: readonly (readonly [number, number])[]) => ({
  x,
  y,
  points: points.map(([px, py]) => [px, py]),
});

export const STARTER_ITEMS: readonly StarterItem[] = [
  {
    id: "triya-starter-north-arrow",
    name: "North arrow",
    shapes: (prefix, dx, dy) =>
      shapes(prefix, dx, dy, (add) => {
        add("ellipse", { x: -40, y: -40, width: 80, height: 80, backgroundColor: "transparent" });
        // The needle: a filled arrowhead pointing north.
        add("line", {
          ...line(0, -52, [
            [0, 0],
            [16, 78],
            [0, 64],
            [-16, 78],
            [0, 0],
          ]),
          backgroundColor: INK,
          fillStyle: "solid",
        });
        add("text", text("N", 0, -86, 24));
      }),
  },
  {
    id: "triya-starter-section-marker",
    name: "Section marker",
    shapes: (prefix, dx, dy) =>
      shapes(prefix, dx, dy, (add) => {
        add("ellipse", { x: -30, y: -30, width: 60, height: 60 });
        add(
          "line",
          line(-30, 0, [
            [0, 0],
            [60, 0],
          ]),
        );
        add("text", text("A", 0, -27, 20));
        add("text", text("2", 0, 2, 20));
        // The direction the section looks.
        add("line", {
          ...line(30, -14, [
            [0, 0],
            [24, 14],
            [0, 28],
            [0, 0],
          ]),
          backgroundColor: INK,
          fillStyle: "solid",
        });
        // The cut line.
        add("line", {
          ...line(-110, 0, [
            [0, 0],
            [80, 0],
          ]),
          strokeWidth: 4,
        });
      }),
  },
  {
    id: "triya-starter-detail-marker",
    name: "Detail marker",
    shapes: (prefix, dx, dy) =>
      shapes(prefix, dx, dy, (add) => {
        // The area the detail shows.
        add("ellipse", {
          x: -150,
          y: -60,
          width: 120,
          height: 120,
          strokeStyle: "dashed",
        });
        add(
          "line",
          line(-30, 0, [
            [0, 0],
            [40, 0],
          ]),
        );
        add("ellipse", { x: 10, y: -30, width: 60, height: 60 });
        add(
          "line",
          line(10, 0, [
            [0, 0],
            [60, 0],
          ]),
        );
        add("text", text("1", 40, -27, 20));
        add("text", text("5", 40, 2, 20));
      }),
  },
  {
    id: "triya-starter-centerline",
    name: "Centerline",
    shapes: (prefix, dx, dy) =>
      shapes(prefix, dx, dy, (add) => {
        // Long dash, short dash: drawn as separate strokes, so it looks the same everywhere.
        const LONG = 36;
        const SHORT = 6;
        const GAP = 6;
        let x = -140;
        while (x < 140) {
          const long = Math.min(LONG, 140 - x);
          add(
            "line",
            line(x, 0, [
              [0, 0],
              [long, 0],
            ]),
          );
          x += long + GAP;
          if (x + SHORT > 140) break;
          add(
            "line",
            line(x, 0, [
              [0, 0],
              [SHORT, 0],
            ]),
          );
          x += SHORT + GAP;
        }
        add("text", text("CL", 162, -12, 18));
      }),
  },
  {
    id: "triya-starter-break-line",
    name: "Break line",
    shapes: (prefix, dx, dy) =>
      shapes(prefix, dx, dy, (add) => {
        add(
          "line",
          line(-150, 0, [
            [0, 0],
            [135, 0],
            [143, -22],
            [157, 22],
            [165, 0],
            [300, 0],
          ]),
        );
      }),
  },
  {
    id: "triya-starter-flow-arrow",
    name: "Flow arrow",
    shapes: (prefix, dx, dy) =>
      shapes(prefix, dx, dy, (add) => {
        add("arrow", {
          ...line(-80, 0, [
            [0, 0],
            [160, 0],
          ]),
          strokeWidth: 4,
          startArrowhead: null,
          endArrowhead: "triangle",
        });
        add("text", text("FLOW", 0, -34, 18));
      }),
  },
  {
    id: "triya-starter-scale-bar",
    name: "Scale bar (NTS)",
    shapes: (prefix, dx, dy) =>
      shapes(prefix, dx, dy, (add) => {
        // A picture of a scale bar, not a measure: nothing on a board is to scale.
        for (let index = 0; index < 4; index += 1) {
          add("rectangle", {
            x: -100 + index * 50,
            y: -8,
            width: 50,
            height: 12,
            backgroundColor: index % 2 === 0 ? INK : "transparent",
            fillStyle: "solid",
          });
        }
        add("text", text("NTS", 0, 10, 20));
      }),
  },
  {
    id: "triya-starter-hold-stamp",
    name: "HOLD stamp",
    shapes: (prefix, dx, dy) =>
      shapes(prefix, dx, dy, (add) => {
        add("rectangle", {
          x: -80,
          y: -30,
          width: 160,
          height: 60,
          strokeColor: STAMP_RED,
          strokeWidth: 4,
          label: { text: "HOLD", fontSize: 36, fontFamily: NUNITO, strokeColor: STAMP_RED },
        });
      }),
  },
  {
    id: "triya-starter-preliminary-stamp",
    name: "PRELIMINARY stamp",
    shapes: (prefix, dx, dy) =>
      shapes(prefix, dx, dy, (add) => {
        add("rectangle", {
          x: -150,
          y: -30,
          width: 300,
          height: 60,
          strokeColor: STAMP_RED,
          strokeWidth: 4,
          label: { text: "PRELIMINARY", fontSize: 32, fontFamily: NUNITO, strokeColor: STAMP_RED },
        });
      }),
  },
];
