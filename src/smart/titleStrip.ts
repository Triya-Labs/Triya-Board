import {
  REVISION_TABLE_COLUMN_MM,
  REVISION_TABLE_MAX_ROWS,
  REVISION_TABLE_MAX_WIDTH_MM,
  REVISION_TABLE_ROW_MM,
  REVISION_TABLE_TEXT_PT,
  TITLE_STRIP_CELL_MM,
  TITLE_STRIP_CELL_PADDING_MM,
  TITLE_STRIP_HEIGHT_MM,
  TITLE_STRIP_INSET_MM,
  TITLE_STRIP_LABEL_PT,
  TITLE_STRIP_MAX_LINES,
  TITLE_STRIP_PROJECT_SHARE,
  TITLE_STRIP_VALUE_PT,
} from "@/core/limits";
import type { StripVariant } from "@/core/model";
import type { Rect, SceneElement } from "@/core/sheets";
import { mmToUnits, ptToUnits } from "@/core/sheets";
import { FONT_FAMILY_CLEAN, ROUGHNESS_CLEAN } from "@/core/style";
import type { SheetPartMeta } from "@/core/triyaMeta";

/**
 * The title strip (TTL-1, TTL-2, ARCHITECTURE §6.3): a pure function from a sheet, the values of
 * its fields and the variant to a list of ordinary Excalidraw elements. Rectangles, lines and
 * text, all locked, grouped, on the sheet's frame and tagged `kind: "titleStrip"` with the name
 * of the part they are. In plain Excalidraw they are just that.
 *
 * Every size is a size on paper, multiplied by the sheet scale, so the strip prints the same
 * size whatever the scale of its sheet. Cells have fixed places: a longer title wraps and is
 * then cut short inside its cell and moves nothing else.
 */

/** The size of a piece of text as Excalidraw would lay it out. */
export interface TextSize {
  readonly width: number;
  readonly height: number;
  /** Line height as a multiple of the font size, as the text element must carry it. */
  readonly lineHeight: number;
}

/**
 * Measures text in the clean font. Undefined means "not yet": the font is still being fetched,
 * and whoever supplied this function asks for another run when it has arrived.
 */
export type MeasureText = (text: string, fontSize: number) => TextSize | undefined;

/** What the strip says, besides "Sheet X of Y" and "NTS" (TTL-2). */
export interface StripFields {
  /** The project's name, or null for a board in Unfiled: the field is then left out. */
  readonly project: string | null;
  readonly title: string;
  /** The document number, or null when the board has none: the field is then left out. */
  readonly number: string | null;
  /** The label of the last issued revision. Before the first one: `NO_REVISION`. */
  readonly revision: string;
  /** `YYYY-MM-DD` */
  readonly date: string;
  /** Who drew it, or null when no name was given: the field is then left out (TTL-3). */
  readonly author: string | null;
}

/** One row of the revision table. */
export interface StripRevision {
  readonly label: string;
  readonly date: string;
  readonly description: string;
}

/** The sheet a strip is made for. */
export interface StripSheet {
  readonly id: string;
  /** The sheet's frame on the canvas. */
  readonly rect: Rect;
  /** The sheet scale k. */
  readonly scale: number;
  /** The X and the Y of "Sheet X of Y". */
  readonly number: number;
  readonly total: number;
}

export interface StripOptions {
  readonly measure: MeasureText;
  /** The board's revisions, oldest first, for the revision table. */
  readonly revisions?: readonly StripRevision[];
}

/** A generated element: the fields the sheet functions read, and Excalidraw's own besides. */
export interface StripElement extends SceneElement {
  readonly [key: string]: unknown;
}

export const STRIP_FIELD_NAMES = [
  "project",
  "title",
  "number",
  "revision",
  "date",
  "sheet",
  "author",
  "scale",
] as const;
export type StripFieldName = (typeof STRIP_FIELD_NAMES)[number];

/** The small word above each value. */
export const STRIP_LABELS: Readonly<Record<StripFieldName, string>> = {
  project: "PROJECT",
  title: "TITLE",
  number: "NUMBER",
  revision: "REV",
  date: "DATE",
  sheet: "SHEET",
  author: "DRAWN BY",
  scale: "SCALE",
};

/** Nothing on a board is to scale (PRD: not CAD). */
export const NOT_TO_SCALE = "NTS";
/** What the revision field shows before anything was issued. */
export const NO_REVISION = "–";

const REVISION_COLUMNS = ["revision", "date", "description"] as const;
type RevisionColumn = (typeof REVISION_COLUMNS)[number];
const REVISION_HEADINGS: Readonly<Record<RevisionColumn, string>> = {
  revision: "REV",
  date: "DATE",
  description: "DESCRIPTION",
};

const STROKE = "#1e1e1e";
const PAPER = "#ffffff";
const ELLIPSIS = "…";

/**
 * The id of a strip part. It is derived from the sheet and the part, so the same part is the
 * same element after every reconcile, and autosave has nothing to write.
 */
export function stripElementId(sheetId: string, part: string): string {
  return `${sheetId}:strip:${part}`;
}

/** The group all parts of one sheet's strip are in. */
export function stripGroupId(sheetId: string): string {
  return `${sheetId}:strip`;
}

/** The part of the sheet's height, on paper in millimetres, that its strip takes at the bottom. */
export function stripRoomMm(variant: StripVariant): number {
  return variant === "none" ? 0 : TITLE_STRIP_INSET_MM + TITLE_STRIP_HEIGHT_MM;
}

// ---------------------------------------------------------------------------------------------
// Fitting text into a cell
// ---------------------------------------------------------------------------------------------

/** Thrown inside a generator when the font is not there yet. Never leaves the smart layer. */
const NOT_MEASURABLE = Symbol("not measurable");

/**
 * Runs a generator that measures text, and gives undefined when the font for the text is not
 * there yet.
 */
export function unlessUnmeasurable<T>(generate: () => T): T | undefined {
  try {
    return generate();
  } catch (error) {
    if (error === NOT_MEASURABLE) return undefined;
    throw error;
  }
}

export function sizeOf(measure: MeasureText, text: string, fontSize: number): TextSize {
  const size = measure(text, fontSize);
  if (!size) throw NOT_MEASURABLE;
  return size;
}

/** The largest n for which the first n items still fit. `fits` must be true for 0 items. */
function longestThatFits(count: number, fits: (n: number) => boolean): number {
  let low = 0;
  let high = count;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (fits(middle)) low = middle;
    else high = middle - 1;
  }
  return low;
}

function cutShort(text: string, maxWidth: number, width: (text: string) => number): string {
  if (width(text) <= maxWidth) return text;
  // By code point, so that a character outside the basic plane is never cut in half.
  const characters = Array.from(text);
  const shortened = (n: number) => `${characters.slice(0, n).join("").trimEnd()}${ELLIPSIS}`;
  return shortened(
    longestThatFits(characters.length, (n) => n === 0 || width(shortened(n)) <= maxWidth),
  );
}

/**
 * Lays text out in a cell: on one line if it fits, otherwise wrapped at spaces (a word that is
 * too long on its own is broken) over at most `maxLines` lines, the last of which is cut short
 * with an ellipsis (TTL-2, phase file "Long values"). Runs of white space count as one space.
 */
export function fitText(
  text: string,
  maxWidth: number,
  maxLines: number,
  width: (text: string) => number,
): string[] {
  let rest = text.replace(/\s+/g, " ").trim();
  if (rest === "") return [];
  const lines: string[] = [];
  while (lines.length < maxLines - 1 && width(rest) > maxWidth) {
    const words = rest.split(" ");
    const whole = longestThatFits(
      words.length,
      (n) => n === 0 || width(words.slice(0, n).join(" ")) <= maxWidth,
    );
    if (whole > 0) {
      lines.push(words.slice(0, whole).join(" "));
      rest = words.slice(whole).join(" ");
      continue;
    }
    const characters = Array.from(rest);
    const taken = Math.max(
      1,
      longestThatFits(
        characters.length,
        (n) => n === 0 || width(characters.slice(0, n).join("")) <= maxWidth,
      ),
    );
    lines.push(characters.slice(0, taken).join(""));
    rest = characters.slice(taken).join("").trimStart();
  }
  lines.push(cutShort(rest, maxWidth, width));
  return lines;
}

// ---------------------------------------------------------------------------------------------
// Elements
// ---------------------------------------------------------------------------------------------

/** What a part needs to know about its sheet. */
export type PartSheet = Pick<StripSheet, "id" | "scale">;

/** What the parts of a title strip or a stamp are made with. */
export interface Builder<S extends PartSheet = StripSheet> {
  /** Which of the two the parts belong to. */
  readonly kind: "titleStrip" | "stamp";
  readonly sheet: S;
  readonly measure: MeasureText;
  /** Millimetres on paper as scene units on this sheet. */
  readonly mm: (value: number) => number;
  readonly elements: StripElement[];
}

/** The id of a stamp part (TTL-4), made the same way as a strip part's. */
export function stampElementId(sheetId: string, part: string): string {
  return `${sheetId}:stamp:${part}`;
}

/** The group all parts of one sheet's stamp are in: it is dragged as one. */
export function stampGroupId(sheetId: string): string {
  return `${sheetId}:stamp`;
}

/** What every part carries. Only fields Excalidraw keeps exactly as given are set. */
function part(builder: Builder<PartSheet>, name: string, type: string): StripElement {
  const { sheet, kind } = builder;
  const meta: SheetPartMeta = { v: 1, kind, sheetId: sheet.id, part: name };
  const stamp = kind === "stamp";
  return {
    id: stamp ? stampElementId(sheet.id, name) : stripElementId(sheet.id, name),
    type,
    x: 0,
    y: 0,
    width: 0,
    height: 0,
    angle: 0,
    frameId: sheet.id,
    groupIds: [stamp ? stampGroupId(sheet.id) : stripGroupId(sheet.id)],
    // A strip is fixed to its sheet. A stamp is not locked, because it can be dragged to a
    // clear place (TTL-4); what is written on it is put back all the same.
    locked: !stamp,
    strokeColor: STROKE,
    backgroundColor: "transparent",
    fillStyle: "solid",
    // A line weight on paper, like everything else here.
    strokeWidth: sheet.scale,
    strokeStyle: "solid",
    roughness: ROUGHNESS_CLEAN,
    opacity: 100,
    roundness: null,
    customData: { triya: meta },
  };
}

export function addBox(builder: Builder<PartSheet>, name: string, rect: Rect): void {
  // White, so that the strip reads whatever lies under it. PDFs are light on white.
  builder.elements.push({ ...part(builder, name, "rectangle"), ...rect, backgroundColor: PAPER });
}

export function addLine(
  builder: Builder<PartSheet>,
  name: string,
  x: number,
  y: number,
  dx: number,
  dy: number,
): void {
  builder.elements.push({
    ...part(builder, name, "line"),
    x,
    y,
    width: Math.abs(dx),
    height: Math.abs(dy),
    points: [
      [0, 0],
      [dx, dy],
    ],
  });
}

/**
 * Adds a text part with its top-left corner at the given place, fitted into `maxWidth`, and
 * returns its height. Nothing is added for text that is blank.
 */
export function addText(
  builder: Builder<PartSheet>,
  name: string,
  text: string,
  at: { x: number; y: number },
  fontSize: number,
  maxWidth: number,
  maxLines: number,
): number {
  const { measure } = builder;
  const lines = fitText(text, Math.max(1, maxWidth), maxLines, (candidate) =>
    candidate === "" ? 0 : sizeOf(measure, candidate, fontSize).width,
  );
  if (lines.length === 0) return 0;
  const shown = lines.join("\n");
  const size = sizeOf(measure, shown, fontSize);
  builder.elements.push({
    ...part(builder, name, "text"),
    x: at.x,
    y: at.y,
    width: size.width,
    height: size.height,
    strokeWidth: 1,
    text: shown,
    originalText: shown,
    fontSize,
    // The clean font, whatever style the board is drawn in.
    fontFamily: FONT_FAMILY_CLEAN,
    textAlign: "left",
    verticalAlign: "top",
    containerId: null,
    lineHeight: size.lineHeight,
    autoResize: true,
  });
  return size.height;
}

interface Cell {
  readonly field: StripFieldName;
  readonly value: string;
  /** On paper, in millimetres. */
  readonly widthMm: number;
}

const present = (value: string | null): value is string => value !== null && value.trim() !== "";

/**
 * The cells of the strip, left to right. A field without a value has no cell, and the title
 * (with the project, when there is one) takes the room: the strip closes up (TTL-2).
 */
function stripCells(sheet: StripSheet, fields: StripFields, widthMm: number): Cell[] {
  const fixed: Cell[] = [];
  if (present(fields.number)) {
    fixed.push({ field: "number", value: fields.number, widthMm: TITLE_STRIP_CELL_MM.number });
  }
  fixed.push(
    { field: "revision", value: fields.revision, widthMm: TITLE_STRIP_CELL_MM.revision },
    { field: "date", value: fields.date, widthMm: TITLE_STRIP_CELL_MM.date },
    {
      field: "sheet",
      value: `${sheet.number} of ${sheet.total}`,
      widthMm: TITLE_STRIP_CELL_MM.sheet,
    },
  );
  if (present(fields.author)) {
    fixed.push({ field: "author", value: fields.author, widthMm: TITLE_STRIP_CELL_MM.author });
  }
  fixed.push({ field: "scale", value: NOT_TO_SCALE, widthMm: TITLE_STRIP_CELL_MM.scale });

  const stretch = Math.max(0, widthMm - fixed.reduce((sum, cell) => sum + cell.widthMm, 0));
  const cells: Cell[] = [];
  let titleMm = stretch;
  if (present(fields.project)) {
    const projectMm = stretch * TITLE_STRIP_PROJECT_SHARE;
    titleMm = stretch - projectMm;
    cells.push({ field: "project", value: fields.project, widthMm: projectMm });
  }
  cells.push({ field: "title", value: fields.title, widthMm: titleMm }, ...fixed);
  return cells;
}

/** Which fields wrap onto a second line before they are cut short. */
const WRAPPING: ReadonlySet<StripFieldName> = new Set(["project", "title", "number", "author"]);

function addStrip(builder: Builder, fields: StripFields, strip: Rect): void {
  const { sheet, mm } = builder;
  const padding = mm(TITLE_STRIP_CELL_PADDING_MM);
  const labelSize = ptToUnits(TITLE_STRIP_LABEL_PT) * sheet.scale;
  const valueSize = ptToUnits(TITLE_STRIP_VALUE_PT) * sheet.scale;

  addBox(builder, "frame", strip);
  // In millimetres on paper: the same cells whatever the sheet scale.
  const widthMm = strip.width / mm(1);
  let x = strip.x;
  stripCells(sheet, fields, widthMm).forEach((cell, index) => {
    const width = mm(cell.widthMm);
    if (index > 0) addLine(builder, `rule:${cell.field}`, x, strip.y, 0, strip.height);
    const room = width - 2 * padding;
    const top = strip.y + padding;
    const labelHeight = addText(
      builder,
      `label:${cell.field}`,
      STRIP_LABELS[cell.field],
      { x: x + padding, y: top },
      labelSize,
      room,
      1,
    );
    addText(
      builder,
      `field:${cell.field}`,
      cell.value,
      { x: x + padding, y: top + labelHeight },
      valueSize,
      room,
      WRAPPING.has(cell.field) ? TITLE_STRIP_MAX_LINES : 1,
    );
    x += width;
  });
}

/**
 * The revision table (TTL-1): headings and one row for each revision, the latest at the bottom,
 * standing on the right end of the strip. Without revisions it has its headings and one empty
 * row.
 */
function addRevisionTable(
  builder: Builder,
  revisions: readonly StripRevision[],
  strip: Rect,
): void {
  const { sheet, mm } = builder;
  const rows = revisions.slice(-REVISION_TABLE_MAX_ROWS);
  const rowCount = Math.max(1, rows.length);
  const rowHeight = mm(REVISION_TABLE_ROW_MM);
  const width = Math.min(strip.width, mm(REVISION_TABLE_MAX_WIDTH_MM));
  const height = rowHeight * (rowCount + 1);
  const table: Rect = { x: strip.x + strip.width - width, y: strip.y - height, width, height };
  const columns: Readonly<Record<RevisionColumn, { x: number; width: number }>> = {
    revision: { x: table.x, width: mm(REVISION_TABLE_COLUMN_MM.revision) },
    date: {
      x: table.x + mm(REVISION_TABLE_COLUMN_MM.revision),
      width: mm(REVISION_TABLE_COLUMN_MM.date),
    },
    description: {
      x: table.x + mm(REVISION_TABLE_COLUMN_MM.revision + REVISION_TABLE_COLUMN_MM.date),
      width: width - mm(REVISION_TABLE_COLUMN_MM.revision + REVISION_TABLE_COLUMN_MM.date),
    },
  };
  const padding = mm(TITLE_STRIP_CELL_PADDING_MM);
  const fontSize = ptToUnits(REVISION_TABLE_TEXT_PT) * sheet.scale;
  // One line of text, in the middle of its row.
  const lineHeight = sizeOf(builder.measure, REVISION_HEADINGS.revision, fontSize).height;
  const textTop = (row: number) => table.y + rowHeight * row + (rowHeight - lineHeight) / 2;
  const cellText = (name: string, column: RevisionColumn, row: number, text: string) =>
    addText(
      builder,
      name,
      text,
      { x: columns[column].x + padding, y: textTop(row) },
      fontSize,
      columns[column].width - 2 * padding,
      1,
    );

  addBox(builder, "rev:frame", table);
  addLine(builder, "rev:rule:date", columns.date.x, table.y, 0, table.height);
  addLine(builder, "rev:rule:description", columns.description.x, table.y, 0, table.height);
  for (const column of REVISION_COLUMNS) {
    cellText(`rev:head:${column}`, column, 0, REVISION_HEADINGS[column]);
  }
  for (let row = 1; row <= rowCount; row += 1) {
    addLine(builder, `rev:line:${row}`, table.x, table.y + rowHeight * row, table.width, 0);
    const revision = rows[row - 1];
    if (!revision) continue;
    cellText(`rev:cell:${row}:revision`, "revision", row, revision.label);
    cellText(`rev:cell:${row}:date`, "date", row, revision.date);
    cellText(`rev:cell:${row}:description`, "description", row, revision.description);
  }
}

/**
 * The elements of one sheet's title strip, in drawing order; none for the variant "none".
 * Undefined when the text cannot be measured yet.
 */
export function titleStripElements(
  sheet: StripSheet,
  fields: StripFields,
  variant: StripVariant,
  options: StripOptions,
): StripElement[] | undefined {
  if (variant === "none") return [];
  const mm = (value: number) => mmToUnits(value) * sheet.scale;
  const builder: Builder = {
    kind: "titleStrip",
    sheet,
    measure: options.measure,
    mm,
    elements: [],
  };
  const inset = mm(TITLE_STRIP_INSET_MM);
  const height = mm(TITLE_STRIP_HEIGHT_MM);
  const strip: Rect = {
    x: sheet.rect.x + inset,
    y: sheet.rect.y + sheet.rect.height - inset - height,
    width: sheet.rect.width - 2 * inset,
    height,
  };
  return unlessUnmeasurable(() => {
    addStrip(builder, fields, strip);
    if (variant === "minimal-with-revisions" && sheet.number === 1) {
      addRevisionTable(builder, options.revisions ?? [], strip);
    }
    return builder.elements;
  });
}
