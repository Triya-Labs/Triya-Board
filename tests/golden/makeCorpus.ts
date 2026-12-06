/**
 * Writes the PDF fidelity corpus: one plain `.excalidraw` file in `corpus/` for each scene in
 * `scenes.ts`. Run by hand after changing a scene: `npm run golden:corpus`.
 *
 * The shapes are laid out by Excalidraw itself (its conversion of bare shapes, which measures
 * text in the real fonts), in a browser, on the app's own development server. Everything that
 * Excalidraw would pick at random (ids, seeds) is then fixed, so the same scene always gives the
 * same file and the hand-drawn strokes stay where they are.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { jsPDF } from "jspdf";
import { createServer } from "vite";
import type { SceneDefinition, SceneImage, Skeleton } from "./scenes.ts";
import { SCENES } from "./scenes.ts";

const here = new URL("./", import.meta.url);
const corpusDir = new URL("corpus/", here);
const photoFile = new URL("images/photo.jpg", here);
const valveFile = new URL("images/valve.svg", here);
const pdfPageFile = new URL("images/pdf-page.png", here);
const iconFile = new URL("../../public/icons/icon-192.png", here);

interface Element extends Record<string, unknown> {
  id: string;
  type: string;
}

/** A small repeatable generator of whole numbers, for seeds. */
function numbers(start: number): () => number {
  let state = start >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return (state % 2_000_000_000) + 1;
  };
}

function hashOf(text: string): number {
  let hash = 2166136261;
  for (const character of text) hash = Math.imul(hash ^ (character.codePointAt(0) ?? 0), 16777619);
  return hash >>> 0;
}

/** What every Excalidraw element carries, for the frames this script writes itself. */
function frameElement(id: string, props: Record<string, unknown>): Element {
  return {
    id,
    type: "frame",
    angle: 0,
    strokeColor: "#bbb",
    backgroundColor: "transparent",
    fillStyle: "solid",
    strokeWidth: 2,
    strokeStyle: "solid",
    roughness: 0,
    opacity: 100,
    groupIds: [],
    frameId: null,
    roundness: null,
    seed: 1,
    version: 1,
    versionNonce: 1,
    isDeleted: false,
    boundElements: null,
    updated: 1,
    link: null,
    locked: false,
    ...props,
  };
}

function textsOf(skeletons: readonly Skeleton[]): { fontFamily: number; text: string }[] {
  const texts: { fontFamily: number; text: string }[] = [];
  for (const skeleton of skeletons) {
    const label = skeleton.label as { text?: string; fontFamily?: number } | undefined;
    if (skeleton.type === "text" && typeof skeleton.text === "string") {
      texts.push({
        fontFamily: (skeleton.fontFamily as number | undefined) ?? 5,
        text: skeleton.text,
      });
    } else if (label?.text) {
      texts.push({ fontFamily: label.fontFamily ?? 5, text: label.text });
    }
  }
  return texts;
}

/**
 * The PDF whose page the PDF insert scenes show: a small process sketch with a title block, made
 * here with jsPDF, Letter landscape. Strong lines and large text, as a drawing someone would mark
 * up. Letter, because its size in pixels is whole at the suite's 2 px per point: pdf.js puts
 * the edges of a picture on whole pixels, which the canvas does not (TESTING.md, "PDF fidelity").
 */
function corpusPdf(): string {
  const doc = new jsPDF({ unit: "pt", format: "letter", orientation: "landscape" });
  const width = doc.internal.pageSize.getWidth();
  const height = doc.internal.pageSize.getHeight();
  doc.setDrawColor(20, 20, 20);
  doc.setLineWidth(2);
  doc.rect(24, 24, width - 48, height - 48);
  // Title block.
  doc.setLineWidth(1.5);
  doc.rect(width - 300, height - 104, 276, 80);
  doc.line(width - 300, height - 64, width - 24, height - 64);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.text("COOLING WATER LOOP", width - 290, height - 78);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(12);
  doc.text("DWG CW-100   REV 3", width - 290, height - 40);
  // A tank, a pump and the pipes between them.
  doc.setLineWidth(3);
  doc.rect(90, 120, 120, 200);
  doc.circle(400, 300, 40);
  doc.line(210, 300, 360, 300);
  doc.line(440, 300, 620, 300);
  doc.line(620, 300, 620, 140);
  doc.line(620, 140, 210, 140);
  // A valve on the return line.
  doc.setLineWidth(2);
  doc.triangle(500, 128, 500, 152, 524, 140, "S");
  doc.triangle(548, 128, 548, 152, 524, 140, "S");
  doc.setFontSize(14);
  doc.text("T-1", 130, 230);
  doc.text("P-101", 380, 360);
  doc.text("V-201", 505, 118);
  return Buffer.from(doc.output("arraybuffer")).toString("base64");
}

function dataUrl(image: SceneImage): string {
  const file =
    image.source === "app-icon"
      ? iconFile
      : image.source === "valve-svg"
        ? valveFile
        : image.source === "pdf-page"
          ? pdfPageFile
          : photoFile;
  return `data:${image.mimeType};base64,${readFileSync(file).toString("base64")}`;
}

function finish(scene: SceneDefinition, laidOut: Element[]): string {
  // Excalidraw gave the labels it made ids of its own. They get lasting ones here.
  const own = new Set(scene.skeletons.map((skeleton) => skeleton.id));
  const renamed = new Map<string, string>();
  let made = 0;
  for (const element of laidOut) {
    if (own.has(element.id)) continue;
    made += 1;
    renamed.set(element.id, `${scene.name}-label-${made}`);
  }
  let json = JSON.stringify(laidOut);
  for (const [from, to] of renamed)
    json = json.replaceAll(JSON.stringify(from), JSON.stringify(to));
  const elements = JSON.parse(json) as Element[];

  const next = numbers(hashOf(scene.name));
  for (const element of elements) {
    element.seed = next();
    element.versionNonce = next();
    element.version = 1;
    element.updated = 1;
  }

  // An elbow arrow keeps the corners it was given: the conversion nudges them.
  for (const skeleton of scene.skeletons) {
    if (skeleton.elbowed !== true) continue;
    const arrow = elements.find((element) => element.id === skeleton.id);
    if (arrow) Object.assign(arrow, { x: skeleton.x, y: skeleton.y, points: skeleton.points });
  }

  // A line's box is the box of its points.
  for (const element of elements) {
    const points = element.points as number[][] | undefined;
    if (!points || element.type === "freedraw") continue;
    const xs = points.map((point) => point[0] ?? 0);
    const ys = points.map((point) => point[1] ?? 0);
    element.width = Math.max(...xs) - Math.min(...xs);
    element.height = Math.max(...ys) - Math.min(...ys);
  }

  // A label is drawn straight after the shape it belongs to, as Excalidraw orders them.
  const labels = elements.filter((element) => typeof element.containerId === "string");
  const ordered: Element[] = [];
  for (const element of elements) {
    if (labels.includes(element)) continue;
    ordered.push(element, ...labels.filter((label) => label.containerId === element.id));
  }
  // Frames are drawn above what is in them.
  const frames = scene.skeletons.filter((skeleton) => skeleton.type === "frame");
  for (const frame of frames) {
    const { type: _type, id, ...props } = frame;
    const lastChild = ordered.findLastIndex((element) => element.frameId === id);
    ordered.splice(lastChild + 1, 0, frameElement(id, props));
  }
  scene.sheets.forEach((sheet, index) => {
    const sheetId = `${scene.name}-sheet-${index + 1}`;
    const points = (units: number) => (units * 72) / 96;
    if (sheet.fromPdf) {
      // The page's picture, locked, under everything else (IN-3).
      ordered.unshift({
        ...frameElement(`${sheetId}-background`, {
          x: sheet.x,
          y: sheet.y,
          width: sheet.width,
          height: sheet.height,
          frameId: sheetId,
          locked: true,
          customData: { triya: { v: 1, kind: "sheetBackground", sheetId } },
        }),
        type: "image",
        fileId: sheet.fromPdf.background,
        status: "saved",
        scale: [1, 1],
        crop: null,
      });
    }
    ordered.push(
      frameElement(sheetId, {
        x: sheet.x,
        y: sheet.y,
        width: sheet.width,
        height: sheet.height,
        name: `Sheet ${index + 1} — ${sheet.size} ${sheet.orientation}`,
        customData: {
          triya: {
            v: 1,
            kind: "sheet",
            size: sheet.size,
            orientation: sheet.orientation,
            order: index + 1,
            ...(sheet.fromPdf
              ? {
                  paper: { widthPt: points(sheet.width), heightPt: points(sheet.height) },
                  source: "pdf",
                }
              : {}),
          },
        },
      }),
    );
  });
  // Their place in the drawing order is the place in the file.
  for (const element of ordered) delete element.index;

  const files = Object.fromEntries(
    (scene.images ?? []).map((image) => [
      image.id,
      { id: image.id, mimeType: image.mimeType, dataURL: dataUrl(image), created: 1 },
    ]),
  );
  return `${JSON.stringify(
    {
      type: "excalidraw",
      version: 2,
      source: "https://triya-board.test/golden",
      elements: ordered,
      appState: { viewBackgroundColor: "#ffffff", gridSize: null },
      files,
    },
    null,
    1,
  )}\n`;
}

// The fonts Excalidraw measures text in are served from the app's own origin.
execFileSync(
  process.execPath,
  [fileURLToPath(new URL("../../scripts/copy-excalidraw-assets.ts", here))],
  {
    stdio: "inherit",
  },
);

const server = await createServer({
  root: fileURLToPath(new URL("../../", here)),
  server: { port: 5199, strictPort: true },
  logLevel: "error",
});
await server.listen();
const browser = await chromium.launch(
  process.env.PW_CHROMIUM_EXECUTABLE ? { executablePath: process.env.PW_CHROMIUM_EXECUTABLE } : {},
);
try {
  const page = await browser.newPage();
  await page.goto("http://localhost:5199/");
  await page.locator("canvas.excalidraw__canvas.interactive").waitFor();
  type Browser = typeof import("./corpusBrowser.ts");
  const module = "/tests/golden/corpusBrowser.ts";

  if (!existsSync(photoFile)) {
    const photo = await page.evaluate(
      async (path) => ((await import(path)) as Browser).drawPhoto(),
      module,
    );
    writeFileSync(photoFile, Buffer.from(photo.slice(photo.indexOf(",") + 1), "base64"));
    console.log("Made images/photo.jpg");
  }

  if (!existsSync(pdfPageFile)) {
    const picture = await page.evaluate(
      async ({ path, pdf }) => ((await import(path)) as Browser).drawPdfPage(pdf),
      { path: module, pdf: corpusPdf() },
    );
    writeFileSync(pdfPageFile, Buffer.from(picture.slice(picture.indexOf(",") + 1), "base64"));
    console.log("Made images/pdf-page.png");
  }

  rmSync(corpusDir, { recursive: true, force: true });
  mkdirSync(corpusDir, { recursive: true });
  for (const scene of SCENES) {
    const shapes = scene.skeletons.filter((skeleton) => skeleton.type !== "frame");
    const laidOut = (await page.evaluate(
      async ({ path, skeletons, texts }) =>
        ((await import(path)) as Browser).layOut(skeletons, texts),
      { path: module, skeletons: shapes, texts: textsOf(shapes) },
    )) as Element[];
    writeFileSync(new URL(`${scene.name}.excalidraw`, corpusDir), finish(scene, laidOut));
    console.log(`${scene.name}: ${laidOut.length} shapes, ${scene.sheets.length} sheet(s)`);
  }
} finally {
  await browser.close();
  await server.close();
}
