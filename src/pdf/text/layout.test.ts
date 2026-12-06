import { describe, expect, it } from "vitest";
import type { TextElement } from "./layout";
import { cssFont, isTextElement, lineStart, placeOnPage, textLines } from "./layout";

const STYLE = { fontFamily: "Nunito, Segoe UI Emoji", baseline: (1011 - 353) / 1000 };

function text(changes: Partial<TextElement> = {}): TextElement {
  return {
    id: "t",
    type: "text",
    x: 100,
    y: 200,
    width: 120,
    height: 54,
    text: "one\ntwo",
    fontSize: 20,
    fontFamily: 6,
    lineHeight: 1.35,
    textAlign: "left",
    ...changes,
  };
}

describe("text layout", () => {
  it("takes the lines as the element holds them, whatever the line ending", () => {
    expect(textLines({ text: "a\r\nb\rc\n\nd" })).toEqual(["a", "b", "c", "", "d"]);
  });

  it("names the font as the canvas does", () => {
    expect(cssFont(text(), STYLE)).toBe("20px Nunito, Segoe UI Emoji");
  });

  it("knows a text element by the fields the layout needs", () => {
    expect(isTextElement(text())).toBe(true);
    expect(isTextElement({ ...text(), type: "rectangle" })).toBe(false);
    expect(isTextElement({ ...text(), fontSize: 0 })).toBe(false);
  });

  it("puts the first baseline where Excalidraw's own rule puts it", () => {
    // Excalidraw's SVG of this element has y="20.08" for the first line and 47.08 for the next.
    const [x0, y0] = lineStart(text(), STYLE, 0, 80);
    const [, y1] = lineStart(text(), STYLE, 1, 80);
    expect(x0).toBe(100);
    expect(y0 - 200).toBeCloseTo(20.08, 6);
    expect(y1 - 200).toBeCloseTo(47.08, 6);
  });

  it("sets lines left, centred and right in the element's width", () => {
    expect(lineStart(text({ textAlign: "center" }), STYLE, 0, 80)[0]).toBe(120);
    expect(lineStart(text({ textAlign: "right" }), STYLE, 0, 80)[0]).toBe(140);
  });

  it("shrinks a sheet's frame onto its paper and counts from the bottom", () => {
    // A frame twice the paper: sheet scale 2.
    const sheet = {
      rect: { x: 50, y: 100, width: 1600, height: 1200 },
      paper: { width: 600, height: 450 },
    };
    const place = placeOnPage(text(), [130, 220], sheet);
    expect(place.sizePt).toBeCloseTo(7.5);
    expect(place.matrix).toEqual([1, -0, 0, 1, 30, 405]);
  });

  it("turns a line about the element's centre", () => {
    const sheet = {
      rect: { x: 0, y: 0, width: 800, height: 600 },
      paper: { width: 800, height: 600 },
    };
    // A quarter turn clockwise: what was left of the centre is now above it.
    const element = text({ angle: Math.PI / 2 });
    const place = placeOnPage(element, [100, 227], sheet);
    const [a, b, c, d, e, f] = place.matrix;
    expect(a).toBeCloseTo(0);
    expect(b).toBeCloseTo(-1);
    expect(c).toBeCloseTo(1);
    expect(d).toBeCloseTo(0);
    // Centre (160, 227): the start is 60 to its left, so it lands 60 above it.
    expect(e).toBeCloseTo(160);
    expect(f).toBeCloseTo(600 - 167);
  });
});
