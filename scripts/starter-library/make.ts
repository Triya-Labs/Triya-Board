/**
 * Writes the bundled starter library (LIB-1), `src/features/library/starter.excalidrawlib`, from
 * the items in `items.ts`. Run by hand after changing an item: `npm run library:starter`.
 *
 * As for the PDF fidelity corpus (tests/golden/makeCorpus.ts), the shapes are laid out by
 * Excalidraw itself in a browser, on the app's own development server, and everything it would
 * pick at random (ids of labels, seeds) is then fixed, so the same items always give the same
 * file.
 */
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { createServer } from "vite";
import type { StarterItem } from "./items.ts";
import { STARTER_ITEMS } from "./items.ts";

const here = new URL("./", import.meta.url);
const target = new URL("../../src/features/library/starter.excalidrawlib", here);
/** The date the starter items carry as "created". */
const CREATED = Date.UTC(2026, 11, 7);

type Element = Record<string, unknown> & { id: string; type: string };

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

/** Fixes what Excalidraw chose at random and puts labels after their shapes. */
function finishStarterShapes(prefix: string, own: readonly string[], laidOut: Element[]) {
  const renamed = new Map<string, string>();
  let made = 0;
  for (const element of laidOut) {
    if (own.includes(element.id)) continue;
    made += 1;
    renamed.set(element.id, `${prefix}-label-${made}`);
  }
  let json = JSON.stringify(laidOut);
  for (const [from, to] of renamed)
    json = json.replaceAll(JSON.stringify(from), JSON.stringify(to));
  const elements = JSON.parse(json) as Element[];
  const next = numbers(hashOf(prefix));
  for (const element of elements) {
    element.seed = next();
    element.versionNonce = next();
    element.version = 1;
    element.updated = 1;
    delete element.index;
  }
  for (const element of elements) {
    const points = element.points as number[][] | undefined;
    if (!points || element.type === "freedraw") continue;
    const xs = points.map((point) => point[0] ?? 0);
    const ys = points.map((point) => point[1] ?? 0);
    element.width = Math.max(...xs) - Math.min(...xs);
    element.height = Math.max(...ys) - Math.min(...ys);
  }
  const labels = elements.filter((element) => typeof element.containerId === "string");
  const ordered: Element[] = [];
  for (const element of elements) {
    if (labels.includes(element)) continue;
    // A label is drawn straight after its shape and is in the shape's group.
    const own = labels.filter((label) => label.containerId === element.id);
    for (const label of own) {
      label.groupIds = element.groupIds;
      label.roughness = element.roughness;
    }
    ordered.push(element, ...own);
  }
  return ordered;
}

/** The texts whose fonts must be there before Excalidraw measures them. */
function textsOf(item: StarterItem) {
  return item.shapes("x", 0, 0).flatMap((shape) => {
    const label = shape.label as { text?: string; fontFamily?: number } | undefined;
    if (shape.type === "text" && typeof shape.text === "string") {
      return [{ fontFamily: (shape.fontFamily as number | undefined) ?? 6, text: shape.text }];
    }
    return label?.text ? [{ fontFamily: label.fontFamily ?? 6, text: label.text }] : [];
  });
}

execFileSync(process.execPath, [fileURLToPath(new URL("../copy-excalidraw-assets.ts", here))], {
  stdio: "inherit",
});

const server = await createServer({
  root: fileURLToPath(new URL("../../", here)),
  server: { port: 5198, strictPort: true },
  logLevel: "error",
});
await server.listen();
const browser = await chromium.launch(
  process.env.PW_CHROMIUM_EXECUTABLE ? { executablePath: process.env.PW_CHROMIUM_EXECUTABLE } : {},
);
try {
  const page = await browser.newPage();
  await page.goto("http://localhost:5198/");
  await page.locator("canvas.excalidraw__canvas.interactive").waitFor();
  type Browser = typeof import("../../tests/golden/corpusBrowser.ts");
  const module = "/tests/golden/corpusBrowser.ts";

  const libraryItems = [];
  for (const item of STARTER_ITEMS) {
    const prefix = item.id.replace("triya-starter-", "starter-");
    const skeletons = item.shapes(prefix, 0, 0);
    const laidOut = (await page.evaluate(
      async ({ path, shapes, texts }) => ((await import(path)) as Browser).layOut(shapes, texts),
      { path: module, shapes: skeletons, texts: textsOf(item) },
    )) as Element[];
    const elements = finishStarterShapes(
      prefix,
      skeletons.map((shape) => shape.id),
      laidOut,
    );
    libraryItems.push({
      id: item.id,
      status: "published",
      created: CREATED,
      name: item.name,
      elements,
    });
    console.log(`${item.name}: ${elements.length} shapes`);
  }
  writeFileSync(
    target,
    `${JSON.stringify(
      {
        type: "excalidrawlib",
        version: 2,
        source: "https://triya-board.openengtools.com",
        libraryItems,
      },
      null,
      1,
    )}\n`,
  );
  console.log(`Wrote ${fileURLToPath(target)}`);
} finally {
  await browser.close();
  await server.close();
}
