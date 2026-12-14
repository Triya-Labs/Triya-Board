import { describe, expect, it } from "vitest";
import { chosenCount, placementSummary } from "./summary";

describe("the PDF insert dialog's summary (UI-14)", () => {
  it("counts the chosen pages", () => {
    expect(chosenCount(0, 1)).toBe("0 of 1 page chosen");
    expect(chosenCount(2, 12)).toBe("2 of 12 pages chosen");
  });

  it("says nothing while nothing would be inserted", () => {
    expect(placementSummary(0, "reference", 0)).toBeNull();
    expect(placementSummary(2, undefined, 0)).toBeNull();
  });

  it("says where reference images go", () => {
    expect(placementSummary(1, "reference", 3)).toBe(
      "1 picture goes in the middle of the view, side by side. It prints only where a sheet covers it.",
    );
    expect(placementSummary(3, "reference", 0)).toMatch(/^3 pictures go .* They print .* them\.$/);
  });

  it("says which sheets the pages become", () => {
    expect(placementSummary(1, "background", 0)).toBe(
      "Sheet 1 is added after the board's 0 sheets, each the size of its page, with the page locked behind it.",
    );
    expect(placementSummary(3, "background", 2)).toMatch(
      /^Sheets 3 to 5 are added after the board's 2 sheets,/,
    );
  });
});
