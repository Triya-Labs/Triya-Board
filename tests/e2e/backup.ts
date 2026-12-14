import type { Locator, Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { unzipSync, zipSync } from "fflate";
import { press } from "./fixtures.ts";
import { downloadFrom } from "./revisions.ts";

/**
 * Helpers for backup, export and import (STO-3, STO-5, EXP-2, EXP-3). The zip a test gets is
 * read here, in Node, with the same zip library the app uses.
 */

declare global {
  interface Window {
    /** What `navigator.storage.estimate()` answers in a test (STO-5). */
    __triyaEstimate?: { usage?: number; quota?: number } | null;
    /** The bytes a fake save picker was given, base64, chunk by chunk. */
    __triyaPicked?: { name: string; chunks: string[]; closed: boolean };
  }
}

/**
 * Takes the File System Access save picker away, so that an export is a download, as on iPad
 * Safari. Headless Chromium has the picker but no one to answer it.
 */
export async function withoutSavePicker(page: Page): Promise<void> {
  await page.addInitScript(() => {
    Object.defineProperty(window, "showSaveFilePicker", { value: undefined, configurable: true });
  });
}

/** A save picker that answers at once and keeps what is written to it. */
export async function withFakeSavePicker(page: Page, name: string): Promise<void> {
  await page.addInitScript((fileName) => {
    const toBase64 = (bytes: Uint8Array) => {
      let text = "";
      for (const byte of bytes) text += String.fromCharCode(byte);
      return btoa(text);
    };
    Object.defineProperty(window, "showSaveFilePicker", {
      configurable: true,
      value: async () => {
        const picked = { name: fileName, chunks: [] as string[], closed: false };
        window.__triyaPicked = picked;
        return {
          name: fileName,
          createWritable: async () => ({
            write: async (chunk: Uint8Array) => void picked.chunks.push(toBase64(chunk)),
            close: async () => {
              picked.closed = true;
            },
            abort: async () => undefined,
          }),
        };
      },
    });
  }, name);
}

/** What the fake save picker was given, once the file is closed. */
export async function pickedFile(page: Page): Promise<Buffer> {
  await expect.poll(() => page.evaluate(() => window.__triyaPicked?.closed ?? false)).toBe(true);
  const chunks = await page.evaluate(() => window.__triyaPicked?.chunks ?? []);
  return Buffer.concat(chunks.map((chunk) => Buffer.from(chunk, "base64")));
}

/**
 * Makes `navigator.storage.estimate()` answer with these numbers, on this page and after every
 * reload. `null` answers with no estimate at all.
 */
export async function mockStorageEstimate(
  page: Page,
  estimate: { usage?: number; quota?: number } | null,
): Promise<void> {
  const install = (value: { usage?: number; quota?: number } | null) => {
    window.__triyaEstimate = value;
    const proto = StorageManager.prototype as StorageManager & { __mocked?: boolean };
    if (proto.__mocked) return;
    proto.__mocked = true;
    Object.defineProperty(proto, "estimate", {
      configurable: true,
      writable: true,
      value: async () => (window.__triyaEstimate === null ? {} : window.__triyaEstimate),
    });
  };
  await page.addInitScript(install, estimate);
  await page.evaluate(install, estimate).catch(() => undefined);
}

/** The status control, wherever it is on screen. */
export const backupStatus = (page: Page): Locator => page.getByTestId("backup-status");
export const storageMeter = (page: Page): Locator => page.getByTestId("storage-meter");

/** Waits until the status says `state`: `never`, `changes` or `backed-up`. */
export async function expectBackupState(page: Page, state: string): Promise<void> {
  await expect(backupStatus(page)).toHaveAttribute("data-state", state);
}

export async function openBackupDialog(page: Page): Promise<Locator> {
  await press(page, backupStatus(page));
  const dialog = page.getByTestId("backup-dialog");
  await expect(dialog).toBeVisible();
  return dialog;
}

/** A zip's entries by path, folders (ending in `/`) included. */
/**
 * Puts off the backup reminder (STO-3), which a test that moves the clock on by a week or more
 * meets. On an iPad it is a dialog in front of everything, so it has to be answered.
 */
export async function putOffBackupReminder(page: Page): Promise<void> {
  const reminder = page.getByTestId("backup-reminder");
  await expect(reminder).toBeVisible();
  await press(page, page.getByTestId("reminder-later"));
  await expect(reminder).toHaveCount(0);
}

export type ZipEntries = Map<string, Uint8Array>;

export function unzip(bytes: Uint8Array): ZipEntries {
  return new Map(Object.entries(unzipSync(bytes)));
}

export function zip(entries: Record<string, Uint8Array | string>): Buffer {
  const encoded = Object.fromEntries(
    Object.entries(entries).map(([path, data]) => [
      path,
      typeof data === "string" ? new TextEncoder().encode(data) : data,
    ]),
  );
  return Buffer.from(zipSync(encoded));
}

export const json = (entries: ZipEntries, path: string): Record<string, unknown> =>
  JSON.parse(new TextDecoder().decode(entries.get(path)));

/** Runs an action that exports, and returns the zip's name and entries. */
export async function exportedZip(
  page: Page,
  action: () => Promise<void>,
): Promise<{ fileName: string; entries: ZipEntries }> {
  const { fileName, bytes } = await downloadFrom(page, action);
  return { fileName, entries: unzip(bytes) };
}

/** "Back up everything" from the backup dialog. */
export async function backUpEverything(page: Page) {
  await openBackupDialog(page);
  const result = await exportedZip(page, () => press(page, page.getByTestId("backup-everything")));
  await expect(page.getByTestId("export-progress")).toHaveCount(0);
  return result;
}

/** Chooses a zip to import, as the file picker in the backup dialog would. */
export async function chooseZipToImport(page: Page, bytes: Buffer, name: string): Promise<void> {
  await openBackupDialog(page);
  const chooser = page.waitForEvent("filechooser");
  await chooseImport(page, "zip");
  await (await chooser).setFiles({ name, mimeType: "application/zip", buffer: bytes });
}

/** "Import backup" in the open backup dialog, then "ZIP file…" or "Folder…" (UI-17). */
export async function chooseImport(page: Page, kind: "zip" | "folder"): Promise<void> {
  await press(page, page.getByTestId("import-backup"));
  const menu = page.getByTestId("import-menu");
  await expect(menu).toBeVisible();
  await press(page, menu.getByTestId(`menu-import-${kind}`));
}
