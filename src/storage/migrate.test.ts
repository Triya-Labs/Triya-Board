import "fake-indexeddb/auto";
import Dexie from "dexie";
import { describe, expect, it } from "vitest";
import { StorageUpgradeError } from "./errors";
import type { GenerationSpec } from "./generations";
import { GENERATION_1, generationDatabaseName, openGenerationDatabase } from "./generations";
import type { Migration } from "./migrate";
import { deleteObsoleteGenerations, resolveGeneration, summariseDatabase } from "./migrate";

/**
 * STO-7, proven with a synthetic migration: generation 1 as the app has it, and a made-up
 * generation 2 in which every board record is rewritten (`title` becomes `name`).
 */
const TEST_GENERATION_2: GenerationSpec = {
  generation: 2,
  versions: [
    {
      // Every table generation 1 has by its last version step.
      ...Object.assign({}, ...GENERATION_1.versions),
      boards: "id, projectId, folderId, lastOpenedAt, name",
    },
  ],
};
const generations = [GENERATION_1, TEST_GENERATION_2];

async function copyEverything(source: Dexie, target: Dexie): Promise<void> {
  for (const table of source.tables) {
    const rows = await table.toArray();
    const migrated =
      table.name === "boards"
        ? rows.map(({ title, ...rest }: { title: string }) => ({ ...rest, name: title }))
        : rows;
    await target.table(table.name).bulkAdd(migrated);
  }
}
const renameTitle: Migration = { from: 1, to: 2, copy: copyEverything };

let counter = 0;
const freshPrefix = () => `migrate-${counter++}-`;

/** Puts some generation-1 data in place, as an older version of the app would have left it. */
async function seedGeneration1(prefix: string): Promise<void> {
  await resolveGeneration({ prefix, generations, migrations: [], latest: 1 });
  const db = openGenerationDatabase(prefix, GENERATION_1);
  await db.table("boards").bulkAdd([
    { id: "b1", projectId: "unfiled", folderId: null, title: "First", lastOpenedAt: 1 },
    { id: "b2", projectId: "unfiled", folderId: null, title: "Second", lastOpenedAt: 2 },
  ]);
  await db.table("drafts").add({ boardId: "b1", elements: [{ id: "e", type: "rectangle" }] });
  await db
    .table("blobs")
    .add({ hash: "abc123", bytes: new Uint8Array([1]).buffer, mimeType: "image/png" });
  db.close();
}

async function readPointer(prefix: string): Promise<unknown> {
  const meta = new Dexie(`${prefix}triya-meta`);
  meta.version(1).stores({ pointers: "key" });
  const pointer = await meta.table("pointers").get("generation");
  meta.close();
  return pointer;
}

async function readAll(prefix: string, spec: GenerationSpec): Promise<Record<string, unknown[]>> {
  const db = openGenerationDatabase(prefix, spec);
  const all: Record<string, unknown[]> = {};
  for (const table of db.tables) {
    if (table.name === "blobs") {
      all[table.name] = await table.toCollection().primaryKeys();
    } else {
      all[table.name] = await table.toArray();
    }
  }
  db.close();
  return all;
}

const exists = (prefix: string, generation: number) =>
  Dexie.exists(generationDatabaseName(prefix, generation));

describe("format upgrades (STO-7, ARCHITECTURE §5.5)", () => {
  it("a device that never ran the app starts in the latest generation", async () => {
    const prefix = freshPrefix();
    const resolved = await resolveGeneration({ prefix, generations, migrations: [], latest: 1 });
    expect(resolved).toEqual({ generation: 1, obsoleteAtStart: [] });
    expect(await readPointer(prefix)).toEqual({ key: "generation", current: 1, obsolete: [] });
  });

  it("a successful upgrade switches generation and keeps the old one until the next start", async () => {
    const prefix = freshPrefix();
    await seedGeneration1(prefix);
    const before = await readAll(prefix, GENERATION_1);

    const upgraded = await resolveGeneration({
      prefix,
      generations,
      migrations: [renameTitle],
      latest: 2,
    });
    expect(upgraded).toEqual({ generation: 2, obsoleteAtStart: [] });
    expect(await readPointer(prefix)).toEqual({ key: "generation", current: 2, obsolete: [1] });

    // The new generation holds the migrated data…
    const after = await readAll(prefix, TEST_GENERATION_2);
    expect(after.boards).toEqual([
      { id: "b1", projectId: "unfiled", folderId: null, name: "First", lastOpenedAt: 1 },
      { id: "b2", projectId: "unfiled", folderId: null, name: "Second", lastOpenedAt: 2 },
    ]);
    expect(after.drafts).toEqual(before.drafts);
    expect(after.blobs).toEqual(["abc123"]);
    // …and the old generation is still there, untouched.
    expect(await exists(prefix, 1)).toBe(true);
    expect(await readAll(prefix, GENERATION_1)).toEqual(before);
    // The app deletes nothing during the start that upgraded.
    await deleteObsoleteGenerations(prefix, upgraded.obsoleteAtStart);
    expect(await exists(prefix, 1)).toBe(true);

    // Next start: the old generation is reported as obsolete, and goes once the app has opened.
    const next = await resolveGeneration({
      prefix,
      generations,
      migrations: [renameTitle],
      latest: 2,
    });
    expect(next).toEqual({ generation: 2, obsoleteAtStart: [1] });
    await deleteObsoleteGenerations(prefix, next.obsoleteAtStart);
    expect(await exists(prefix, 1)).toBe(false);
    expect(await exists(prefix, 2)).toBe(true);
    expect(await readPointer(prefix)).toEqual({ key: "generation", current: 2, obsolete: [] });
  });

  it("a copy that fails verification leaves the pointer and the old data untouched", async () => {
    const prefix = freshPrefix();
    await seedGeneration1(prefix);
    const before = await readAll(prefix, GENERATION_1);

    const losesABoard: Migration = {
      from: 1,
      to: 2,
      async copy(source, target) {
        await copyEverything(source, target);
        await target.table("boards").delete("b2");
      },
    };
    const attempt = resolveGeneration({
      prefix,
      generations,
      migrations: [losesABoard],
      latest: 2,
    });
    await expect(attempt).rejects.toBeInstanceOf(StorageUpgradeError);
    await expect(attempt).rejects.toMatchObject({ generation: 1 });

    expect(await readPointer(prefix)).toEqual({ key: "generation", current: 1, obsolete: [] });
    expect(await readAll(prefix, GENERATION_1)).toEqual(before);
    // The bad copy is not left lying around.
    expect(await exists(prefix, 2)).toBe(false);
  });

  it("verification notices a record that changed its id, even when the counts match", async () => {
    const prefix = freshPrefix();
    await seedGeneration1(prefix);
    const swapsAnId: Migration = {
      from: 1,
      to: 2,
      async copy(source, target) {
        await copyEverything(source, target);
        await target.table("blobs").delete("abc123");
        await target.table("blobs").add({ hash: "ffffff", bytes: new Uint8Array([1]).buffer });
      },
    };
    await expect(
      resolveGeneration({ prefix, generations, migrations: [swapsAnId], latest: 2 }),
    ).rejects.toBeInstanceOf(StorageUpgradeError);
    expect(await readPointer(prefix)).toEqual({ key: "generation", current: 1, obsolete: [] });
  });

  it("an interrupted copy can be retried and then succeeds", async () => {
    const prefix = freshPrefix();
    await seedGeneration1(prefix);
    const before = await readAll(prefix, GENERATION_1);

    let attempts = 0;
    const failsHalfWayOnce: Migration = {
      from: 1,
      to: 2,
      async copy(source, target) {
        attempts += 1;
        if (attempts === 1) {
          // Half the data is written, then the tab dies.
          await target.table("boards").bulkAdd(await source.table("boards").toArray());
          throw new Error("interrupted");
        }
        await copyEverything(source, target);
      },
    };
    const options = { prefix, generations, migrations: [failsHalfWayOnce], latest: 2 };

    await expect(resolveGeneration(options)).rejects.toBeInstanceOf(StorageUpgradeError);
    expect(await readPointer(prefix)).toEqual({ key: "generation", current: 1, obsolete: [] });
    expect(await readAll(prefix, GENERATION_1)).toEqual(before);

    expect(await resolveGeneration(options)).toEqual({ generation: 2, obsoleteAtStart: [] });
    const after = await readAll(prefix, TEST_GENERATION_2);
    // Nothing from the first, half-finished attempt survives: these are the migrated records.
    expect(after.boards).toHaveLength(2);
    expect(after.boards?.[0]).toMatchObject({ id: "b1", name: "First" });
    expect(after.drafts).toEqual(before.drafts);
  });

  it("a copy left behind by a crash is thrown away before the next attempt", async () => {
    const prefix = freshPrefix();
    await seedGeneration1(prefix);
    // A previous run died after creating the target and writing junk into it.
    const leftover = openGenerationDatabase(prefix, TEST_GENERATION_2);
    await leftover.table("boards").add({ id: "junk", name: "Half-written" });
    leftover.close();

    await resolveGeneration({ prefix, generations, migrations: [renameTitle], latest: 2 });
    const after = await readAll(prefix, TEST_GENERATION_2);
    expect(after.boards?.map((board) => (board as { id: string }).id)).toEqual(["b1", "b2"]);
  });

  it("refuses to run on data from a newer version of the app", async () => {
    const prefix = freshPrefix();
    await seedGeneration1(prefix);
    await resolveGeneration({ prefix, generations, migrations: [renameTitle], latest: 2 });

    const attempt = resolveGeneration({ prefix, generations, migrations: [], latest: 1 });
    await expect(attempt).rejects.toBeInstanceOf(StorageUpgradeError);
    await expect(attempt).rejects.toMatchObject({ generation: 2 });
    expect(await exists(prefix, 2)).toBe(true);
  });

  it("stops with an error when no migration leads onward", async () => {
    const prefix = freshPrefix();
    await seedGeneration1(prefix);
    await expect(
      resolveGeneration({ prefix, generations, migrations: [], latest: 2 }),
    ).rejects.toThrow(/No migration from format generation 1/);
    expect(await readPointer(prefix)).toEqual({ key: "generation", current: 1, obsolete: [] });
  });

  it("summarises a database by record counts and ids", async () => {
    const prefix = freshPrefix();
    await seedGeneration1(prefix);
    const db = openGenerationDatabase(prefix, GENERATION_1);
    const summary = await summariseDatabase(db);
    db.close();
    expect(summary.counts).toMatchObject({ boards: 2, drafts: 1, blobs: 1, projects: 0 });
    expect(summary.idHash).toMatch(/^[0-9a-f]{64}$/);
  });
});
