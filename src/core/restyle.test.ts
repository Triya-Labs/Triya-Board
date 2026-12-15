import { describe, expect, it } from "vitest";
import type { StyledElement } from "./restyle";
import { restyleSelection } from "./restyle";

describe("restyleSelection (CAN-2, D-112)", () => {
  const triya = (kind: string) => ({ triya: { v: 1, kind, sheetId: "s", part: "titleStrip" } });
  const scene: StyledElement[] = [
    { id: "r", type: "rectangle", roughness: 0, roundness: null },
    { id: "rt", type: "text", containerId: "r", fontFamily: 6 },
    { id: "d", type: "diamond", roughness: 0, roundness: null },
    { id: "e", type: "ellipse", roughness: 0 },
    { id: "a", type: "arrow", roughness: 0, roundness: { type: 2 } },
    { id: "t", type: "text", fontFamily: 6 },
    { id: "f", type: "freedraw", roughness: 0 },
    { id: "img", type: "image" },
    { id: "locked", type: "rectangle", roughness: 0, locked: true },
    { id: "strip", type: "line", roughness: 0, customData: triya("titleStrip") },
    { id: "dim", type: "arrow", roughness: 0, customData: { triya: { v: 1, kind: "dimension" } } },
    { id: "dimText", type: "text", containerId: "dim", fontFamily: 6 },
    { id: "gone", type: "rectangle", roughness: 0, isDeleted: true },
    { id: "other", type: "rectangle", roughness: 0, roundness: null },
  ];
  const all = new Set(scene.map((element) => element.id).filter((id) => id !== "other"));

  it("gives selected shapes the sketchy lines and round corners, and their text the font", () => {
    const plan = restyleSelection(scene, all, "hand-drawn");
    expect(Object.fromEntries(plan.shapes)).toEqual({
      r: { roughness: 1, roundness: { type: 3 } },
      d: { roughness: 1, roundness: { type: 2 } },
      e: { roughness: 1 },
      // An arrow keeps its own curve: only its lines change.
      a: { roughness: 1 },
    });
    expect(plan.texts).toEqual(["rt", "t"]);
    expect(plan.fontFamily).toBe(5);
  });

  it("takes the text inside a selected shape along, and leaves what is not selected", () => {
    const plan = restyleSelection(scene, new Set(["r"]), "hand-drawn");
    expect([...plan.shapes.keys()]).toEqual(["r"]);
    expect(plan.texts).toEqual(["rt"]);
  });

  it("back to clean: architect lines, sharp corners, the clean font", () => {
    const sketchy: StyledElement[] = [
      { id: "r", type: "rectangle", roughness: 1, roundness: { type: 3 } },
      { id: "t", type: "text", fontFamily: 5 },
      { id: "ok", type: "rectangle", roughness: 0, roundness: null },
    ];
    const plan = restyleSelection(sketchy, new Set(["r", "t", "ok"]), "clean");
    expect(Object.fromEntries(plan.shapes)).toEqual({ r: { roughness: 0, roundness: null } });
    expect(plan.texts).toEqual(["t"]);
    expect(plan.fontFamily).toBe(6);
  });

  it("leaves locked elements, the app's own and their text alone", () => {
    const plan = restyleSelection(scene, new Set(["locked", "strip", "dim", "gone"]), "hand-drawn");
    expect(plan.shapes.size).toBe(0);
    expect(plan.texts).toEqual([]);
  });

  it("changes nothing that already has the style", () => {
    const plan = restyleSelection(scene, all, "clean");
    expect(plan.shapes.size).toBe(0);
    expect(plan.texts).toEqual([]);
  });
});
