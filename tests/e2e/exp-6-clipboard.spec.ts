import { readFileSync } from "node:fs";
import {
  andWaitForSave,
  drawShape,
  elementTypes,
  elementValues,
  openEditor,
  pasteText,
  waitForCanvas,
} from "./canvas.ts";
import { expect, test } from "./fixtures.ts";

// What Excalidraw puts on the clipboard when shapes are copied. Made for this repository: see
// tests/fixtures/README.md.
const CLIPBOARD = readFileSync(
  new URL("../fixtures/clipboard-shapes.json", import.meta.url),
  "utf8",
);

test.describe("EXP-6: shapes copied in Excalidraw paste into the canvas", () => {
  test("Excalidraw clipboard JSON pastes as elements, not as text", async ({ page }) => {
    await openEditor(page);
    await andWaitForSave(page, () => drawShape(page, "diamond"));

    await andWaitForSave(page, () => pasteText(page, CLIPBOARD));
    expect(await elementTypes(page)).toEqual(["diamond", "rectangle", "ellipse", "arrow", "text"]);
    expect(await elementValues(page, "text")).toContain("Pump room, strainer upstream");

    // The pasted shapes get ids of their own, so pasting twice gives two sets.
    const pastedIds = (await elementValues(page, "id")).slice(1);
    const copied = (JSON.parse(CLIPBOARD) as { elements: { id: string }[] }).elements;
    for (const element of copied) expect(pastedIds).not.toContain(element.id);

    // They are part of the board like anything drawn on it.
    await page.reload();
    await waitForCanvas(page);
    expect(await elementTypes(page)).toEqual(["diamond", "rectangle", "ellipse", "arrow", "text"]);
  });

  test("ordinary text that is pasted becomes a text element", async ({ page }) => {
    await openEditor(page);
    await andWaitForSave(page, () => pasteText(page, "DN150 PN16"));
    expect(await elementTypes(page)).toEqual(["text"]);
    expect(await elementValues(page, "text")).toEqual(["DN150 PN16"]);
  });
});
