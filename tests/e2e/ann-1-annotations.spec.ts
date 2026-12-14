import type { Page } from "@playwright/test";
import type { Drawn } from "./annotations.ts";
import {
  annotations,
  balloonNumbers,
  balloons,
  clickNothing,
  drawn,
  drawWithTool,
  fromCentre,
  inkAround,
  kindOf,
  pickTool,
  placeBalloon,
  touchDrag,
  typeLabel,
} from "./annotations.ts";
import { andWaitForSave, interactiveCanvas, openEditor } from "./canvas.ts";
import { expect, press, test } from "./fixtures.ts";
import { storedRows } from "./home.ts";
import { clickInDrawing, dragInDrawing, undo } from "./sheets.ts";
import { minTarget } from "./touchAudit.ts";

/** The scallops of a cloud: the corners of its outline, where one arc meets the next. */
function scallopCount(cloud: Drawn): number {
  // Every scallop is drawn with eight points; the outline is closed on its first point.
  return ((cloud.points?.length ?? 1) - 1) / 8;
}

function scallopLength(cloud: Drawn): number {
  const perimeter = 2 * (cloud.width + cloud.height);
  return perimeter / scallopCount(cloud);
}

test.describe("ANN-1: the annotation tools", () => {
  test("a dimension line has arrowheads at both ends and the typed value as a label bound to it, which moves with it", async ({
    page,
  }) => {
    await openEditor(page);
    const from = await fromCentre(page, -150, 0);
    const to = await fromCentre(page, 150, 0);
    await drawWithTool(page, "dimension", from, to);
    // The label opens for typing at once; nothing is measured, the value is what is typed.
    await typeLabel(page, "1200");

    const [arrow, label] = await annotations(page, "dimension");
    expect(arrow?.type).toBe("arrow");
    expect(arrow?.startArrowhead).toBe("arrow");
    expect(arrow?.endArrowhead).toBe("arrow");
    expect(label?.type).toBe("text");
    expect(label?.text).toBe("1200");
    expect(label?.containerId).toBe(arrow?.id);
    expect(arrow?.boundElements).toEqual([{ type: "text", id: label?.id }]);
    // The clean style and font, whatever the board is drawn in (ANN-1 styling).
    expect(arrow?.roughness).toBe(0);
    expect(label?.fontFamily).toBe(6);
    // After one use the tool goes back to selecting.
    await expect(page.getByTestId("annotation-tool-dimension")).toHaveAttribute(
      "aria-pressed",
      "false",
    );

    // Moving the arrow takes the label with it: it stays bound, and is drawn on the middle of
    // the arrow in its new place.
    if (!arrow || !label) throw new Error("The dimension was not drawn");
    const middle = { x: arrow.x + arrow.width / 2, y: arrow.y };
    // The label's digits are drawn over the middle of the line, which is cut open for them.
    expect(await inkAround(page, { x: middle.x, y: middle.y - 4 })).toBeGreaterThan(0.05);
    await clickNothing(page);
    const hold = { x: arrow.x + arrow.width * 0.15, y: arrow.y };
    await dragInDrawing(page, hold, { x: hold.x + 120, y: hold.y + 80 });
    await expect
      .poll(async () => (await annotations(page, "dimension"))[0]?.x ?? 0)
      .toBeGreaterThan(arrow.x + 100);
    const [movedArrow, movedLabel] = await annotations(page, "dimension");
    expect(movedLabel?.containerId).toBe(movedArrow?.id);
    expect(movedArrow?.boundElements).toContainEqual({ type: "text", id: label.id });
    const moved = { x: middle.x + 120, y: middle.y + 80 };
    await expect.poll(() => inkAround(page, { x: moved.x, y: moved.y - 4 })).toBeGreaterThan(0.05);
    expect(await inkAround(page, { x: middle.x, y: middle.y - 4 })).toBe(0);
  });

  test("a leader points at its target and keeps its note at the tail, grouped, and the two move together", async ({
    page,
  }) => {
    await openEditor(page);
    const target = await fromCentre(page, -120, 80);
    const tail = await fromCentre(page, 60, -40);
    await drawWithTool(page, "leader", target, tail);
    await typeLabel(page, "Weld all round");

    const [arrow, note] = await annotations(page, "leader");
    if (!arrow || !note) throw new Error("The leader was not drawn");
    expect(arrow.type).toBe("arrow");
    expect(arrow.startArrowhead).toBe("arrow");
    expect(arrow.endArrowhead).toBeNull();
    expect(arrow.x).toBeCloseTo(target.x, 0);
    expect(arrow.y).toBeCloseTo(target.y, 0);
    expect(note.type).toBe("text");
    expect(note.text).toBe("Weld all round");
    expect(note.containerId ?? null).toBeNull();
    expect(note.groupIds).toEqual(arrow.groupIds);
    expect(arrow.groupIds).toHaveLength(1);
    // The note starts just beyond the tail.
    expect(note.x).toBeGreaterThan(tail.x);
    expect(note.x).toBeLessThan(tail.x + 20);

    // Dragging the arrow moves the whole group.
    await clickNothing(page);
    const hold = {
      x: target.x + (tail.x - target.x) * 0.5,
      y: target.y + (tail.y - target.y) * 0.5,
    };
    await dragInDrawing(page, hold, { x: hold.x + 100, y: hold.y + 60 });
    await expect
      .poll(async () => (await annotations(page, "leader"))[0]?.x ?? 0)
      .toBeGreaterThan(arrow.x + 80);
    const [movedArrow, movedNote] = await annotations(page, "leader");
    expect((movedNote?.x ?? 0) - note.x).toBeCloseTo((movedArrow?.x ?? 0) - arrow.x, 0);
    expect((movedNote?.y ?? 0) - note.y).toBeCloseTo((movedArrow?.y ?? 0) - arrow.y, 0);
  });

  test("a revision cloud keeps the size of its scallops when it is stretched to twice its width", async ({
    page,
  }) => {
    await openEditor(page);
    const from = await fromCentre(page, -200, -60);
    const to = await fromCentre(page, 0, 60);
    await drawWithTool(page, "revcloud", from, to);
    await expect.poll(async () => (await annotations(page, "revcloud")).length).toBe(1);
    const [cloud] = await annotations(page, "revcloud");
    if (!cloud) throw new Error("The cloud was not drawn");
    expect(cloud.type).toBe("line");
    // Closed: the outline ends where it began.
    expect(cloud.points?.at(-1)).toEqual(cloud.points?.[0]);
    const before = scallopCount(cloud);
    const size = scallopLength(cloud);

    // It is selected once drawn: stretch it by its bottom-right handle to twice its width.
    const xs = (cloud.points ?? []).map(([x]) => cloud.x + x);
    const ys = (cloud.points ?? []).map(([, y]) => cloud.y + y);
    const corner = { x: Math.max(...xs), y: Math.max(...ys) };
    const across = corner.x - Math.min(...xs);
    await dragInDrawing(page, corner, { x: corner.x + across, y: corner.y }, { x: 10, y: 10 });
    await expect
      .poll(async () => (await annotations(page, "revcloud"))[0]?.width ?? 0)
      .toBeGreaterThan(cloud.width * 1.8);
    // Once the stretch has settled the scallops are drawn again at their own size.
    await expect
      .poll(async () => {
        const [stretched] = await annotations(page, "revcloud");
        return stretched ? scallopLength(stretched) / size : 0;
      })
      .toBeCloseTo(1, 1);
    const [stretched] = await annotations(page, "revcloud");
    if (!stretched) throw new Error("The cloud is gone");
    const ratio = scallopCount(stretched) / before;
    expect(ratio).toBeGreaterThan(1.5);
    expect(ratio).toBeLessThan(2);
  });

  test("balloons number themselves; a deleted one leaves a gap, and Renumber closes it", async ({
    page,
  }) => {
    await openEditor(page);
    for (const dx of [-150, 0, 150]) await placeBalloon(page, await fromCentre(page, dx, 0));
    expect(await balloonNumbers(page)).toEqual(["1", "2", "3"]);
    await expect(page.getByTestId("renumber-balloons")).toBeDisabled();

    // Delete balloon 2.
    const two = (await balloons(page)).find((element) => element.customData?.triya?.n === 2);
    if (!two) throw new Error("Balloon 2 is missing");
    await clickNothing(page);
    await clickInDrawing(page, { x: two.x + 2, y: two.y + two.height / 2 });
    await expect
      .poll(() => page.evaluate(() => window.__triyaCanvas?.getSelectedElementIds()))
      .toContain(two.id);
    await page.keyboard.press("Delete");
    await expect.poll(() => balloonNumbers(page)).toEqual(["1", "3"]);

    // The next one carries on from the highest number: the gap stays.
    await placeBalloon(page, await fromCentre(page, 0, 120));
    expect(await balloonNumbers(page)).toEqual(["1", "3", "4"]);

    await expect(page.getByTestId("renumber-balloons")).toBeEnabled();
    await press(page, page.getByTestId("renumber-balloons"));
    await expect.poll(() => balloonNumbers(page)).toEqual(["1", "2", "3"]);
    await expect(page.getByTestId("renumber-balloons")).toBeDisabled();
  });

  test("a balloon whose number is typed over keeps it, and Renumber leaves it alone", async ({
    page,
  }) => {
    await openEditor(page);
    await placeBalloon(page, await fromCentre(page, -100, 0));
    await placeBalloon(page, await fromCentre(page, 0, 0));
    const [first] = await balloons(page);
    if (!first) throw new Error("No balloon");
    // Double-click the first balloon and type a number of one's own.
    await clickNothing(page);
    const box = await interactiveCanvas(page).boundingBox();
    if (!box) throw new Error("The canvas is not visible");
    await clickInDrawing(page, { x: first.x + first.width / 2, y: first.y + first.height / 2 });
    await page.keyboard.press("Enter");
    await page.keyboard.press("ControlOrMeta+A");
    await typeLabel(page, "7A");
    await expect
      .poll(
        async () =>
          (await balloons(page)).find((element) => element.id === first.id)?.customData?.triya
            ?.role,
      )
      .toBe("manual");
    await placeBalloon(page, await fromCentre(page, 100, 0));
    expect(await balloonNumbers(page)).toEqual(["7A", "2", "3"]);
    await press(page, page.getByTestId("renumber-balloons"));
    await expect.poll(() => balloonNumbers(page)).toEqual(["7A", "1", "2"]);
  });

  test("a copied balloon takes the next number; copies of the others keep what they are", async ({
    page,
  }) => {
    await openEditor(page);
    await placeBalloon(page, await fromCentre(page, -100, 0));
    const from = await fromCentre(page, -100, 100);
    const to = await fromCentre(page, 100, 100);
    await drawWithTool(page, "dimension", from, to);
    await typeLabel(page, "450");
    await clickNothing(page);
    // Select all and duplicate.
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.press("ControlOrMeta+D");
    await expect.poll(async () => (await annotations(page, "dimension")).length).toBe(4);
    await expect.poll(() => balloonNumbers(page)).toEqual(["1", "2"]);
    const dimensions = (await annotations(page, "dimension")).filter(
      (element) => element.type === "text",
    );
    expect(dimensions.map((label) => label.text)).toEqual(["450", "450"]);
  });

  test("undo takes back each annotation in one step", async ({ page }) => {
    await openEditor(page);
    const count = async () => (await drawn(page)).filter((element) => kindOf(element)).length;
    const gone = async () => {
      await undo(page);
      await expect.poll(count).toBe(0);
    };

    // A dimension and a leader: the label typed just after is part of the same step.
    await drawWithTool(
      page,
      "dimension",
      await fromCentre(page, -150, -100),
      await fromCentre(page, 150, -100),
    );
    await typeLabel(page, "1200");
    await expect.poll(count).toBe(2);
    await gone();
    await drawWithTool(
      page,
      "leader",
      await fromCentre(page, -150, 0),
      await fromCentre(page, -50, -40),
    );
    await typeLabel(page, "Note");
    await expect.poll(count).toBe(2);
    await gone();
    await drawWithTool(
      page,
      "revcloud",
      await fromCentre(page, 0, 0),
      await fromCentre(page, 150, 100),
    );
    await expect.poll(count).toBe(1);
    await gone();
    await placeBalloon(page, await fromCentre(page, -150, 150));
    await expect.poll(count).toBe(2);
    await gone();
  });

  test("the tools are reached by keyboard too, and the tool lock keeps one on", async ({
    page,
  }) => {
    await openEditor(page);
    await interactiveCanvas(page).click({ position: { x: 10, y: 300 } });
    for (const [key, kind] of [
      ["Shift+D", "dimension"],
      ["Shift+L", "leader"],
      ["Shift+C", "revcloud"],
      ["Shift+B", "balloon"],
    ] as const) {
      await page.keyboard.press(key);
      await expect(page.getByTestId(`annotation-tool-${kind}`)).toHaveAttribute(
        "aria-pressed",
        "true",
      );
    }
    // The same key again turns it off.
    await page.keyboard.press("Shift+B");
    await expect(page.getByTestId("annotation-tool-balloon")).toHaveAttribute(
      "aria-pressed",
      "false",
    );

    // With Excalidraw's tool lock on, the tool stays on after use.
    await page.keyboard.press("q");
    await pickTool(page, "balloon");
    const at = await fromCentre(page, 0, 0);
    await placeBalloon(page, at, { toolIsOn: true });
    await placeBalloon(page, { x: at.x + 80, y: at.y }, { toolIsOn: true });
    await expect(page.getByTestId("annotation-tool-balloon")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  test("the tools draw by touch: a finger drags a dimension and a cloud, and taps a balloon", async ({
    page,
  }) => {
    await openEditor(page);
    await pickTool(page, "dimension");
    await touchDrag(page, await fromCentre(page, -150, -80), await fromCentre(page, 150, -80));
    await typeLabel(page, "2400");
    const [, label] = await annotations(page, "dimension");
    expect(label?.text).toBe("2400");

    await pickTool(page, "revcloud");
    await touchDrag(page, await fromCentre(page, -150, 0), await fromCentre(page, 50, 100));
    await expect.poll(async () => (await annotations(page, "revcloud")).length).toBe(1);

    await pickTool(page, "balloon");
    const at = await fromCentre(page, 150, 60);
    await touchDrag(page, at, at);
    await expect.poll(() => balloonNumbers(page)).toEqual(["1"]);
  });

  test("the rail's tools and the grid and snap switches are comfortable touch targets", async ({
    page,
  }) => {
    // 44 px by touch, 36 px with a mouse (UI-3, DECISIONS D-050).
    const target = await minTarget(page);
    await openEditor(page);
    // The rail holds the four tools only (UI-7); grid and snap are in the view group (UI-6).
    const tools = page.getByTestId("annotation-tools").getByRole("button");
    await expect(tools).toHaveCount(4);
    const switches = page.getByTestId("view-group").getByRole("switch");
    await expect(switches).toHaveCount(2);
    for (const button of [...(await tools.all()), ...(await switches.all())]) {
      const box = await button.boundingBox();
      expect(box?.width).toBeGreaterThanOrEqual(target);
      expect(box?.height).toBeGreaterThanOrEqual(target);
    }
  });
});

/** The grid and snap toggles as the device's settings hold them. */
async function storedAids(page: Page): Promise<{ grid: unknown; snap: unknown }> {
  const rows = await storedRows(page, "settings");
  const value = (key: string) => rows.find((row) => row.key === key)?.value;
  return { grid: value("gridMode"), snap: value("snapMode") };
}

test.describe("ANN-2: grid and snap", () => {
  test("the toggles turn the grid and snapping on and off, and are remembered after a reload", async ({
    page,
  }) => {
    await openEditor(page);
    const aids = () =>
      page.evaluate(() => {
        const state = window.__triyaCanvas?.getAppState();
        return { grid: state?.gridModeEnabled, snap: state?.objectsSnapModeEnabled };
      });
    expect(await aids()).toEqual({ grid: false, snap: false });
    await press(page, page.getByTestId("toggle-grid"));
    await expect(page.getByTestId("toggle-grid")).toHaveAttribute("aria-checked", "true");
    await press(page, page.getByTestId("toggle-snap"));
    await expect(page.getByTestId("toggle-snap")).toHaveAttribute("aria-checked", "true");
    await expect.poll(aids).toEqual({ grid: true, snap: true });

    // A drawing with the grid on lands on it.
    await andWaitForSave(page, async () => {
      await drawWithTool(
        page,
        "revcloud",
        await fromCentre(page, -93, -47),
        await fromCentre(page, 71, 58),
      );
      await expect.poll(async () => (await annotations(page, "revcloud")).length).toBe(1);
    });
    const [cloud] = await annotations(page, "revcloud");
    expect((cloud?.x ?? 0.5) % 20).toBeCloseTo(0, 6);
    await expect.poll(() => storedAids(page)).toEqual({ grid: true, snap: true });
    expect((cloud?.y ?? 0.5) % 20).toBeCloseTo(0, 6);

    await page.reload();
    await openEditor(page, new URL(page.url()).pathname);
    await expect(page.getByTestId("toggle-grid")).toHaveAttribute("aria-checked", "true");
    await expect(page.getByTestId("toggle-snap")).toHaveAttribute("aria-checked", "true");
    await expect.poll(aids).toEqual({ grid: true, snap: true });

    await press(page, page.getByTestId("toggle-grid"));
    await press(page, page.getByTestId("toggle-snap"));
    await expect.poll(aids).toEqual({ grid: false, snap: false });
    await expect.poll(() => storedAids(page)).toEqual({ grid: false, snap: false });
    await page.reload();
    await openEditor(page, new URL(page.url()).pathname);
    await expect.poll(aids).toEqual({ grid: false, snap: false });
    await expect(page.getByTestId("toggle-grid")).toHaveAttribute("aria-checked", "false");
  });
});
