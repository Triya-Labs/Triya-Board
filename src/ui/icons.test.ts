import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ICON_NAMES, ICON_STROKE, ICON_VIEW_BOX, Icon } from "./icons";

/** Every icon the redesign plan names (REDESIGN.md §5.2). */
const PLANNED =
  `home folder folder-open project board sheet sheets revision issue draft pdf download
export import insert-pdf backup mirror reconnect storage trash restore rename move duplicate
new-folder new-board new-project search filter sort grid-view list-view collapse-all reveal
quick-open explorer pin settings theme-light theme-dark theme-system about feedback keyboard help
close more check chevron undo warning info lock grid snap renumber style-clean
style-hand-drawn`.split(/\s+/);

/** Added after the plan: the dock's Library tab and the sheet list's drag handle (Phase 15). */
const ADDED = ["library", "drag-handle"];

describe("icons (REDESIGN.md §5.2)", () => {
  it("has every icon the plan needs", () => {
    expect([...ICON_NAMES].sort()).toEqual([...PLANNED, ...ADDED].sort());
  });

  it.each(ICON_NAMES)(
    "%s is drawn on the 24-unit grid with the shared stroke, hidden from screen readers",
    (name) => {
      const svg = renderToStaticMarkup(createElement(Icon, { name }));
      expect(svg).toContain(`viewBox="${ICON_VIEW_BOX}"`);
      expect(svg).toContain(`stroke-width="${ICON_STROKE}"`);
      expect(svg).toContain('width="20"');
      expect(svg).toContain('aria-hidden="true"');
      expect(svg).toMatch(/<(path|circle) /);
      // Nothing outside the grid: every coordinate pair of the path is within 0..24.
      for (const number of svg.matchAll(/ d="([^"]*)"/g)) {
        const absolute = (number[1] ?? "").match(/M[\d.]+ [\d.]+/g) ?? [];
        for (const move of absolute) {
          const [x, y] = move.slice(1).split(" ").map(Number);
          expect(x).toBeGreaterThanOrEqual(0);
          expect(x).toBeLessThanOrEqual(24);
          expect(y).toBeGreaterThanOrEqual(0);
          expect(y).toBeLessThanOrEqual(24);
        }
      }
    },
  );

  it("can be shown larger", () => {
    expect(renderToStaticMarkup(createElement(Icon, { name: "folder", size: 32 }))).toContain(
      'width="32"',
    );
  });
});
