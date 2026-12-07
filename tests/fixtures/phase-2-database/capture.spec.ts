/**
 * Captures the browser storage of the Phase 2 build (commit 7c76585) after a person has used it,
 * for the upgrade rehearsal (STO-7, tests/e2e/sto-7-upgrade.spec.ts). It is not part of the test
 * suite: it runs once, inside a checkout of that commit, against that commit's own build and
 * test helpers, and writes `phase-2-database.json` beside itself. See ../README.md.
 *
 *   git worktree add ../phase2 7c76585 && cd ../phase2 && npm ci && npm run build
 *   cp <this repo>/tests/fixtures/phase-2-database/capture.* tests/e2e/
 *   npx playwright test -c tests/e2e/capture.config.ts
 */
import { writeFileSync } from "node:fs";
import { andWaitForSave, drawShape, pasteImage, typeText, waitForCanvas } from "./canvas.ts";
import { expect, test } from "./fixtures.ts";
import {
  createBoard,
  createFolder,
  createProject,
  deleteRow,
  leaveBoard,
  treeRow,
  waitForFoldedCount,
} from "./home.ts";

test("use the Phase 2 build like a person, then capture its storage", async ({ page }) => {
  test.setTimeout(120_000);
  // The first start: a blank board in Unfiled, drawn on with a picture and some text.
  await page.goto("/");
  await waitForCanvas(page);
  await andWaitForSave(page, async () => {
    await drawShape(page, "rectangle", { x: 0.5, y: 0.35 }, { x: 0.65, y: 0.5 });
    await typeText(page, "First sketch, kept since Phase 2");
    await pasteImage(page);
  });
  await leaveBoard(page);

  // A project with a prefix and nested folders, boards with numbers.
  await createProject(page, { name: "Harbour works", prefix: "HW-", scheme: "numbers" });
  await createFolder(page, "project", "Harbour works", "Quay wall");
  await createFolder(page, "folder", "Quay wall", "Bollards");
  await createBoard(page, "folder", "Bollards", { title: "Bollard layout" });
  await andWaitForSave(page, async () => {
    await drawShape(page, "ellipse", { x: 0.5, y: 0.4 }, { x: 0.6, y: 0.5 });
    await drawShape(page, "arrow", { x: 0.62, y: 0.45 }, { x: 0.75, y: 0.6 });
    await typeText(page, "B1 to B6", { x: 0.55, y: 0.7 });
  });
  await leaveBoard(page);
  await createBoard(page, "folder", "Quay wall", { title: "Wall section", number: "HW-010" });
  await andWaitForSave(page, () =>
    drawShape(page, "diamond", { x: 0.5, y: 0.4 }, { x: 0.6, y: 0.5 }),
  );
  await leaveBoard(page);
  await createProject(page, { name: "Pump house", prefix: "PH-" });
  await createBoard(page, "project", "Pump house", { title: "Sump sketch" });
  await andWaitForSave(page, () =>
    drawShape(page, "line", { x: 0.5, y: 0.4 }, { x: 0.7, y: 0.45 }),
  );
  await leaveBoard(page);
  await createBoard(page, "project", "Pump house", { title: "Scrapped idea" });
  await leaveBoard(page);

  // Something in the Trash and a folded project.
  await deleteRow(page, "board", "PH-002 Scrapped idea");
  await treeRow(page, "project", "Pump house").getByTestId("tree-toggle").click();
  await waitForFoldedCount(page, 1);

  // What the browser holds now: every database, record for record, and the launch hint.
  const captured = await page.evaluate(async () => {
    const encode = async (value: unknown): Promise<unknown> => {
      if (value instanceof ArrayBuffer) {
        let binary = "";
        for (const byte of new Uint8Array(value)) binary += String.fromCharCode(byte);
        return { $arrayBuffer: btoa(binary) };
      }
      if (ArrayBuffer.isView(value)) {
        throw new Error("A typed array in storage: not expected in Phase 2");
      }
      if (value instanceof Blob) throw new Error("A Blob in storage: not expected (D-021)");
      if (Array.isArray(value)) return Promise.all(value.map(encode));
      if (value && typeof value === "object") {
        const out: Record<string, unknown> = {};
        for (const [key, inner] of Object.entries(value)) out[key] = await encode(inner);
        return out;
      }
      return value;
    };
    const request = <T>(req: IDBRequest<T>) =>
      new Promise<T>((resolve, reject) => {
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    const databases = [];
    for (const info of await indexedDB.databases()) {
      if (!info.name) continue;
      const db = await request(indexedDB.open(info.name));
      const stores = [];
      for (const name of [...db.objectStoreNames].sort()) {
        const store = db.transaction(name).objectStore(name);
        const keys = await request(store.getAllKeys());
        const values = await request(store.getAll());
        stores.push({
          name,
          keyPath: store.keyPath,
          autoIncrement: store.autoIncrement,
          indexes: [...store.indexNames].sort().map((indexName) => {
            const index = store.index(indexName);
            return {
              name: indexName,
              keyPath: index.keyPath,
              unique: index.unique,
              multiEntry: index.multiEntry,
            };
          }),
          records: await Promise.all(
            values.map(async (value, at) => ({
              ...(store.keyPath === null ? { key: keys[at] } : {}),
              value: await encode(value),
            })),
          ),
        });
      }
      databases.push({ name: db.name, version: db.version, stores });
      db.close();
    }
    databases.sort((a, b) => (a.name < b.name ? -1 : 1));
    return { databases, localStorage: { ...window.localStorage } };
  });
  expect(captured.databases.length).toBeGreaterThan(0);
  writeFileSync(
    new URL("phase-2-database.json", import.meta.url),
    `${JSON.stringify({ capturedFrom: "7c76585", ...captured }, null, 1)}\n`,
  );
});
