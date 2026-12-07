/**
 * The scenes of the PDF fidelity corpus (docs/TESTING.md, "PDF fidelity"), written as code.
 * `makeCorpus.ts` turns each into a plain `.excalidraw` file in `corpus/`, with Excalidraw's own
 * functions laying out the text, and those files are what the suite opens. Everything here was
 * made for this repository.
 *
 * Lengths are scene units: 96 to the inch at sheet scale 1.
 */

import { STARTER_ITEMS } from "../../scripts/starter-library/items.ts";
import { REVCLOUD_BULGE_SHARE, REVCLOUD_SCALLOP_UNITS } from "../../src/core/limits.ts";
import { cloudOutline } from "../../src/core/revisionCloud.ts";

const mm = (value: number) => (value * 96) / 25.4;

export type PaperName = "A4" | "A3" | "A2" | "Letter" | "Tabloid";
export type Orientation = "portrait" | "landscape";

const PORTRAIT_MM: Readonly<Record<PaperName, readonly [number, number]>> = {
  A4: [210, 297],
  A3: [297, 420],
  A2: [420, 594],
  Letter: [215.9, 279.4],
  Tabloid: [279.4, 431.8],
};

export interface SceneSheet {
  readonly size: PaperName;
  readonly orientation: Orientation;
  /** The sheet scale k. */
  readonly scale: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /**
   * A sheet made from a PDF page (IN-3): the page's picture, by file id, lies locked behind it,
   * and the sheet has the page's size and a stamp instead of a title strip (TTL-4).
   */
  readonly fromPdf?: { readonly background: string };
}

/** A shape as Excalidraw's skeleton conversion takes it. */
export type Skeleton = Record<string, unknown> & { type: string; id: string };

export interface SceneImage {
  readonly id: string;
  readonly mimeType: string;
  /** Where the picture comes from: a file of this repository, or one drawn by the generator. */
  readonly source: "app-icon" | "generated-jpeg" | "valve-svg" | "pdf-page";
}

export interface SceneDefinition {
  readonly name: string;
  /** What the scene is there to show, for the report and the README. */
  readonly covers: string;
  readonly sheets: readonly SceneSheet[];
  readonly skeletons: readonly Skeleton[];
  readonly images?: readonly SceneImage[];
  /** The title strip the suite sets on the board before it makes the PDF. */
  readonly strip?: "none" | "minimal" | "minimal-with-revisions";
}

export function sheet(
  size: PaperName,
  orientation: Orientation,
  options: { scale?: number; x?: number; y?: number; fromPdf?: { background: string } } = {},
): SceneSheet {
  const [short, long] = PORTRAIT_MM[size];
  const [width, height] = orientation === "portrait" ? [short, long] : [long, short];
  const scale = options.scale ?? 1;
  return {
    size,
    orientation,
    scale,
    x: options.x ?? 0,
    y: options.y ?? 0,
    width: mm(width) * scale,
    height: mm(height) * scale,
    ...(options.fromPdf ? { fromPdf: options.fromPdf } : {}),
  };
}

const FONTS = {
  virgil: 1,
  helvetica: 2,
  cascadia: 3,
  excalifont: 5,
  nunito: 6,
  lilita: 7,
  comicShanns: 8,
  liberation: 9,
} as const;

const FONT_NAMES: readonly (readonly [number, string])[] = [
  [FONTS.excalifont, "Excalifont"],
  [FONTS.nunito, "Nunito"],
  [FONTS.cascadia, "Cascadia"],
  [FONTS.virgil, "Virgil"],
  [FONTS.helvetica, "Helvetica"],
  [FONTS.liberation, "Liberation Sans"],
  [FONTS.lilita, "Lilita One"],
  [FONTS.comicShanns, "Comic Shanns"],
];

/** Collects a scene's shapes and gives each an id of its own. */
class Shapes {
  readonly list: Skeleton[] = [];
  private readonly prefix: string;
  constructor(prefix: string) {
    this.prefix = prefix;
  }
  add(type: string, props: Record<string, unknown>): string {
    const id = `${this.prefix}-${this.list.length + 1}`;
    this.list.push({ type, id, ...props });
    return id;
  }
}

const CLEAN = 0;
const HAND = 1;
const CARTOON = 2;
const STROKES = ["solid", "dashed", "dotted"] as const;
const FILLS = ["hachure", "cross-hatch", "solid", "zigzag"] as const;
const BOXES = ["rectangle", "diamond", "ellipse"] as const;
const ROUND = { type: 3 };
const COLOURS = ["#1e1e1e", "#e03131", "#1971c2", "#2f9e44", "#f08c00"] as const;
const TINTS = ["#ffc9c9", "#a5d8ff", "#b2f2bb", "#ffec99"] as const;

function shapesScene(name: string, roughnesses: readonly number[], covers: string) {
  const s = new Shapes(name);
  let y = 50;
  for (const roughness of roughnesses) {
    BOXES.forEach((type) => {
      STROKES.forEach((strokeStyle, column) => {
        [1, 2, 4].forEach((strokeWidth, sub) => {
          s.add(type, {
            x: 50 + (column * 3 + sub) * 112,
            y,
            width: 92,
            height: 64,
            roughness,
            strokeStyle,
            strokeWidth,
            strokeColor: COLOURS[(column + sub) % COLOURS.length],
            roundness: sub === 1 ? ROUND : null,
          });
        });
      });
      y += 92;
    });
  }
  return define(name, covers, [sheet("A4", "landscape")], s);
}

function fillsScene(name: string, roughness: number, covers: string) {
  const s = new Shapes(name);
  let y = 50;
  FILLS.forEach((fillStyle, row) => {
    BOXES.forEach((type, column) => {
      [null, ROUND].forEach((roundness, sub) => {
        s.add(type, {
          x: 50 + (column * 2 + sub) * 168,
          y,
          width: 140,
          height: 100,
          roughness,
          fillStyle,
          backgroundColor: TINTS[(row + column) % TINTS.length],
          strokeColor: COLOURS[(row + sub) % COLOURS.length],
          strokeWidth: sub === 0 ? 2 : 1,
          roundness,
        });
      });
    });
    y += 132;
  });
  // A filled closed line, which Excalidraw fills as a polygon.
  s.add("line", {
    x: 60,
    y: y + 10,
    points: [
      [0, 0],
      [160, 20],
      [130, 90],
      [20, 80],
      [0, 0],
    ],
    roughness,
    fillStyle: "hachure",
    backgroundColor: TINTS[1],
  });
  return define(name, covers, [sheet("A4", "landscape", { scale: 1.2 })], s);
}

function linesScene() {
  const name = "lines";
  const s = new Shapes(name);
  let y = 60;
  for (const roughness of [CLEAN, HAND, CARTOON]) {
    STROKES.forEach((strokeStyle, column) => {
      const x = 50 + column * 340;
      s.add("line", {
        x,
        y,
        points: [
          [0, 0],
          [280, 30],
        ],
        roughness,
        strokeStyle,
        strokeWidth: column + 1,
      });
      s.add("line", {
        x,
        y: y + 60,
        points: [
          [0, 0],
          [90, 50],
          [180, -10],
          [280, 40],
        ],
        roughness,
        strokeStyle,
        strokeColor: COLOURS[column + 1],
      });
      s.add("line", {
        x,
        y: y + 150,
        points: [
          [0, 0],
          [90, 50],
          [180, -10],
          [280, 40],
        ],
        roughness,
        strokeStyle,
        roundness: { type: 2 },
        strokeWidth: 2,
      });
    });
    y += 260;
  }
  return define(
    name,
    "Lines: straight, bent and curved, in every stroke style and both styles",
    [sheet("A3", "landscape")],
    s,
  );
}

const ARROWHEADS = [
  "arrow",
  "bar",
  "circle",
  "circle_outline",
  "triangle",
  "triangle_outline",
  "diamond",
  "diamond_outline",
  "crowfoot_one",
  "crowfoot_many",
  "crowfoot_one_or_many",
] as const;

function arrowsScene() {
  const name = "arrows";
  const s = new Shapes(name);
  [CLEAN, HAND].forEach((roughness, block) => {
    ARROWHEADS.forEach((head, row) => {
      s.add("arrow", {
        x: 60 + block * 520,
        y: 60 + row * 44,
        points: [
          [0, 0],
          [200, row % 2 === 0 ? 0 : 14],
        ],
        roughness,
        startArrowhead: row % 3 === 0 ? head : null,
        endArrowhead: head,
        strokeWidth: row % 2 === 0 ? 2 : 1,
        strokeColor: COLOURS[row % COLOURS.length],
      });
      s.add("arrow", {
        x: 300 + block * 520,
        y: 60 + row * 44,
        points: [
          [0, 0],
          [80, 20],
          [170, -6],
        ],
        roughness,
        roundness: { type: 2 },
        endArrowhead: head,
        strokeStyle: STROKES[row % STROKES.length],
      });
    });
  });
  // Arrows with a label of their own: Excalidraw cuts the line open behind the text.
  s.add("arrow", {
    x: 60,
    y: 590,
    points: [
      [0, 0],
      [360, 0],
    ],
    roughness: HAND,
    label: { text: "cooling water", fontFamily: FONTS.excalifont },
  });
  s.add("arrow", {
    x: 580,
    y: 600,
    points: [
      [0, 0],
      [300, -30],
    ],
    roughness: CLEAN,
    endArrowhead: "triangle",
    label: { text: "24 V DC", fontFamily: FONTS.nunito, fontSize: 16 },
  });
  return define(
    name,
    "Arrows with every arrowhead, curved arrows, and arrows with a label",
    [sheet("A3", "landscape")],
    s,
  );
}

function elbowScene() {
  const name = "elbow-arrows";
  const s = new Shapes(name);
  [CLEAN, HAND].forEach((roughness, block) => {
    const x = 60 + block * 360;
    s.add("rectangle", { x, y: 60, width: 110, height: 60, roughness, roundness: ROUND });
    s.add("rectangle", { x: x + 190, y: 200, width: 110, height: 60, roughness });
    s.add("ellipse", { x, y: 330, width: 110, height: 70, roughness });
    s.add("arrow", {
      x: x + 110,
      y: 90,
      points: [
        [0, 0],
        [135, 0],
        [135, 110],
      ],
      elbowed: true,
      roundness: null,
      roughness,
      endArrowhead: "arrow",
    });
    s.add("arrow", {
      x: x + 245,
      y: 260,
      points: [
        [0, 0],
        [0, 105],
        [-135, 105],
      ],
      elbowed: true,
      roundness: null,
      roughness,
      endArrowhead: "triangle",
      strokeStyle: "dashed",
      strokeColor: COLOURS[2],
    });
    s.add("arrow", {
      x: x + 55,
      y: 330,
      points: [
        [0, 0],
        [0, -70],
        [60, -70],
        [60, -140],
        [0, -140],
        [0, -210],
      ],
      elbowed: true,
      roundness: null,
      roughness,
      startArrowhead: "circle",
      endArrowhead: "arrow",
    });
  });
  return define(name, "Elbow arrows in both styles", [sheet("A4", "landscape")], s);
}

const SAMPLE = "Flange fitting, office profile\nAV To 1/2 in -> != == 0x1F";

function textFontsScene() {
  const name = "text-fonts";
  const s = new Shapes(name);
  let y = 40;
  FONT_NAMES.forEach(([fontFamily, label], index) => {
    (["left", "center", "right"] as const).forEach((textAlign, column) => {
      s.add("text", {
        x: 50 + column * 500,
        y,
        text: `${label} ${textAlign}\n${SAMPLE}`,
        fontFamily,
        fontSize: [16, 20, 24][column],
        textAlign,
        strokeColor: COLOURS[index % COLOURS.length],
      });
    });
    y += 122;
  });
  return define(
    name,
    "Text in every bundled font, in each alignment, on several lines, with letter pairs that kern and join",
    [sheet("A3", "landscape")],
    s,
  );
}

function textContainersScene() {
  const name = "text-containers";
  const s = new Shapes(name);
  const long = "Isolate, drain and tag the line before opening the strainer cover";
  BOXES.forEach((type, column) => {
    (["top", "middle", "bottom"] as const).forEach((verticalAlign, row) => {
      s.add(type, {
        x: 50 + column * 330,
        y: 50 + row * 200,
        width: 290,
        height: 170,
        roughness: row === 1 ? CLEAN : HAND,
        backgroundColor: row === 2 ? TINTS[column] : "transparent",
        fillStyle: "solid",
        label: {
          text: long,
          fontFamily: [FONTS.excalifont, FONTS.nunito, FONTS.cascadia][row],
          fontSize: [20, 18, 14][row],
          textAlign: (["left", "center", "right"] as const)[column],
          verticalAlign,
        },
      });
    });
  });
  // Rotated text, alone and in a rotated box.
  [0.35, -0.6, Math.PI / 2, Math.PI].forEach((angle, index) => {
    s.add("text", {
      x: 1080,
      y: 80 + index * 150,
      text: `Rotated ${index + 1}\nsecond line`,
      fontFamily: index % 2 === 0 ? FONTS.nunito : FONTS.excalifont,
      fontSize: 22,
      textAlign: (["left", "center", "right", "left"] as const)[index],
      angle,
    });
  });
  s.add("rectangle", {
    x: 1280,
    y: 120,
    width: 220,
    height: 110,
    angle: 0.5,
    roughness: CLEAN,
    label: { text: "Turned box with wrapped text inside", fontFamily: FONTS.nunito, fontSize: 18 },
  });
  s.add("ellipse", {
    x: 1280,
    y: 420,
    width: 220,
    height: 130,
    angle: -0.8,
    label: { text: "Turned ellipse", fontFamily: FONTS.virgil, fontSize: 20 },
  });
  return define(
    name,
    "Text wrapped in rectangles, diamonds and ellipses in every alignment, and rotated text",
    [sheet("A3", "landscape")],
    s,
  );
}

function opacityRotationScene() {
  const name = "opacity-rotation";
  const s = new Shapes(name);
  BOXES.forEach((type, column) => {
    [CLEAN, HAND].forEach((roughness, row) => {
      const x = 60 + column * 240;
      const y = 60 + row * 230;
      s.add(type, {
        x,
        y,
        width: 160,
        height: 110,
        roughness,
        backgroundColor: TINTS[column],
        fillStyle: row === 0 ? "solid" : "hachure",
        angle: 0.3 * (column + 1),
      });
      // A half-clear shape and a half-clear text over it: the order they are drawn in shows.
      s.add(type === "ellipse" ? "rectangle" : "ellipse", {
        x: x + 50,
        y: y + 40,
        width: 150,
        height: 110,
        roughness,
        backgroundColor: TINTS[(column + 1) % TINTS.length],
        fillStyle: "solid",
        opacity: 30 + column * 20,
        angle: -0.2 * (column + 1),
      });
      s.add("text", {
        x: x + 30,
        y: y + 60,
        text: `opacity ${40 + column * 20}`,
        fontFamily: row === 0 ? FONTS.nunito : FONTS.excalifont,
        fontSize: 24,
        opacity: 40 + column * 20,
        strokeColor: COLOURS[column + 1],
      });
    });
  });
  s.add("line", {
    x: 60,
    y: 560,
    points: [
      [0, 0],
      [300, 40],
      [620, -20],
    ],
    strokeWidth: 4,
    opacity: 50,
    angle: 0.1,
    strokeColor: COLOURS[2],
  });
  s.add("arrow", {
    x: 60,
    y: 640,
    points: [
      [0, 0],
      [600, 0],
    ],
    opacity: 40,
    roughness: CLEAN,
    endArrowhead: "triangle",
  });
  // Arrows with a label over a filled box: behind the label the box shows, not the arrow.
  // The half-clear one is the case the fidelity table draws as a picture.
  s.add("rectangle", {
    x: 700,
    y: 540,
    width: 330,
    height: 160,
    backgroundColor: TINTS[0],
    fillStyle: "solid",
    roughness: CLEAN,
  });
  s.add("arrow", {
    x: 720,
    y: 590,
    points: [
      [0, 0],
      [290, 0],
    ],
    roughness: CLEAN,
    strokeWidth: 4,
    label: { text: "solid", fontFamily: FONTS.nunito, fontSize: 16 },
  });
  s.add("arrow", {
    x: 720,
    y: 655,
    points: [
      [0, 0],
      [290, 0],
    ],
    roughness: HAND,
    strokeWidth: 4,
    opacity: 50,
    label: { text: "half clear", fontFamily: FONTS.nunito, fontSize: 16 },
  });
  return define(
    name,
    "Rotated and half-clear shapes, text and lines lying over each other, and labelled arrows over a filled box",
    [sheet("A4", "landscape")],
    s,
  );
}

const ICON = "golden-icon-png";
const PHOTO = "golden-photo-jpeg";
const VALVE = "golden-valve-svg";
const IMAGES: readonly SceneImage[] = [
  { id: ICON, mimeType: "image/png", source: "app-icon" },
  { id: PHOTO, mimeType: "image/jpeg", source: "generated-jpeg" },
  { id: VALVE, mimeType: "image/svg+xml", source: "valve-svg" },
];

const image = (fileId: string, props: Record<string, unknown>) => ({
  fileId,
  status: "saved",
  scale: [1, 1],
  crop: null,
  ...props,
});

function imagesScene() {
  const name = "images";
  const s = new Shapes(name);
  // As they are: a PNG with clear parts, a JPEG, an SVG.
  s.add("image", image(ICON, { x: 60, y: 60, width: 192, height: 192 }));
  s.add("image", image(PHOTO, { x: 300, y: 60, width: 320, height: 200 }));
  s.add("image", image(VALVE, { x: 670, y: 60, width: 240, height: 160 }));
  // Rotated, mirrored, half-clear, with rounded corners.
  s.add("image", image(ICON, { x: 80, y: 320, width: 150, height: 150, angle: 0.5 }));
  s.add("image", image(PHOTO, { x: 300, y: 320, width: 240, height: 150, scale: [-1, 1] }));
  s.add("image", image(PHOTO, { x: 590, y: 320, width: 240, height: 150, opacity: 50 }));
  s.add(
    "image",
    image(PHOTO, { x: 870, y: 320, width: 200, height: 150, roundness: ROUND, angle: -0.3 }),
  );
  // Cropped: the middle of the photograph, and a corner of the icon.
  s.add(
    "image",
    image(PHOTO, {
      x: 60,
      y: 540,
      width: 200,
      height: 120,
      crop: { x: 160, y: 100, width: 320, height: 192, naturalWidth: 640, naturalHeight: 400 },
    }),
  );
  s.add(
    "image",
    image(ICON, {
      x: 300,
      y: 540,
      width: 120,
      height: 120,
      angle: 0.4,
      crop: { x: 0, y: 0, width: 96, height: 96, naturalWidth: 192, naturalHeight: 192 },
    }),
  );
  s.add("image", image(VALVE, { x: 480, y: 540, width: 180, height: 120, angle: 0.25 }));
  // A shape over a picture and a picture over a shape.
  s.add("rectangle", {
    x: 720,
    y: 530,
    width: 160,
    height: 110,
    backgroundColor: TINTS[2],
    fillStyle: "solid",
    roughness: CLEAN,
  });
  s.add("image", image(ICON, { x: 800, y: 560, width: 110, height: 110 }));
  s.add("ellipse", { x: 870, y: 600, width: 120, height: 80, strokeColor: COLOURS[1] });
  return define(
    name,
    "Pictures: PNG, JPEG and SVG, cropped, rotated, mirrored, half-clear and with rounded corners",
    [sheet("A4", "landscape", { scale: 1.1 })],
    s,
    IMAGES,
  );
}

function freedrawScene() {
  const name = "freedraw";
  const s = new Shapes(name);
  const stroke = (length: number, wave: number, lift: number): number[][] =>
    Array.from({ length: 60 }, (_, step) => {
      const t = step / 59;
      return [
        Math.round(t * length * 100) / 100,
        Math.round((Math.sin(t * Math.PI * wave) * lift + t * 20) * 100) / 100,
      ];
    });
  [1, 2, 4].forEach((strokeWidth, row) => {
    [2, 5].forEach((wave, column) => {
      const points = stroke(380, wave, 30 + row * 8);
      s.add("freedraw", {
        x: 60 + column * 470,
        y: 90 + row * 130,
        points,
        pressures: [],
        simulatePressure: true,
        strokeWidth,
        strokeColor: COLOURS[(row + column) % COLOURS.length],
        width: 380,
        height: 80,
      });
    });
  });
  // A stroke with the pen's own pressure, and a dot.
  const pressed = stroke(380, 3, 40);
  s.add("freedraw", {
    x: 60,
    y: 500,
    points: pressed,
    pressures: pressed.map(
      (_, step) => Math.round((0.2 + 0.7 * Math.abs(Math.sin(step / 9))) * 100) / 100,
    ),
    simulatePressure: false,
    strokeWidth: 2,
    width: 380,
    height: 100,
  });
  s.add("freedraw", {
    x: 560,
    y: 520,
    points: [
      [0, 0],
      [0.5, 0.5],
    ],
    pressures: [],
    simulatePressure: true,
    strokeWidth: 4,
    width: 1,
    height: 1,
  });
  s.add("freedraw", {
    x: 620,
    y: 480,
    points: stroke(300, 4, 35),
    pressures: [],
    simulatePressure: true,
    strokeWidth: 2,
    opacity: 50,
    angle: 0.3,
    strokeColor: COLOURS[1],
    width: 300,
    height: 90,
  });
  return define(
    name,
    "Freehand strokes of every width, with and without pen pressure",
    [sheet("A4", "landscape")],
    s,
  );
}

function framesCrossingScene() {
  const name = "frames-crossing";
  const s = new Shapes(name);
  const page = sheet("A4", "landscape");
  // A frame of Excalidraw's own inside the sheet, with shapes in it.
  const frame = s.add("frame", { x: 80, y: 80, width: 420, height: 300, name: "Detail A" });
  s.add("rectangle", { x: 120, y: 130, width: 160, height: 90, frameId: frame, roughness: CLEAN });
  s.add("ellipse", { x: 300, y: 220, width: 150, height: 110, frameId: frame });
  s.add("text", {
    x: 130,
    y: 300,
    text: "Inside the frame",
    fontFamily: FONTS.nunito,
    frameId: frame,
  });
  // Things that reach across the sheet's edge and are cut off there.
  s.add("rectangle", {
    x: page.width - 140,
    y: 120,
    width: 260,
    height: 120,
    backgroundColor: TINTS[0],
    fillStyle: "cross-hatch",
  });
  s.add("text", {
    x: page.width - 190,
    y: 300,
    text: "This note runs off the right edge of the sheet",
    fontFamily: FONTS.nunito,
    fontSize: 24,
  });
  s.add("ellipse", { x: 560, y: -60, width: 200, height: 140, roughness: CLEAN, strokeWidth: 4 });
  s.add("arrow", {
    x: -80,
    y: 460,
    points: [
      [0, 0],
      [300, 40],
    ],
    endArrowhead: "triangle",
  });
  s.add("image", image(ICON, { x: page.width - 100, y: 420, width: 192, height: 192 }));
  s.add("text", {
    x: 300,
    y: -14,
    text: "Cut through by the top edge",
    fontFamily: FONTS.excalifont,
    fontSize: 28,
  });
  // Scratch beside the sheet, which does not print at all.
  s.add("rectangle", { x: page.width + 200, y: 100, width: 200, height: 100 });
  s.add("text", { x: page.width + 220, y: 240, text: "Scratch, not on the sheet" });
  return define(
    name,
    "A frame inside the sheet, things that cross the sheet's edge, and scratch beside it",
    [page],
    s,
    [IMAGES[0] as SceneImage],
  );
}

function sheetScaleScene() {
  const name = "sheet-scale";
  const s = new Shapes(name);
  const first = sheet("A4", "portrait", { scale: 2.5 });
  const second = sheet("Letter", "landscape", { scale: 1, x: first.width + 300 });
  const third = sheet("A2", "landscape", { scale: 1.6, y: first.height + 300 });
  [first, second, third].forEach((page, index) => {
    const unit = page.scale;
    s.add("rectangle", {
      x: page.x + 80 * unit,
      y: page.y + 80 * unit,
      width: 300 * unit,
      height: 180 * unit,
      roughness: index === 1 ? CLEAN : HAND,
      backgroundColor: TINTS[index],
      fillStyle: "hachure",
      strokeWidth: 2,
      label: { text: `Sheet scale ${page.scale}`, fontFamily: FONTS.nunito, fontSize: 20 * unit },
    });
    s.add("ellipse", {
      x: page.x + 420 * unit,
      y: page.y + 100 * unit,
      width: 180 * unit,
      height: 140 * unit,
      strokeWidth: 4,
    });
    s.add("arrow", {
      x: page.x + 90 * unit,
      y: page.y + 340 * unit,
      points: [
        [0, 0],
        [480 * unit, 30 * unit],
      ],
      label: { text: "to pump P-101", fontFamily: FONTS.excalifont, fontSize: 16 * unit },
    });
    s.add("text", {
      x: page.x + 90 * unit,
      y: page.y + 420 * unit,
      text: `Notes on sheet ${index + 1}\nfirst line of fitting details\nsecond line`,
      fontFamily: FONTS.nunito,
      fontSize: 18 * unit,
    });
  });
  return define(
    name,
    "Three sheets of different paper at sheet scales 2.5, 1 and 1.6: three pages",
    [first, second, third],
    s,
  );
}

function otherScriptsScene() {
  const name = "other-scripts";
  const s = new Shapes(name);
  const lines: readonly (readonly [number, string])[] = [
    [FONTS.nunito, "Ελληνικά: Αντλία ψύξης, θερμοκρασία 85 °C"],
    [FONTS.nunito, "Кириллица: насос охлаждения № 3"],
    [FONTS.nunito, "Tiếng Việt: bơm làm mát, áp suất"],
    [FONTS.excalifont, "Excalifont: Ελληνικά, Кириллица, Ærø, naïve façade"],
    [FONTS.excalifont, "冷却水泵 三号 流量"],
    [FONTS.nunito, "冷却水泵 in a font without these signs"],
    [FONTS.cascadia, "valve_open := (p > 2.5) && !alarm; // ok"],
    [FONTS.nunito, "Emoji: checked ✅ warning ⚠️ done 👍"],
    [FONTS.excalifont, "Mixed: Pump 泵 P-101 ✅"],
    [FONTS.liberation, "Symbols: Ø 25 ± 0.1 mm, 90°, µ, ≤ 3 × 10⁻³, ½"],
    [FONTS.nunito, "Arabic and Hebrew: مضخة التبريد / משאבת קירור"],
  ];
  lines.forEach(([fontFamily, text], row) => {
    s.add("text", { x: 60, y: 50 + row * 58, text, fontFamily, fontSize: 24 });
  });
  s.add("rectangle", {
    x: 60,
    y: 720,
    width: 320,
    height: 110,
    roughness: CLEAN,
    label: { text: "冷却水 ✅\nLine two", fontFamily: FONTS.excalifont, fontSize: 20 },
  });
  return define(
    name,
    "Greek, Cyrillic, Vietnamese, Chinese, Arabic, Hebrew, symbols and emoji, including text no bundled font can draw",
    [sheet("A4", "portrait", { scale: 1.3 })],
    s,
  );
}

/** A small drawing of the kind the app is for, which every title strip is shown on. */
function sketch(name: string): Shapes {
  const s = new Shapes(name);
  const tank = s.add("rectangle", {
    x: 120,
    y: 140,
    width: 200,
    height: 260,
    roundness: ROUND,
    backgroundColor: TINTS[1],
    fillStyle: "hachure",
    label: { text: "T-100\nBuffer tank", fontFamily: FONTS.nunito, fontSize: 20 },
  });
  const pump = s.add("ellipse", {
    x: 520,
    y: 300,
    width: 130,
    height: 130,
    roughness: CLEAN,
    label: { text: "P-101", fontFamily: FONTS.nunito, fontSize: 20 },
  });
  s.add("diamond", {
    x: 820,
    y: 150,
    width: 190,
    height: 150,
    backgroundColor: TINTS[3],
    fillStyle: "solid",
    label: { text: "Level\nhigh?", fontFamily: FONTS.excalifont, fontSize: 20 },
  });
  s.add("arrow", {
    x: 325,
    y: 365,
    points: [
      [0, 0],
      [190, 0],
    ],
    start: { id: tank },
    end: { id: pump },
    label: { text: "DN 50", fontFamily: FONTS.nunito, fontSize: 16 },
  });
  s.add("arrow", {
    x: 655,
    y: 365,
    points: [
      [0, 0],
      [260, 0],
      [260, -60],
    ],
    elbowed: true,
    roundness: null,
    roughness: CLEAN,
    endArrowhead: "triangle",
  });
  s.add("line", {
    x: 120,
    y: 460,
    points: [
      [0, 0],
      [200, 0],
    ],
    strokeStyle: "dashed",
    roughness: CLEAN,
    strokeWidth: 1,
  });
  s.add("text", { x: 180, y: 470, text: "1 200", fontFamily: FONTS.nunito, fontSize: 18 });
  s.add("text", {
    x: 120,
    y: 560,
    text: "Notes\n1. Flush the suction line before first start.\n2. Fit the strainer upstream of P-101.",
    fontFamily: FONTS.nunito,
    fontSize: 18,
  });
  return s;
}

function stripScene(strip: NonNullable<SceneDefinition["strip"]>) {
  const name = `title-strip-${strip}`;
  return {
    ...define(
      name,
      `A small engineering sketch on a sheet with the "${strip}" title strip`,
      [sheet("A4", "landscape", { scale: strip === "minimal" ? 1.5 : 1 })],
      sketch(name),
    ),
    strip,
  };
}

/**
 * A page of a PDF as the insert dialog makes it a picture (IN-5): a drawing made for this
 * repository, as a PDF, drawn by pdf.js at 300 DPI and encoded as PNG by the app's own code
 * (`makeCorpus.ts`, the first time it runs).
 */
const PDF_PAGE = "golden-pdf-page-png";
const PDF_PAGE_IMAGE: SceneImage = { id: PDF_PAGE, mimeType: "image/png", source: "pdf-page" };
/**
 * The page is Letter landscape, at 96 scene units to the inch. pdf.js puts the edges of a
 * picture on whole pixels, so the pictures of a page are placed with their edges on whole
 * pixels of the suite's pictures (1.5 px a scene unit): even numbers of scene units.
 */
const PDF_PAGE_SIZE = { width: 1056, height: 816 };

/** Mark-up, in red, over a page: a cloud of sorts, an arrow and a note. */
function markUp(s: Shapes, at: { x: number; y: number }, scale: number): void {
  const red = "#e03131";
  s.add("ellipse", {
    x: at.x,
    y: at.y,
    width: 220 * scale,
    height: 120 * scale,
    strokeColor: red,
    strokeWidth: 2,
    roughness: HAND,
  });
  s.add("arrow", {
    x: at.x + 230 * scale,
    y: at.y + 60 * scale,
    points: [
      [0, 0],
      [140 * scale, -70 * scale],
    ],
    strokeColor: red,
    endArrowhead: "triangle",
    roughness: CLEAN,
  });
  s.add("text", {
    x: at.x + 380 * scale,
    y: at.y - 40 * scale,
    text: "Move the valve\n300 mm east",
    strokeColor: red,
    fontFamily: FONTS.excalifont,
    fontSize: 20 * scale,
  });
}

function pdfReferenceScene() {
  const name = "pdf-reference-images";
  const s = new Shapes(name);
  // Two pictures of the page side by side, as "Reference image" inserts them (IN-2): ordinary
  // pictures, the second smaller, the same file twice.
  const scale = 0.5;
  s.add(
    "image",
    image(PDF_PAGE, {
      x: 60,
      y: 80,
      width: PDF_PAGE_SIZE.width * scale,
      height: PDF_PAGE_SIZE.height * scale,
    }),
  );
  s.add(
    "image",
    image(PDF_PAGE, {
      x: 60 + PDF_PAGE_SIZE.width * scale + 30,
      y: 80,
      width: PDF_PAGE_SIZE.width * scale * 0.5,
      height: PDF_PAGE_SIZE.height * scale * 0.5,
    }),
  );
  markUp(s, { x: 120, y: 520 }, 1);
  return define(
    name,
    "Pages of a PDF inserted as reference images, with mark-up beside them",
    [sheet("Tabloid", "landscape")],
    s,
    [PDF_PAGE_IMAGE],
  );
}

function pdfBackgroundScene() {
  const name = "pdf-sheet-background";
  const s = new Shapes(name);
  // Mark-up drawn on the page; the page itself and the stamp are the app's (IN-3, TTL-4).
  markUp(s, { x: 360, y: 180 }, 1);
  s.add("rectangle", {
    x: 140,
    y: 420,
    width: 260,
    height: 150,
    strokeColor: "#e03131",
    backgroundColor: "#ffc9c9",
    fillStyle: "hachure",
    roughness: HAND,
  });
  return define(
    name,
    "A PDF page as a sheet background, with mark-up drawn on it and the stamp",
    [sheet("Letter", "landscape", { fromPdf: { background: PDF_PAGE } })],
    s,
    [PDF_PAGE_IMAGE],
  );
}

/**
 * The four annotation tools (ANN-1) on a small drawing, as the tools make them: in the clean style
 * and the clean font, or afterwards restyled to the hand-drawn look and font, as any shape can be.
 */
function annotationsScene(style: "clean" | "hand-drawn") {
  const name = `annotations-${style}`;
  const s = new Shapes(name);
  const roughness = style === "clean" ? CLEAN : HAND;
  const fontFamily = style === "clean" ? FONTS.nunito : FONTS.excalifont;
  const tag = (kind: string, more: Record<string, unknown> = {}) => ({
    customData: { triya: { v: 1, kind, ...more } },
  });
  const look = { roughness, roundness: null, strokeWidth: 1 };

  // What is annotated: a vessel and a pump.
  s.add("rectangle", { x: 120, y: 200, width: 220, height: 300, roughness: CLEAN });
  s.add("ellipse", { x: 560, y: 360, width: 140, height: 140, roughness: CLEAN });
  s.add("line", {
    x: 340,
    y: 430,
    points: [
      [0, 0],
      [220, 0],
    ],
    roughness: CLEAN,
  });

  // Dimension lines: heads at both ends and the typed value bound as a label.
  const dimension = (x: number, y: number, dx: number, dy: number, value: string) =>
    s.add("arrow", {
      x,
      y,
      points: [
        [0, 0],
        [dx, dy],
      ],
      startArrowhead: "arrow",
      endArrowhead: "arrow",
      ...look,
      ...tag("dimension", { role: "line" }),
      label: { text: value, fontFamily, fontSize: 16, ...tag("dimension", { role: "label" }) },
    });
  dimension(120, 150, 220, 0, "1200");
  dimension(80, 200, 0, 300, "1 800");
  dimension(560, 540, 140, 0, "\u00d8 450");

  // Leaders: the head at the target, the note at the tail, grouped.
  const leader = (index: number, x: number, y: number, dx: number, dy: number, note: string) => {
    const group = `${name}-leader-${index}`;
    s.add("arrow", {
      x,
      y,
      points: [
        [0, 0],
        [dx, dy],
      ],
      startArrowhead: "arrow",
      endArrowhead: null,
      groupIds: [group],
      ...look,
      ...tag("leader", { role: "arrow" }),
    });
    s.add("text", {
      x: x + dx + 6,
      y: y + dy - 10,
      text: note,
      fontFamily,
      fontSize: 16,
      groupIds: [group],
      ...tag("leader", { role: "note" }),
    });
  };
  leader(1, 330, 260, 120, -90, "Nozzle N1, DN 80");
  leader(2, 690, 380, 110, -80, "Weld all round\nafter test");

  // A revision cloud round the pump.
  const cloud = cloudOutline(
    { x: 520, y: 330, width: 240, height: 250 },
    REVCLOUD_SCALLOP_UNITS,
    REVCLOUD_SCALLOP_UNITS * REVCLOUD_BULGE_SHARE,
  );
  s.add("line", {
    x: cloud.x,
    y: cloud.y,
    points: cloud.points.map(([x, y]) => [x, y]),
    ...look,
    strokeWidth: 2,
    strokeColor: COLOURS[1],
    ...tag("revcloud"),
  });

  // Numbered balloons.
  [1, 2, 3].forEach((n, index) => {
    s.add("ellipse", {
      x: 900 + index * 70,
      y: 200 + index * 60,
      width: 40,
      height: 40,
      ...look,
      ...tag("balloon", { n }),
      label: { text: String(n), fontFamily, fontSize: 16, ...tag("balloon", { role: "number" }) },
    });
  });

  return define(
    name,
    style === "clean"
      ? "The annotation tools as they draw: dimension lines, leaders with notes, a revision cloud and numbered balloons"
      : "The same annotations restyled to the hand-drawn look and font",
    [sheet("A4", "landscape")],
    s,
  );
}

/** The bundled starter library (LIB-1), every item placed on one sheet, three to a row. */
function libraryStarterScene(): SceneDefinition {
  const skeletons = STARTER_ITEMS.flatMap((item, index) =>
    item.shapes(
      `library-starter-${index + 1}`,
      190 + (index % 3) * 370,
      170 + Math.floor(index / 3) * 230,
    ),
  );
  return {
    name: "library-starter",
    covers: "The nine starter library items placed on a sheet, as the library panel places them",
    sheets: [sheet("A4", "landscape")],
    skeletons,
  };
}

function define(
  name: string,
  covers: string,
  sheets: readonly SceneSheet[],
  shapes: Shapes,
  images?: readonly SceneImage[],
): SceneDefinition {
  return { name, covers, sheets, skeletons: shapes.list, ...(images ? { images } : {}) };
}

/** Every scene of the corpus. A scene is never taken out without a DECISIONS.md entry. */
export const SCENES: readonly SceneDefinition[] = [
  shapesScene(
    "shapes-clean",
    [CLEAN],
    "Rectangles, diamonds and ellipses in the clean style: sharp and rounded, three stroke widths, three stroke styles",
  ),
  shapesScene("shapes-hand-drawn", [HAND, CARTOON], "The same shapes in the two hand-drawn styles"),
  fillsScene("fills-clean", CLEAN, "Every fill style in the clean style, and a filled closed line"),
  fillsScene("fills-hand-drawn", HAND, "Every fill style in the hand-drawn style"),
  linesScene(),
  arrowsScene(),
  elbowScene(),
  textFontsScene(),
  textContainersScene(),
  opacityRotationScene(),
  imagesScene(),
  freedrawScene(),
  framesCrossingScene(),
  sheetScaleScene(),
  otherScriptsScene(),
  stripScene("none"),
  stripScene("minimal"),
  stripScene("minimal-with-revisions"),
  pdfReferenceScene(),
  pdfBackgroundScene(),
  annotationsScene("clean"),
  annotationsScene("hand-drawn"),
  libraryStarterScene(),
];
