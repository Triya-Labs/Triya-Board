import { describe, expect, it } from "vitest";
import type { SceneElement } from "@/core/sheets";
import { listSheets } from "@/core/sheets";
import type { JudgedElement } from "./fidelity";
import { elementRuns, emitterFor } from "./fidelity";
import { shape, sheet } from "./testSupport";

/** A shape with more of Excalidraw's fields than the PDF engine's own type names. */
const withFields = (element: SceneElement, fields: Record<string, unknown>): SceneElement => ({
  ...element,
  ...fields,
});

describe("the fidelity table (OUT-1, OUT-5)", () => {
  it("sends every shape to the vector emitter, in both styles", () => {
    for (const type of ["rectangle", "diamond", "ellipse", "line", "arrow", "freedraw"]) {
      for (const roughness of [0, 1, 2]) {
        const element = withFields(shape("a", 0, 0, 50, 50, type), {
          roughness,
          opacity: 40,
          angle: 1,
        });
        expect(emitterFor(element), `${type}, roughness ${roughness}`).toEqual({
          emitter: "vector",
        });
      }
    }
  });

  it("sends text to the text emitter unless the emitter says it cannot draw it", () => {
    const text = shape("t", 0, 0, 50, 20, "text");
    expect(emitterFor(text)).toEqual({ emitter: "text" });
    expect(emitterFor(text, { textProblem: 'no bundled font has "✅"' })).toEqual({
      emitter: "raster",
      reason: 'no bundled font has "✅"',
    });
  });

  it("draws an arrow with a label by itself, and as a picture when it is half-clear", () => {
    const arrow = shape("a", 0, 0, 100, 0, "arrow");
    expect(emitterFor(arrow, { hasLabel: true })).toEqual({ emitter: "vector", alone: true });
    expect(emitterFor(withFields(arrow, { opacity: 100 }), { hasLabel: true }).emitter).toBe(
      "vector",
    );
    const halfClear = emitterFor(withFields(arrow, { opacity: 60 }), { hasLabel: true });
    expect(halfClear.emitter).toBe("raster");
    expect(halfClear.reason).toMatch(/blended as a whole/);
    // Without a label a half-clear arrow is plain vector.
    expect(emitterFor(withFields(arrow, { opacity: 60 }))).toEqual({ emitter: "vector" });
  });

  it("embeds a picture's file unless the file cannot be embedded", () => {
    const picture = shape("i", 0, 0, 50, 50, "image");
    expect(emitterFor(picture)).toEqual({ emitter: "image" });
    expect(emitterFor(picture, { imageProblem: "the picture has not loaded" })).toEqual({
      emitter: "raster",
      reason: "the picture has not loaded",
    });
  });

  it("draws what it does not know as a picture, and says so", () => {
    expect(emitterFor(shape("e", 0, 0, 50, 50, "embeddable"))).toEqual({
      emitter: "raster",
      reason: 'the engine does not know "embeddable" elements',
    });
  });
});

describe("runs of elements", () => {
  const frame = sheet("s", "A4", "landscape", 1);
  const [info] = listSheets([frame]);
  if (!info) throw new Error("no sheet");
  const judged = (
    ...entries: [id: string, emitter: JudgedElement["verdict"]["emitter"], alone?: boolean][]
  ): JudgedElement[] =>
    entries.map(([id, emitter, alone]) => ({
      element: shape(id, 0, 0),
      verdict: alone ? { emitter, alone } : { emitter },
    }));
  const summary = (elements: JudgedElement[]) =>
    elementRuns(elements, info, frame).map(
      (run) => `${run.kind}: ${run.elements.map((element) => element.id).join(" ")}`,
    );

  it("joins neighbours that are drawn the same way and keeps the drawing order", () => {
    expect(
      summary(
        judged(["a", "vector"], ["b", "vector"], ["t", "text"], ["u", "text"], ["c", "vector"]),
      ),
    ).toEqual(["vector: a b", "text: t u", "vector: c"]);
  });

  it("keeps pictures one to an element", () => {
    expect(
      summary(judged(["i", "image"], ["j", "image"], ["r", "raster"], ["q", "raster"])),
    ).toEqual(["image: i", "image: j", "raster: r", "raster: q"]);
  });

  it("draws an element that must be alone by itself, between its neighbours", () => {
    expect(
      summary(judged(["a", "vector"], ["arrow", "vector", true], ["b", "vector"], ["c", "vector"])),
    ).toEqual(["vector: a", "vector: arrow", "vector: b c"]);
  });

  it("carries the sheet and its frame", () => {
    const [run] = elementRuns(judged(["a", "vector"]), info, frame);
    expect(run?.sheet).toBe(info);
    expect(run?.frame).toBe(frame);
  });
});
