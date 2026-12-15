import { mkdirSync, writeFileSync } from "node:fs";
import type { Locator, Page } from "@playwright/test";

/**
 * Helpers for the help page's pictures (HELP-4): screenshots of the real app, saved as WebP in
 * help/images/ by `npm run help:shots`. They are made for this repository, by the code in
 * shots.spec.ts, from scenes it draws itself.
 */

const IMAGES = new URL("../../help/images/", import.meta.url);

/** WebP quality: text in the pictures stays crisp at this level. */
const QUALITY = 0.9;

export interface Area {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * Turns PNG bytes into WebP in a blank page of the same browser: the browser's own encoder, so
 * no image library is needed. Chromium encodes WebP; that is why the pictures are made there.
 */
async function toWebp(page: Page, png: Buffer): Promise<Buffer> {
  const blank = await page.context().newPage();
  try {
    const encoded = await blank.evaluate(
      async ({ data, quality }) => {
        const image = new Image();
        image.src = `data:image/png;base64,${data}`;
        await image.decode();
        const canvas = document.createElement("canvas");
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        const context = canvas.getContext("2d");
        if (!context) throw new Error("No 2D context");
        context.drawImage(image, 0, 0);
        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, "image/webp", quality),
        );
        if (blob?.type !== "image/webp") throw new Error("This browser has no WebP");
        const bytes = new Uint8Array(await blob.arrayBuffer());
        let text = "";
        for (const byte of bytes) text += String.fromCharCode(byte);
        return btoa(text);
      },
      { data: png.toString("base64"), quality: QUALITY },
    );
    return Buffer.from(encoded, "base64");
  } finally {
    await blank.close();
  }
}

/** A box around one or more parts of the page, with a margin, kept inside the window. */
export async function around(page: Page, parts: readonly Locator[], margin = 16): Promise<Area> {
  const boxes = [];
  for (const part of parts) {
    const box = await part.boundingBox();
    if (!box) throw new Error("A part of the picture is not on screen");
    boxes.push(box);
  }
  const view = page.viewportSize() ?? { width: 1280, height: 800 };
  const left = Math.max(0, Math.min(...boxes.map((box) => box.x)) - margin);
  const top = Math.max(0, Math.min(...boxes.map((box) => box.y)) - margin);
  const right = Math.min(view.width, Math.max(...boxes.map((box) => box.x + box.width)) + margin);
  const bottom = Math.min(
    view.height,
    Math.max(...boxes.map((box) => box.y + box.height)) + margin,
  );
  return {
    x: Math.round(left),
    y: Math.round(top),
    width: Math.round(right - left),
    height: Math.round(bottom - top),
  };
}

/** Closes every toast on screen, so none covers what a picture shows. */
export async function clearToasts(page: Page): Promise<void> {
  const dismiss = page.getByTestId("notice-dismiss");
  while ((await dismiss.count()) > 0) {
    await dismiss.first().click();
    await page.waitForTimeout(250);
  }
}

/**
 * The screen box of shapes on the canvas, by id, with a margin: where they are in the scene,
 * through the view's scroll and zoom.
 */
export async function shapesArea(page: Page, ids: readonly string[], margin = 24): Promise<Area> {
  return page.evaluate(
    ({ wanted, margin: room }) => {
      const canvas = window.__triyaCanvas;
      if (!canvas) throw new Error("The canvas test hook is missing");
      const state = canvas.getAppState();
      const zoom = state.zoom.value;
      const shapes = canvas.getElements().filter((element) => wanted.includes(element.id));
      if (shapes.length === 0) throw new Error("None of the shapes is on the canvas");
      const left = Math.min(...shapes.map((shape) => shape.x));
      const top = Math.min(...shapes.map((shape) => shape.y));
      const right = Math.max(...shapes.map((shape) => shape.x + shape.width));
      const bottom = Math.max(...shapes.map((shape) => shape.y + shape.height));
      const x = (left + state.scrollX) * zoom + state.offsetLeft - room;
      const y = (top + state.scrollY) * zoom + state.offsetTop - room;
      return {
        x: Math.max(0, Math.round(x)),
        y: Math.max(0, Math.round(y)),
        width: Math.round((right - left) * zoom + 2 * room),
        height: Math.round((bottom - top) * zoom + 2 * room),
      };
    },
    { wanted: [...ids], margin },
  );
}

/** Saves the window, or an area of it, as help/images/<name>.webp. */
export async function picture(page: Page, name: string, area?: Area): Promise<void> {
  // Let transitions and the caret settle; pictures are taken of a still screen.
  await page.waitForTimeout(400);
  const png = await page.screenshot({ clip: area, animations: "disabled", caret: "hide" });
  mkdirSync(IMAGES, { recursive: true });
  writeFileSync(new URL(`${name}.webp`, IMAGES), await toWebp(page, png));
}

export interface Marker {
  readonly n: number;
  readonly at: Locator;
  /** Where on the part the number goes. Default: its top-left corner. */
  readonly corner?:
    | "top-left"
    | "top"
    | "top-right"
    | "bottom-left"
    | "bottom"
    | "bottom-right"
    | "left"
    | "right"
    | "centre";
}

/**
 * Puts numbered marks over parts of the screen, for a picture whose caption names each part by
 * its number. They are plain elements added to the page for the picture, then removed.
 */
export async function withMarkers(
  page: Page,
  markers: readonly Marker[],
  action: () => Promise<void>,
): Promise<void> {
  const placed: { n: number; x: number; y: number }[] = [];
  for (const marker of markers) {
    const box = await marker.at.boundingBox();
    if (!box) throw new Error(`Marker ${marker.n}: its part is not on screen`);
    const corner = marker.corner ?? "top-left";
    const x = corner.endsWith("left")
      ? box.x
      : corner.endsWith("right")
        ? box.x + box.width
        : box.x + box.width / 2;
    const y = corner.startsWith("top")
      ? box.y
      : corner.startsWith("bottom")
        ? box.y + box.height
        : box.y + box.height / 2;
    placed.push({ n: marker.n, x, y });
  }
  await page.evaluate((marks) => {
    for (const mark of marks) {
      const badge = document.createElement("div");
      badge.className = "triya-help-marker";
      badge.textContent = String(mark.n);
      Object.assign(badge.style, {
        position: "fixed",
        left: `${Math.max(2, mark.x - 13)}px`,
        top: `${Math.max(2, mark.y - 13)}px`,
        width: "26px",
        height: "26px",
        borderRadius: "13px",
        background: "#d6336c",
        color: "#ffffff",
        font: "700 14px/26px Assistant, system-ui, sans-serif",
        textAlign: "center",
        boxShadow: "0 0 0 2px #ffffff, 0 2px 6px rgb(0 0 0 / 35%)",
        zIndex: "99999",
        pointerEvents: "none",
      });
      document.body.append(badge);
    }
  }, placed);
  try {
    await action();
  } finally {
    await page.evaluate(() => {
      for (const badge of document.querySelectorAll(".triya-help-marker")) badge.remove();
    });
  }
}
