import type { Point, SceneElement, SheetInfo } from "@/core/sheets";
import type { TextStyle } from "../types";

/**
 * Where a text element's lines go (ARCHITECTURE §8.1, OUT-1, OUT-5). Excalidraw keeps a text
 * element's text already wrapped, and draws it by a fixed rule: line i starts at the element's
 * top plus i line heights, its baseline a fixed step below that, lines set left, centred or
 * right in the element's width, everything turned about the element's centre. The same rule is
 * applied here, so the lines and their breaks are the canvas's.
 *
 * Pure: geometry only.
 */

/** The fields of a text element this reads. Excalidraw writes all of them. */
export interface TextElement extends SceneElement {
  readonly text: string;
  readonly fontSize: number;
  readonly fontFamily: number;
  readonly lineHeight: number;
  readonly textAlign?: string;
  readonly strokeColor?: string;
  readonly opacity?: number;
}

export function isTextElement(element: SceneElement): element is TextElement {
  const candidate = element as Partial<TextElement>;
  return (
    element.type === "text" &&
    typeof candidate.text === "string" &&
    typeof candidate.fontSize === "number" &&
    candidate.fontSize > 0 &&
    typeof candidate.fontFamily === "number" &&
    typeof candidate.lineHeight === "number"
  );
}

/** The lines of a text element, as the canvas draws them. */
export function textLines(element: Pick<TextElement, "text">): string[] {
  return element.text.replace(/\r\n?/g, "\n").split("\n");
}

/** The CSS font the canvas draws the element with. */
export function cssFont(element: Pick<TextElement, "fontSize">, style: TextStyle): string {
  return `${element.fontSize}px ${style.fontFamily}`;
}

/**
 * Where line `index` starts on the canvas: the left end of its baseline, before the element is
 * turned. `lineWidth` is the width of the line as drawn, in scene units.
 */
export function lineStart(
  element: TextElement,
  style: TextStyle,
  index: number,
  lineWidth: number,
): Point {
  const lineHeight = element.fontSize * element.lineHeight;
  const firstBaseline = (lineHeight + element.fontSize * style.baseline) / 2;
  const slack = element.width - lineWidth;
  const indent =
    element.textAlign === "center" ? slack / 2 : element.textAlign === "right" ? slack : 0;
  return [element.x + indent, element.y + index * lineHeight + firstBaseline];
}

/** A place in a PDF page's own measure: points from the bottom-left corner, with the text's turn. */
export interface TextPlace {
  /** The text matrix `a b c d e f`: the turn, and where the baseline starts. */
  readonly matrix: readonly [number, number, number, number, number, number];
  /** The font size on paper, in points. */
  readonly sizePt: number;
}

/**
 * Puts a line's start on the page of its sheet: turned about the element's centre, shrunk from
 * the sheet's frame onto its paper, and counted from the bottom as PDF does.
 */
export function placeOnPage(
  element: TextElement,
  start: Point,
  sheet: Pick<SheetInfo, "rect" | "paper">,
): TextPlace {
  const angle = element.angle ?? 0;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const cx = element.x + element.width / 2;
  const cy = element.y + element.height / 2;
  const dx = start[0] - cx;
  const dy = start[1] - cy;
  const x = cx + dx * cos - dy * sin;
  const y = cy + dx * sin + dy * cos;
  const scale = sheet.paper.width / sheet.rect.width;
  return {
    // On the canvas y grows downward and a positive angle turns clockwise; in a PDF y grows
    // upward, so the same turn has its sine the other way round.
    matrix: [
      cos,
      -sin,
      sin,
      cos,
      (x - sheet.rect.x) * scale,
      sheet.paper.height - (y - sheet.rect.y) * scale,
    ],
    sizePt: element.fontSize * scale,
  };
}
