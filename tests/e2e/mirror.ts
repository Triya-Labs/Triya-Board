import type { BrowserContext, Locator, Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { backupStatus, openBackupDialog } from "./backup.ts";
import { press } from "./fixtures.ts";

/**
 * Helpers for the folder mirror (STO-2). A real folder cannot be picked in an automated test, so
 * the folder picker is replaced by one that answers at once with a folder of the browser's
 * private file system (OPFS), which has the same interface as a folder on disk. Whether the
 * browser still allows writing to it is answered by the test, through local storage, so that it
 * holds across reloads as a browser's permission does.
 */

/** The folder the fake picker hands over, at the top of the private file system. */
export const PICKED_FOLDER = "Picked folder";
export const MIRROR_ROOT = "Triya Board";
export const MANIFEST = `${MIRROR_ROOT}/.triya-mirror.json`;

const PERMISSION_KEY = "triya-test-permission";
const GRANT_KEY = "triya-test-grant";

/**
 * Gives every page of the context a folder picker that hands over `Picked folder` of the private
 * file system, and lets the test answer the browser's permission questions.
 */
export async function withMirrorFolder(context: BrowserContext): Promise<void> {
  await context.addInitScript(
    ({ folder, permissionKey, grantKey }) => {
      Object.defineProperty(window, "showDirectoryPicker", {
        configurable: true,
        value: async () => {
          const root = await navigator.storage.getDirectory();
          return root.getDirectoryHandle(folder, { create: true });
        },
      });
      const proto = FileSystemHandle.prototype as FileSystemHandle & {
        queryPermission?: unknown;
        requestPermission?: unknown;
      };
      Object.defineProperty(proto, "queryPermission", {
        configurable: true,
        value: async () => localStorage.getItem(permissionKey) ?? "granted",
      });
      Object.defineProperty(proto, "requestPermission", {
        configurable: true,
        value: async () => {
          const answer = localStorage.getItem(grantKey) ?? "granted";
          if (answer === "granted") localStorage.setItem(permissionKey, "granted");
          return answer;
        },
      });
    },
    { folder: PICKED_FOLDER, permissionKey: PERMISSION_KEY, grantKey: GRANT_KEY },
  );
}

/** What the browser answers when the app asks whether it may still write to the folder. */
export async function setFolderPermission(
  page: Page,
  answer: "granted" | "prompt" | "denied",
): Promise<void> {
  await page.evaluate(({ key, value }) => localStorage.setItem(key, value), {
    key: PERMISSION_KEY,
    value: answer,
  });
}

export interface MirroredFile {
  readonly size: number;
  readonly modified: number;
  /** The bytes, base64. */
  readonly data: string;
}

export interface MirrorTree {
  /** Files by path from the picked folder, `Triya Board/…`. */
  readonly files: Record<string, MirroredFile>;
  readonly dirs: string[];
}

/**
 * Everything in the picked folder, read from the private file system. A reading that meets a file
 * as the mirror replaces or removes it is taken again.
 */
export async function mirrorTree(page: Page): Promise<MirrorTree> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await readMirrorTree(page);
    } catch (error) {
      if (attempt >= 10) throw error;
      await page.waitForTimeout(100);
    }
  }
}

async function readMirrorTree(page: Page): Promise<MirrorTree> {
  return page.evaluate(async (folder) => {
    const files: Record<string, { size: number; modified: number; data: string }> = {};
    const dirs: string[] = [];
    const root = await navigator.storage.getDirectory();
    let picked: FileSystemDirectoryHandle;
    try {
      picked = await root.getDirectoryHandle(folder);
    } catch {
      return { files, dirs };
    }
    type Entries = AsyncIterable<[string, FileSystemDirectoryHandle | FileSystemFileHandle]>;
    const walk = async (dir: FileSystemDirectoryHandle, path: string) => {
      for await (const [name, handle] of (dir as unknown as { entries(): Entries }).entries()) {
        const entryPath = path === "" ? name : `${path}/${name}`;
        if (handle.kind === "directory") {
          dirs.push(entryPath);
          await walk(handle, entryPath);
        } else {
          const file = await handle.getFile();
          const bytes = new Uint8Array(await file.arrayBuffer());
          let binary = "";
          for (let at = 0; at < bytes.length; at += 0x8000) {
            binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
          }
          files[entryPath] = { size: file.size, modified: file.lastModified, data: btoa(binary) };
        }
      }
    };
    await walk(picked, "");
    return { files, dirs: dirs.sort() };
  }, PICKED_FOLDER);
}

export const text = (file: MirroredFile | undefined): string =>
  file ? Buffer.from(file.data, "base64").toString("utf8") : "";

/** The mirror's bookkeeping file as it is now, or "" when there is none. */
export async function manifestText(page: Page): Promise<string> {
  return text((await mirrorTree(page)).files[MANIFEST]);
}

/** Waits until the mirror's bookkeeping file differs from `before`: a run has written. */
export async function waitForMirrorRun(page: Page, before: string): Promise<void> {
  await expect
    .poll(() => manifestText(page), { message: "the mirror was written", timeout: 20_000 })
    .not.toBe(before);
}

export const mirrorSection = (page: Page): Locator => page.getByTestId("mirror-section");

/**
 * Links the picked folder from the backup dialog and waits for the first full write: the status
 * then says the mirror is current and everything is backed up.
 */
export async function linkMirror(page: Page): Promise<void> {
  await openBackupDialog(page);
  await expect(mirrorSection(page)).toHaveAttribute("data-mirror", "off");
  await press(page, page.getByTestId("mirror-link"));
  await expect(page.getByTestId("backup-dialog")).toBeVisible();
  await expect(mirrorSection(page)).toHaveAttribute("data-mirror", "current");
  await expect
    .poll(() => manifestText(page), { message: "the first mirror run finished", timeout: 20_000 })
    .not.toBe("");
  await expect(backupStatus(page)).toHaveAttribute("data-state", "backed-up", { timeout: 20_000 });
  await press(page, page.getByTestId("backup-dialog-close"));
  await expect(page.getByTestId("backup-dialog")).toHaveCount(0);
}

/** The paths of the files whose content or modification time differ between two readings. */
export function changedFiles(before: MirrorTree, after: MirrorTree): string[] {
  const paths = new Set([...Object.keys(before.files), ...Object.keys(after.files)]);
  return [...paths]
    .filter((path) => {
      const a = before.files[path];
      const b = after.files[path];
      return !a || !b || a.data !== b.data || a.modified !== b.modified;
    })
    .sort();
}
