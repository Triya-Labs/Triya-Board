import { describe, expect, it } from "vitest";
import { authorLine, dragPlaces, fitReason, paperChip, stripSource } from "./labels";

describe("the Sheets tab's words (UI-12)", () => {
  it("shows the paper as a chip", () => {
    expect(paperChip("A3", "landscape")).toBe("A3 · L");
    expect(paperChip("Letter", "portrait")).toBe("Letter · P");
  });

  it("says where the title strip comes from", () => {
    expect(stripSource(false, "Minimal")).toBe("Project default · Minimal");
    expect(stripSource(true, "Minimal")).toBe("Chosen for this board · project default is Minimal");
  });

  it("previews the author line as it prints", () => {
    expect(authorLine("S. Patil")).toBe("Drawn by: S. Patil");
    expect(authorLine(null)).toBe("Drawn by: —");
    expect(authorLine(undefined)).toBe("Drawn by: —");
  });

  it("gives Fit to drawing's reason only on a blank board", () => {
    expect(fitReason(true)).toMatch(/Draw something first/);
    expect(fitReason(false)).toBeNull();
  });
});

describe("dragging a sheet in the list (UI-12)", () => {
  // Three rows, 50 px high, from the top of the list: middles at 25, 75, 125.
  const middles = [25, 75, 125];

  it("stays put over its own row", () => {
    expect(dragPlaces(1, 60, middles)).toBe(0);
    expect(dragPlaces(1, 90, middles)).toBe(0);
  });

  it("moves down past the middle of the row below, and up past the middle of the row above", () => {
    expect(dragPlaces(0, 80, middles)).toBe(1);
    expect(dragPlaces(0, 200, middles)).toBe(2);
    expect(dragPlaces(2, 70, middles)).toBe(-1);
    expect(dragPlaces(2, -10, middles)).toBe(-2);
  });
});
