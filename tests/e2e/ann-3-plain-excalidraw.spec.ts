import { APP_URL, BENCH_URL } from "../../playwright.config.ts";
import { drawWithTool, fromCentre, placeBalloon, typeLabel } from "./annotations.ts";
import { boardPath, dropFiles, openEditor } from "./canvas.ts";
import { expect, test } from "./fixtures.ts";
import { storedRows } from "./home.ts";

interface Stored {
  readonly id: string;
  readonly type: string;
  readonly isDeleted?: boolean;
  readonly text?: string;
  readonly containerId?: string | null;
  readonly boundElements?: readonly { readonly id: string; readonly type: string }[] | null;
  readonly groupIds?: readonly string[];
  readonly locked?: boolean;
  readonly startArrowhead?: string | null;
  readonly endArrowhead?: string | null;
  readonly points?: readonly (readonly [number, number])[];
  readonly customData?: { readonly triya?: { readonly kind?: string; readonly role?: string } };
}

const kindOf = (element: Stored) => element.customData?.triya?.kind;

test.describe("ANN-3: annotations open in plain Excalidraw", () => {
  test("a board with all four annotations loads in the bare Excalidraw page as ordinary arrows, lines, ellipses and text, with no errors", async ({
    page,
    context,
    egress,
  }) => {
    egress.allowOrigin(BENCH_URL);

    await openEditor(page);
    await drawWithTool(
      page,
      "dimension",
      await fromCentre(page, -200, -120),
      await fromCentre(page, 100, -120),
    );
    await typeLabel(page, "1200");
    await drawWithTool(
      page,
      "leader",
      await fromCentre(page, -150, 0),
      await fromCentre(page, -50, 60),
    );
    await typeLabel(page, "Weld all round");
    await drawWithTool(
      page,
      "revcloud",
      await fromCentre(page, 50, -20),
      await fromCentre(page, 220, 100),
    );
    await placeBalloon(page, await fromCentre(page, -200, 150));
    await placeBalloon(page, await fromCentre(page, -120, 150));

    // The board as it is kept on the device, once all of it has been saved.
    const boardId = boardPath(page).replace("/b/", "");
    const storedNow = async () => {
      const draft = (await storedRows(page, "drafts")).find((row) => row.boardId === boardId);
      return ((draft?.elements ?? []) as Stored[]).filter((element) => !element.isDeleted);
    };
    await expect
      .poll(async () => (await storedNow()).map((element) => [kindOf(element), element.type]))
      .toEqual([
        ["dimension", "arrow"],
        ["dimension", "text"],
        ["leader", "arrow"],
        ["leader", "text"],
        ["revcloud", "line"],
        ["balloon", "ellipse"],
        ["balloon", "text"],
        ["balloon", "ellipse"],
        ["balloon", "text"],
      ]);
    await expect
      .poll(async () => (await storedNow()).filter((e) => e.type === "text").map((e) => e.text))
      .toEqual(["1200", "Weld all round", "1", "2"]);
    const stored = await storedNow();
    const file = {
      type: "excalidraw",
      version: 2,
      source: APP_URL,
      elements: stored,
      appState: {},
      files: {},
    };

    // Plain Excalidraw, with nothing of Triya Board around it.
    const bench = await context.newPage();
    await bench.goto(BENCH_URL);
    await expect(bench.locator("canvas.excalidraw__canvas.interactive")).toBeVisible();
    // Errors are listened for from here on, as in the EXP-4 test: what the file brings up.
    const errors: string[] = [];
    bench.on("pageerror", (error) => errors.push(`page error: ${error.message}`));
    bench.on("console", (message) => {
      if (message.type() === "error") errors.push(`console error: ${message.text()}`);
    });
    await dropFiles(bench, bench.locator(".excalidraw.excalidraw-container"), [
      {
        name: "Board with annotations.excalidraw",
        mimeType: "application/json",
        bytes: Buffer.from(JSON.stringify(file)),
      },
    ]);

    const shown = () =>
      bench.evaluate(
        () =>
          (window.__benchApi?.getSceneElements() ?? []).map((element) => ({
            id: element.id,
            type: element.type,
            text: "text" in element ? element.text : undefined,
            containerId: "containerId" in element ? element.containerId : undefined,
            boundElements: element.boundElements,
            groupIds: element.groupIds,
            locked: element.locked,
            startArrowhead: "startArrowhead" in element ? element.startArrowhead : undefined,
            endArrowhead: "endArrowhead" in element ? element.endArrowhead : undefined,
            points: "points" in element ? element.points : undefined,
            customData: element.customData,
          })) as Stored[],
      );
    await expect
      .poll(async () => (await shown()).map((element) => element.type))
      .toEqual(stored.map((element) => element.type));
    const elements = await shown();
    const byId = new Map(elements.map((element) => [element.id, element]));

    // Every element is there, as an ordinary shape that can be edited: nothing is locked.
    expect(elements.map((element) => element.id)).toEqual(stored.map((element) => element.id));
    expect(elements.every((element) => element.locked === false)).toBe(true);
    // Text reads as it did on the board.
    expect(elements.map((element) => element.text)).toEqual(stored.map((element) => element.text));

    // The dimension: an arrow with heads at both ends and its value bound to it as a label.
    const [dimension, value] = elements;
    expect(dimension?.startArrowhead).toBe("arrow");
    expect(dimension?.endArrowhead).toBe("arrow");
    expect(value?.containerId).toBe(dimension?.id);
    expect(dimension?.boundElements).toEqual([{ type: "text", id: value?.id }]);

    // The leader: an arrow pointing at its target, grouped with its note.
    const leader = elements[2];
    const note = elements[3];
    expect(leader?.startArrowhead).toBe("arrow");
    expect(leader?.groupIds?.length).toBe(1);
    expect(note?.groupIds).toEqual(leader?.groupIds);
    expect(note?.containerId ?? null).toBeNull();

    // The revision cloud: one closed line.
    const cloud = elements[4];
    const points = cloud?.points ?? [];
    expect(points.length).toBeGreaterThan(16);
    expect(points[0]).toEqual(points[points.length - 1]);

    // The balloons: circles with their numbers bound inside.
    for (const index of [5, 7]) {
      const circle = elements[index];
      const number = elements[index + 1];
      expect(number?.containerId).toBe(circle?.id);
      expect(byId.get(number?.containerId ?? "")?.type).toBe("ellipse");
    }

    // What Triya Board knows about them rides along untouched, for the way back.
    expect(elements.map((element) => element.customData)).toEqual(
      stored.map((element) => element.customData),
    );
    expect(errors).toEqual([]);
  });
});
