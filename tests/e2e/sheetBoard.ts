/**
 * A drawing with sheets on it, made for this repository by the code below: a plain
 * `.excalidraw` file with sheet frames and a number of shapes. The performance check opens the
 * same drawing in Triya Board and in plain Excalidraw.
 */

const mm = (value: number) => (value * 96) / 25.4;

interface Paper {
  readonly size: "A4" | "A3";
  readonly orientation: "portrait" | "landscape";
  readonly width: number;
  readonly height: number;
}

const PAPERS: readonly Paper[] = [
  { size: "A3", orientation: "landscape", width: mm(420), height: mm(297) },
  { size: "A4", orientation: "portrait", width: mm(210), height: mm(297) },
  { size: "A3", orientation: "landscape", width: mm(420), height: mm(297) },
];

/** What every Excalidraw element carries, with the values Excalidraw gives a new shape. */
function base(id: string, type: string, seed: number) {
  return {
    id,
    type,
    angle: 0,
    strokeColor: "#1e1e1e",
    backgroundColor: "transparent",
    fillStyle: "solid",
    strokeWidth: 2,
    strokeStyle: "solid",
    roughness: 1,
    opacity: 100,
    groupIds: [],
    frameId: null as string | null,
    roundness: null,
    seed,
    version: 1,
    versionNonce: seed + 1,
    isDeleted: false,
    boundElements: null,
    updated: 1,
    link: null,
    locked: false,
  };
}

export interface SheetBoard {
  /** The text of the `.excalidraw` file. */
  readonly json: string;
  /** How many elements the file holds, sheets included. */
  readonly elementCount: number;
  readonly sheetNames: readonly string[];
}

/**
 * Three sheets side by side and `shapeCount` shapes: rectangles, ellipses, diamonds, lines and
 * short texts in rows. Most lie on a sheet, some lie beside the sheets as scratch, and a few
 * cross a sheet's edge. The same call always gives the same file.
 */
export function sheetBoard(shapeCount: number): SheetBoard {
  const elements: object[] = [];
  const sheets: { id: string; x: number; y: number; paper: Paper }[] = [];
  let x = 0;
  PAPERS.forEach((paper, index) => {
    const id = `sheet-${index + 1}`;
    sheets.push({ id, x, y: 0, paper });
    x += paper.width + 200;
  });

  const kinds = ["rectangle", "ellipse", "diamond", "line", "text"] as const;
  const columns = 20;
  for (let index = 0; index < shapeCount; index += 1) {
    const kind = kinds[index % kinds.length] ?? "rectangle";
    const id = `shape-${index + 1}`;
    const column = index % columns;
    const row = Math.floor(index / columns);
    // Every seventh shape is scratch below the sheets; the others are spread over the sheets.
    const scratch = index % 7 === 6;
    const sheet = sheets[index % sheets.length];
    if (!sheet) throw new Error("No sheet to draw on");
    const cellWidth = (sheet.paper.width - 80) / columns;
    const left = (scratch ? 0 : sheet.x) + 40 + column * cellWidth;
    const top = (scratch ? mm(297) + 300 : sheet.y + 40) + row * 38;
    // One shape in sixty reaches across its sheet's right edge.
    const crossing = !scratch && index % 60 === 19;
    const width = crossing ? cellWidth + 120 : cellWidth * 0.8;
    const common = {
      ...base(id, kind, 1000 + index),
      x: left,
      y: top,
      width,
      height: 28,
      frameId: scratch ? null : sheet.id,
    };
    if (kind === "line") {
      elements.push({
        ...common,
        points: [
          [0, 0],
          [width, 28],
        ],
        lastCommittedPoint: null,
        startBinding: null,
        endBinding: null,
        startArrowhead: null,
        endArrowhead: null,
      });
    } else if (kind === "text") {
      const text = `P-${index + 1}`;
      elements.push({
        ...common,
        height: 25,
        text,
        originalText: text,
        fontSize: 20,
        fontFamily: 5,
        textAlign: "left",
        verticalAlign: "top",
        containerId: null,
        autoResize: true,
        lineHeight: 1.25,
      });
    } else {
      elements.push(common);
    }
  }

  // Frames are drawn above their content, as Excalidraw orders them.
  const sheetNames: string[] = [];
  sheets.forEach((sheet, index) => {
    const name = `Sheet ${index + 1} — ${sheet.paper.size} ${sheet.paper.orientation}`;
    sheetNames.push(name);
    elements.push({
      ...base(sheet.id, "frame", 10 + index),
      strokeColor: "#bbb",
      x: sheet.x,
      y: sheet.y,
      width: sheet.paper.width,
      height: sheet.paper.height,
      name,
      customData: {
        triya: {
          v: 1,
          kind: "sheet",
          size: sheet.paper.size,
          orientation: sheet.paper.orientation,
          order: index + 1,
        },
      },
    });
  });

  const file = {
    type: "excalidraw",
    version: 2,
    source: "https://triya-board.test",
    elements,
    appState: { viewBackgroundColor: "#ffffff", gridSize: null },
    files: {},
  };
  return { json: JSON.stringify(file), elementCount: elements.length, sheetNames };
}
