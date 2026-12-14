import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { andWaitForSave, drawShape, elementTypes, openEditor } from "./canvas.ts";
import { expect, press, test } from "./fixtures.ts";
import { openTrash, trashEntry, treeOutline, treeRow } from "./home.ts";

/**
 * STO-7, the upgrade rehearsal: browser storage as the Phase 2 build left it, after a person had
 * used it, opened by this build. The fixture is captured from the real Phase 2 build, see
 * tests/fixtures/phase-2-database/.
 */

interface CapturedStore {
  readonly name: string;
  readonly keyPath: string | string[] | null;
  readonly autoIncrement: boolean;
  readonly indexes: readonly {
    readonly name: string;
    readonly keyPath: string | string[];
    readonly unique: boolean;
    readonly multiEntry: boolean;
  }[];
  readonly records: readonly { readonly key?: IDBValidKey; readonly value: unknown }[];
}

interface Captured {
  readonly capturedFrom: string;
  readonly databases: readonly {
    readonly name: string;
    readonly version: number;
    readonly stores: readonly CapturedStore[];
  }[];
  readonly localStorage: Record<string, string>;
}

const CAPTURED = JSON.parse(
  readFileSync(
    new URL("../fixtures/phase-2-database/phase-2-database.json", import.meta.url),
    "utf8",
  ),
) as Captured;

/**
 * The newest time any captured record holds, other than when the Trash will empty an entry:
 * about when the Phase 2 build was last used.
 */
function newestCapturedTime(value: unknown): number {
  if (Array.isArray(value)) return Math.max(0, ...value.map(newestCapturedTime));
  if (value && typeof value === "object") {
    return Math.max(
      0,
      ...Object.entries(value).map(([key, inner]) =>
        key.endsWith("At") && key !== "expiresAt" && typeof inner === "number"
          ? inner
          : newestCapturedTime(inner),
      ),
    );
  }
  return 0;
}

/**
 * The browser's clock while the captured storage is opened: an hour after the Phase 2 build was
 * last used, as for someone who upgrades that day. On the real date the captured work keeps
 * getting older, and once it is a week old the backup reminder (STO-3) comes up over the home
 * screen, as a dialog on an iPad. That is right for such a device, but it is not what this check
 * is about, and it would make the check depend on the day it runs.
 */
const UPGRADED_AT = newestCapturedTime(CAPTURED.databases) + 60 * 60 * 1000;

const RESTORE_PATH = "/__sto-7-restore";
const FIRST_BOARD = "86016c51-396e-4565-bd6b-9fa85063c8d6";
const WALL_SECTION = "451ae853-1cb0-4bbf-968c-ac4a0ba02a5c";

/**
 * Puts the captured storage into the browser on the app's own origin, from a blank page the test
 * serves itself, so nothing of this build runs before the old data is in place. The Trash entries
 * are moved forward to keep the age they had when captured: the app empties a Trash entry after
 * 30 days, and the fixture would otherwise age out of the test.
 */
async function restorePhase2Storage(page: Page): Promise<void> {
  await page.route(`**${RESTORE_PATH}`, (route) =>
    route.fulfill({ contentType: "text/html", body: "<!doctype html><title>Restore</title>" }),
  );
  await page.goto(RESTORE_PATH);
  // Handed over as text: Playwright's typing of a serialisable argument gives up on this shape.
  await page.evaluate(async (capturedText: string) => {
    const captured = JSON.parse(capturedText) as Captured;
    const decode = (value: unknown): unknown => {
      if (Array.isArray(value)) return value.map(decode);
      if (value && typeof value === "object") {
        const entries = Object.entries(value);
        const [first] = entries;
        if (entries.length === 1 && first?.[0] === "$arrayBuffer") {
          const binary = atob(String(first[1]));
          const bytes = new Uint8Array(binary.length);
          for (let at = 0; at < binary.length; at++) bytes[at] = binary.charCodeAt(at);
          return bytes.buffer;
        }
        return Object.fromEntries(entries.map(([key, inner]) => [key, decode(inner)]));
      }
      return value;
    };
    const finished = (transaction: IDBTransaction) =>
      new Promise<void>((resolve, reject) => {
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error);
        transaction.onabort = () => reject(transaction.error);
      });

    const trash = captured.databases
      .flatMap((database) => database.stores)
      .find((store) => store.name === "trash");
    const trashedAt = trash?.records.map(
      (record) => (record.value as { trashedAt: number }).trashedAt,
    );
    const shift = trashedAt && trashedAt.length > 0 ? Date.now() - Math.max(...trashedAt) : 0;

    for (const database of captured.databases) {
      const open = indexedDB.open(database.name, database.version);
      open.onupgradeneeded = () => {
        for (const store of database.stores) {
          const created = open.result.createObjectStore(store.name, {
            keyPath: store.keyPath,
            autoIncrement: store.autoIncrement,
          });
          for (const index of store.indexes) {
            created.createIndex(index.name, index.keyPath, {
              unique: index.unique,
              multiEntry: index.multiEntry,
            });
          }
        }
      };
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        open.onsuccess = () => resolve(open.result);
        open.onerror = () => reject(open.error);
      });
      const names = database.stores.map((store) => store.name);
      const transaction = db.transaction(names, "readwrite");
      for (const store of database.stores) {
        for (const record of store.records) {
          const value = decode(record.value) as Record<string, unknown>;
          if (store.name === "trash") {
            value.trashedAt = (value.trashedAt as number) + shift;
            value.expiresAt = (value.expiresAt as number) + shift;
          }
          if (record.key === undefined) transaction.objectStore(store.name).put(value);
          else transaction.objectStore(store.name).put(value, record.key);
        }
      }
      await finished(transaction);
      db.close();
    }
    for (const [key, value] of Object.entries(captured.localStorage)) {
      window.localStorage.setItem(key, value);
    }
  }, JSON.stringify(CAPTURED));
  await page.unroute(`**${RESTORE_PATH}`);
}

/**
 * The captured records that this build no longer has exactly as they were, by store and key. The
 * Trash dates are left out, see restorePhase2Storage, and only the time an entry is kept compared.
 */
async function changedRecords(page: Page, stores: readonly string[]): Promise<string[]> {
  return page.evaluate(
    async ({ capturedText, stores }) => {
      const captured = JSON.parse(capturedText) as Captured;
      const database = captured.databases.find((candidate) => candidate.name === "triya-g1");
      if (!database) throw new Error("The fixture has no triya-g1");
      const open = indexedDB.open("triya-g1");
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        open.onsuccess = () => resolve(open.result);
        open.onerror = () => reject(open.error);
      });
      // Binary data is compared as base64, the way the fixture holds it.
      const encode = (value: unknown): unknown => {
        if (value instanceof ArrayBuffer) {
          let binary = "";
          for (const byte of new Uint8Array(value)) binary += String.fromCharCode(byte);
          return { $arrayBuffer: btoa(binary) };
        }
        if (Array.isArray(value)) return value.map(encode);
        if (value && typeof value === "object") {
          return Object.fromEntries(
            Object.entries(value).map(([key, inner]) => [key, encode(inner)]),
          );
        }
        return value;
      };
      const canonical = (value: unknown): string =>
        JSON.stringify(value, (_key, inner: unknown) =>
          inner && typeof inner === "object" && !Array.isArray(inner)
            ? Object.fromEntries(Object.entries(inner).sort(([a], [b]) => (a < b ? -1 : 1)))
            : inner,
        );
      const changed: string[] = [];
      for (const name of stores) {
        const store = database.stores.find((candidate) => candidate.name === name);
        if (!store || typeof store.keyPath !== "string") throw new Error(`No store ${name}`);
        for (const record of store.records) {
          const key = (record.value as Record<string, IDBValidKey>)[store.keyPath];
          if (key === undefined) throw new Error(`A ${name} record without its key`);
          const request = db.transaction(name).objectStore(name).get(key);
          const now = await new Promise<unknown>((resolve, reject) => {
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
          });
          if (now === undefined) {
            changed.push(`${name} ${String(key)}: gone`);
            continue;
          }
          const was = { ...(record.value as Record<string, unknown>) };
          const is = encode(now) as Record<string, unknown>;
          if (name === "trash") {
            // The restore moved the Trash dates forward; how long the entry is kept must not change.
            const kept = (entry: Record<string, unknown>) =>
              (entry.expiresAt as number) - (entry.trashedAt as number);
            if (kept(is) !== kept(was)) changed.push(`${name} ${String(key)}: kept for longer`);
            for (const entry of [was, is]) {
              delete entry.trashedAt;
              delete entry.expiresAt;
            }
          }
          if (canonical(is) !== canonical(was)) changed.push(`${name} ${String(key)}: changed`);
        }
      }
      db.close();
      return changed;
    },
    { capturedText: JSON.stringify(CAPTURED), stores },
  );
}

test.describe("STO-7: data stored by the Phase 2 build opens in this build with nothing lost", () => {
  test.beforeEach(async ({ page }) => {
    await page.clock.setSystemTime(UPGRADED_AT);
    await restorePhase2Storage(page);
  });

  test("the home screen shows every project, folder and board, folded as it was left", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page.getByTestId("home")).toBeVisible();
    await expect(treeRow(page, "board", "HW-010 Wall section")).toBeVisible();
    expect(await treeOutline(page)).toEqual([
      "Unfiled",
      "  Untitled sketch",
      "Harbour works",
      "  [Quay wall]",
      "    [Bollards]",
      "      HW-001 Bollard layout",
      "    HW-010 Wall section",
      "Pump house",
    ]);

    // Opening the app wrote over nothing the old build had stored.
    expect(
      await changedRecords(page, ["projects", "folders", "boards", "drafts", "blobs", "trash"]),
    ).toEqual([]);

    // The folded project opens, and shows the board that was in it.
    await press(page, treeRow(page, "project", "Pump house").getByTestId("tree-toggle"));
    await expect(treeRow(page, "board", "PH-001 Sump sketch")).toBeVisible();
  });

  test("a board drawn on in Phase 2 opens with its picture and text, and can be drawn on", async ({
    page,
  }) => {
    await openEditor(page, `/b/${FIRST_BOARD}`);
    expect(await elementTypes(page)).toEqual(["rectangle", "text", "image"]);
    await expect
      .poll(() => page.evaluate(() => Object.keys(window.__triyaCanvas?.getFiles() ?? {}).length))
      .toBe(1);
    const texts = await page.evaluate(() =>
      (window.__triyaCanvas?.getElements() ?? []).flatMap((element) =>
        element.type === "text" ? [element.text] : [],
      ),
    );
    expect(texts).toEqual(["First sketch, kept since Phase 2"]);

    await andWaitForSave(page, () =>
      drawShape(page, "ellipse", { x: 0.3, y: 0.3 }, { x: 0.4, y: 0.4 }),
    );
    await page.reload();
    await openEditor(page, `/b/${FIRST_BOARD}`);
    expect(await elementTypes(page)).toEqual(["rectangle", "text", "image", "ellipse"]);

    // A numbered board in a nested folder keeps its drawing too.
    await openEditor(page, `/b/${WALL_SECTION}`);
    expect(await elementTypes(page)).toEqual(["diamond"]);
  });

  test("the board deleted in Phase 2 is still in the Trash and comes back", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByTestId("home")).toBeVisible();
    await openTrash(page);
    const entry = trashEntry(page, "PH-002 Scrapped idea");
    await expect(entry).toBeVisible();
    await press(page, entry.getByTestId("trash-restore"));
    await expect(entry).toHaveCount(0);
  });
});
