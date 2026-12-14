import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { boardPath, chooseFromPdfMenu } from "./canvas.ts";
import { closeDock } from "./dock.ts";
import { press } from "./fixtures.ts";
import { storedRows } from "./home.ts";

/**
 * Helpers for the title strip (TTL-1 … TTL-3). A strip is ordinary elements on the canvas that
 * carry `customData.triya.kind === "titleStrip"` and the name of the part they are; the specs
 * read them through the canvas hook and, for what is kept, from the app's own database.
 */

export interface StripPart {
  readonly id: string;
  readonly part: string;
  readonly sheetId: string;
  readonly type: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly locked: boolean;
  readonly frameId: string | null;
  readonly groupIds: readonly string[];
  readonly version: number;
  readonly text?: string;
  readonly fontFamily?: number;
  readonly fontSize?: number;
}

type Raw = Record<string, unknown> & {
  customData?: { triya?: { kind?: string; part?: string; sheetId?: string } };
};

function toStripParts(elements: readonly Raw[]): StripPart[] {
  const parts: StripPart[] = [];
  for (const element of elements) {
    const triya = element.customData?.triya;
    if (triya?.kind !== "titleStrip" || element.isDeleted === true) continue;
    parts.push({
      id: String(element.id),
      part: String(triya.part),
      sheetId: String(triya.sheetId),
      type: String(element.type),
      x: Number(element.x),
      y: Number(element.y),
      width: Number(element.width),
      height: Number(element.height),
      locked: element.locked === true,
      frameId: (element.frameId as string | null | undefined) ?? null,
      groupIds: (element.groupIds as string[] | undefined) ?? [],
      version: Number(element.version),
      ...(typeof element.text === "string" ? { text: element.text } : {}),
      ...(typeof element.fontFamily === "number" ? { fontFamily: element.fontFamily } : {}),
      ...(typeof element.fontSize === "number" ? { fontSize: element.fontSize } : {}),
    });
  }
  return parts;
}

/** Every strip part on the canvas, in drawing order. */
export async function stripParts(page: Page): Promise<StripPart[]> {
  const elements = await page.evaluate(() => {
    const canvas = window.__triyaCanvas;
    if (!canvas) throw new Error("The canvas test hook is missing");
    return canvas.getElements() as unknown as Record<string, unknown>[];
  });
  return toStripParts(elements);
}

/** The strip parts in the open board's stored draft. */
export async function storedStripParts(page: Page): Promise<StripPart[]> {
  const boardId = boardPath(page).replace("/b/", "");
  const draft = (await storedRows(page, "drafts")).find((row) => row.boardId === boardId);
  return toStripParts((draft?.elements ?? []) as Raw[]);
}

/** What one sheet's strip says: the text of each of its text parts, by part name. */
export async function stripTexts(page: Page, sheetId: string): Promise<Record<string, string>> {
  const texts: Record<string, string> = {};
  for (const part of await stripParts(page)) {
    if (part.sheetId === sheetId && part.text !== undefined) texts[part.part] = part.text;
  }
  return texts;
}

/** The values of one sheet's strip, by field: `{ title: "…", sheet: "1 of 2", … }`. */
export async function stripFields(page: Page, sheetId: string): Promise<Record<string, string>> {
  const fields: Record<string, string> = {};
  for (const [part, text] of Object.entries(await stripTexts(page, sheetId))) {
    if (part.startsWith("field:")) fields[part.replace("field:", "")] = text;
  }
  return fields;
}

/** Today's date as the strip writes it, in the browser's own time zone. */
export async function todayOnStrip(page: Page): Promise<string> {
  return page.evaluate(() => {
    const now = new Date();
    const two = (value: number) => String(value).padStart(2, "0");
    return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
  });
}

export const authorDialog = (page: Page) => page.getByTestId("author-dialog");

/**
 * Skips the question for the author's name if it is up. It comes up once on a device, with the
 * first strip (TTL-3), in the same step that places the sheet; specs that are about something
 * else skip it and go on.
 */
export async function skipAuthorPrompt(page: Page): Promise<void> {
  if ((await authorDialog(page).count()) === 0) return;
  await press(page, page.getByTestId("author-skip"));
  await expect(authorDialog(page)).toHaveCount(0);
}

/** Answers the question for the author's name, which must be up. */
export async function answerAuthorPrompt(page: Page, name: string): Promise<void> {
  await expect(authorDialog(page)).toBeVisible();
  await page.getByTestId("author-name").fill(name);
  await press(page, page.getByTestId("author-save"));
  await expect(authorDialog(page)).toHaveCount(0);
}

export type StripVariantName = "none" | "minimal" | "minimal-with-revisions";

/** Chooses the board's title strip in the dock's Sheets tab, and closes the dock again. */
export async function chooseStripVariant(page: Page, variant: StripVariantName): Promise<void> {
  const panel = page.getByTestId("sheet-panel");
  if (!(await panel.isVisible())) await chooseFromPdfMenu(page, "sheets");
  await expect(panel).toBeVisible();
  await press(page, page.getByTestId(`strip-${variant}`));
  await expect(page.getByTestId("strip-variant")).toHaveAttribute("data-variant", variant);
  await closeDock(page);
  await expect(page.getByTestId("sheet-panel")).toHaveCount(0);
}

/** The author's name as this device has it: a name, null for "none given", undefined for "never asked". */
export async function storedAuthor(page: Page): Promise<string | null | undefined> {
  const settings = await storedRows(page, "settings");
  const row = settings.find((setting) => setting.key === "authorName");
  return row === undefined ? undefined : (row.value as string | null);
}

/**
 * Waits until the open board's stored draft holds the title strips the canvas shows, each part
 * at the version the canvas has, and returns them. A strip can reach the canvas a moment after
 * its sheet (it waits for its font), so "the sheets are stored" does not say this.
 */
export async function waitForStoredStrips(page: Page): Promise<StripPart[]> {
  const listed = (parts: readonly StripPart[]) =>
    parts.map((part) => `${part.id}@${part.version}`).join(" ");
  await expect
    .poll(
      async () => {
        const shown = listed(await stripParts(page));
        return shown !== "" && shown === listed(await storedStripParts(page));
      },
      { message: "the title strips are in storage" },
    )
    .toBe(true);
  return storedStripParts(page);
}
