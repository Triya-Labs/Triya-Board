/**
 * The metadata that makes an ordinary Excalidraw element one of Triya Board's own
 * (ARCHITECTURE §6.1, ANN-3). It lives in `element.customData.triya`. Plain Excalidraw ignores
 * it, so a board stays a normal drawing there (EXP-4).
 *
 * The types are part of the open format: change them only by adding optional fields, or by a new
 * `v`. An element whose metadata this version does not understand is left exactly as it is.
 */

export const SHEET_SIZES = ["A4", "A3", "A2", "Letter", "Tabloid"] as const;
export type SheetSize = (typeof SHEET_SIZES)[number];

export const SHEET_ORIENTATIONS = ["portrait", "landscape"] as const;
export type SheetOrientation = (typeof SHEET_ORIENTATIONS)[number];

/** A sheet: a native frame that stands for one page of paper (SHT-1). */
export interface SheetMeta {
  readonly v: 1;
  readonly kind: "sheet";
  readonly size: SheetSize;
  readonly orientation: SheetOrientation;
  /** Where the sheet comes in the sheet list. Lower is earlier; it need not be gap-free (SHT-4). */
  readonly order: number;
  /** A paper size that is not one of the named ones, for a sheet made from a PDF page (Phase 7). */
  readonly paper?: { readonly widthPt: number; readonly heightPt: number };
  readonly source?: "pdf";
}

/** The picture of a PDF page behind a sheet (Phase 7). */
export interface SheetBackgroundMeta {
  readonly v: 1;
  readonly kind: "sheetBackground";
  readonly sheetId: string;
}

/** One generated part of a title strip or stamp (Phase 4). */
export interface SheetPartMeta {
  readonly v: 1;
  readonly kind: "titleStrip" | "stamp";
  readonly sheetId: string;
  /** "frame", "field:revision", … */
  readonly part: string;
}

/** An annotation shape (Phase 10). */
export interface AnnotationMeta {
  readonly v: 1;
  readonly kind: "dimension" | "leader" | "revcloud" | "balloon";
  readonly role?: string;
  readonly n?: number;
}

export type TriyaMeta = SheetMeta | SheetBackgroundMeta | SheetPartMeta | AnnotationMeta;
export type TriyaKind = TriyaMeta["kind"];

/** The least of an element that the metadata functions need. */
export interface MetaCarrier {
  readonly type: string;
  readonly customData?: Readonly<Record<string, unknown>> | undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isOneOf<T extends string>(list: readonly T[], value: unknown): value is T {
  return typeof value === "string" && (list as readonly string[]).includes(value);
}

const isPositive = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value > 0;

function parseSheet(raw: Record<string, unknown>): SheetMeta | undefined {
  if (!isOneOf(SHEET_SIZES, raw.size) || !isOneOf(SHEET_ORIENTATIONS, raw.orientation)) {
    return undefined;
  }
  if (typeof raw.order !== "number" || !Number.isFinite(raw.order)) return undefined;
  if (raw.paper !== undefined) {
    if (!isRecord(raw.paper) || !isPositive(raw.paper.widthPt) || !isPositive(raw.paper.heightPt)) {
      return undefined;
    }
  }
  if (raw.source !== undefined && raw.source !== "pdf") return undefined;
  return raw as unknown as SheetMeta;
}

const PART_KINDS = ["titleStrip", "stamp"] as const;
const ANNOTATION_KINDS = ["dimension", "leader", "revcloud", "balloon"] as const;

/**
 * The element's Triya Board metadata, or undefined when it has none or carries something this
 * version does not understand (a newer `v`, an unknown kind, a damaged record). Undefined means
 * "an ordinary element": nothing in the app may then treat it as its own.
 */
export function readTriyaMeta(element: MetaCarrier): TriyaMeta | undefined {
  const raw = element.customData?.triya;
  if (!isRecord(raw) || raw.v !== 1) return undefined;
  if (raw.kind === "sheet") return parseSheet(raw);
  if (raw.kind === "sheetBackground") {
    return typeof raw.sheetId === "string" ? (raw as unknown as SheetBackgroundMeta) : undefined;
  }
  if (isOneOf(PART_KINDS, raw.kind)) {
    return typeof raw.sheetId === "string" && typeof raw.part === "string"
      ? (raw as unknown as SheetPartMeta)
      : undefined;
  }
  if (isOneOf(ANNOTATION_KINDS, raw.kind)) return raw as unknown as AnnotationMeta;
  return undefined;
}

/** The sheet metadata of an element that is a sheet: a native frame that carries it. */
export function readSheetMeta(element: MetaCarrier): SheetMeta | undefined {
  if (element.type !== "frame") return undefined;
  const meta = readTriyaMeta(element);
  return meta?.kind === "sheet" ? meta : undefined;
}

/** `customData` with the metadata set, keeping whatever else the element carries there. */
export function withTriyaMeta(
  customData: Readonly<Record<string, unknown>> | undefined,
  meta: TriyaMeta,
): Record<string, unknown> {
  return { ...customData, triya: meta };
}
