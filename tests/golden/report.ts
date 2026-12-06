import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import type { PageDifference } from "./compare.ts";

/**
 * The fidelity report: for every page of every scene the canvas, the PDF and their difference,
 * side by side, with the numbers the suite judged them by. It is written to `golden-report/`
 * and uploaded by CI on every run (docs/TESTING.md).
 */
export const REPORT_DIR = new URL("../../golden-report/", import.meta.url);

/** One line of text as the canvas places it and as the PDF holds it. */
export interface TextFinding {
  readonly elementId: string;
  readonly line: string;
  /** Null when the line was not found in the PDF as text. */
  readonly offsetPt: number | null;
  readonly found: string | null;
}

export interface PageResult {
  readonly number: number;
  readonly paper: string;
  readonly differingShare: number;
  readonly regionShare: number;
  readonly regionBox: PageDifference["regionBox"];
  readonly textLines: number;
  readonly textProblems: readonly TextFinding[];
  readonly largestTextOffsetPt: number;
  /** How many elements each emitter drew. */
  readonly emitters: Readonly<Record<string, number>>;
  /** The largest difference in the amount drawn where one element is, as a share. */
  readonly largestInkDifference: number;
  /** The elements where the canvas and the PDF have more or less drawn than the limit allows. */
  readonly inkProblems: readonly string[];
  /** The elements that were drawn as pictures, each with the reason. */
  readonly pictures: readonly string[];
}

export interface SceneResult {
  readonly name: string;
  readonly covers: string;
  readonly engine: string;
  readonly bytes: number;
  readonly buildMs: number;
  readonly pages: readonly PageResult[];
}

export function sceneDir(name: string): URL {
  return new URL(`${name}/`, REPORT_DIR);
}

export function writeScene(
  result: SceneResult,
  pictures: readonly { page: number; canvas: Buffer; pdf: Buffer; difference: Buffer }[],
  pdf: Buffer,
): void {
  const dir = sceneDir(result.name);
  mkdirSync(dir, { recursive: true });
  for (const picture of pictures) {
    writeFileSync(new URL(`page-${picture.page}-canvas.png`, dir), picture.canvas);
    writeFileSync(new URL(`page-${picture.page}-pdf.png`, dir), picture.pdf);
    writeFileSync(new URL(`page-${picture.page}-difference.png`, dir), picture.difference);
  }
  writeFileSync(new URL(`${result.name}.pdf`, dir), pdf);
  writeFileSync(new URL("result.json", dir), JSON.stringify(result, null, 1));
}

/** Playwright's global setup: every run starts with an empty report. */
export default function clearReport(): void {
  rmSync(REPORT_DIR, { recursive: true, force: true });
  mkdirSync(REPORT_DIR, { recursive: true });
}
