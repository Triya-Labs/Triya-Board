import Dexie from "dexie";
import { sha256Hex } from "@/core/hash";
import { StorageUpgradeError } from "./errors";
import type { GenerationSpec } from "./generations";
import { generationDatabaseName, openGenerationDatabase } from "./generations";

/**
 * Format upgrades (STO-7, ARCHITECTURE §5.5): copy, verify, then switch.
 *
 * A breaking change to the stored format is a new generation in a new database. The old
 * database is never written to. Only when the copy has been verified does the pointer in
 * `triya-meta` move, and the old database is deleted no earlier than the next start.
 */

/** Copies the data of one generation into the empty database of the next. */
export interface Migration {
  readonly from: number;
  readonly to: number;
  /** Reads `source`, writes `target`. Must not write to `source`. */
  copy(source: Dexie, target: Dexie): Promise<void>;
  /**
   * What the target must contain for a given source. Defaults to "the same tables with the same
   * record ids", which holds for a migration that only rewrites records in place.
   */
  expected?(source: DatabaseSummary): DatabaseSummary;
}

/** What verification compares: how many records each table has, and which ids they are. */
export interface DatabaseSummary {
  readonly counts: Readonly<Record<string, number>>;
  /** A hash over every table name and every primary key, blob keys included. */
  readonly idHash: string;
}

export async function summariseDatabase(db: Dexie): Promise<DatabaseSummary> {
  const counts: Record<string, number> = {};
  const lines: string[] = [];
  const tables = [...db.tables].sort((a, b) => (a.name < b.name ? -1 : 1));
  for (const table of tables) {
    const keys = (await table.toCollection().primaryKeys()).map((key) => JSON.stringify(key));
    keys.sort();
    counts[table.name] = keys.length;
    for (const key of keys) lines.push(`${table.name}\t${key}`);
  }
  return { counts, idHash: await sha256Hex(lines.join("\n")) };
}

function sameSummary(a: DatabaseSummary, b: DatabaseSummary): boolean {
  const tables = new Set([...Object.keys(a.counts), ...Object.keys(b.counts)]);
  for (const table of tables) {
    if ((a.counts[table] ?? 0) !== (b.counts[table] ?? 0)) return false;
  }
  return a.idHash === b.idHash;
}

/** Where the generation pointer lives: a tiny database of its own. */
interface PointerRecord {
  readonly key: "generation";
  /** The generation the app's data is in. */
  readonly current: number;
  /** Older generations whose databases are still on disk, waiting to be deleted. */
  readonly obsolete: readonly number[];
}

function openMeta(prefix: string): Dexie {
  const meta = new Dexie(`${prefix}triya-meta`);
  meta.version(1).stores({ pointers: "key" });
  return meta;
}

async function readPointer(meta: Dexie): Promise<PointerRecord | undefined> {
  return (await meta.table("pointers").get("generation")) as PointerRecord | undefined;
}

async function writePointer(meta: Dexie, pointer: PointerRecord): Promise<void> {
  await meta.table("pointers").put(pointer);
}

export interface ResolveOptions {
  /** Prefix for database names. Empty in the app; tests use it to stay apart. */
  readonly prefix: string;
  readonly generations: readonly GenerationSpec[];
  readonly migrations: readonly Migration[];
  /** The generation this version of the app needs. */
  readonly latest: number;
}

export interface ResolvedGeneration {
  readonly generation: number;
  /**
   * Generations that were already obsolete when this start began. They may be deleted once the
   * current database has opened (`deleteObsoleteGenerations`). A generation replaced during this
   * very start is not in the list: it is kept until the next start.
   */
  readonly obsoleteAtStart: readonly number[];
}

/**
 * Makes sure the stored data is in the `latest` generation, migrating it step by step if needed,
 * and returns where the data now is.
 *
 * Throws `StorageUpgradeError` when a step fails. In that case the pointer has not moved and the
 * data of the last good generation is untouched; a half-made copy is removed so that the next
 * start can try again from scratch.
 */
export async function resolveGeneration(options: ResolveOptions): Promise<ResolvedGeneration> {
  const { prefix, generations, migrations, latest } = options;
  const specOf = (generation: number): GenerationSpec => {
    const spec = generations.find((candidate) => candidate.generation === generation);
    if (!spec) throw new Error(`No schema for generation ${generation}`);
    return spec;
  };

  const meta = openMeta(prefix);
  try {
    let pointer = await readPointer(meta);
    if (!pointer) {
      // A device that has never run the app: start in the latest generation.
      pointer = { key: "generation", current: latest, obsolete: [] };
      await writePointer(meta, pointer);
    }
    const obsoleteAtStart = [...pointer.obsolete];

    if (pointer.current > latest) {
      throw new StorageUpgradeError(
        pointer.current,
        `Stored data is in format generation ${pointer.current}, which is newer than this version of the app (${latest}).`,
      );
    }

    while (pointer.current < latest) {
      const from: number = pointer.current;
      const migration = migrations.find((candidate) => candidate.from === from);
      if (!migration) {
        throw new StorageUpgradeError(from, `No migration from format generation ${from}.`);
      }
      await runMigration(prefix, specOf(from), specOf(migration.to), migration);
      // The copy is verified: switch. The old generation stays on disk until the next start.
      pointer = {
        key: "generation",
        current: migration.to,
        obsolete: [...pointer.obsolete, from],
      };
      await writePointer(meta, pointer);
    }

    return { generation: pointer.current, obsoleteAtStart };
  } finally {
    meta.close();
  }
}

async function runMigration(
  prefix: string,
  sourceSpec: GenerationSpec,
  targetSpec: GenerationSpec,
  migration: Migration,
): Promise<void> {
  const targetName = generationDatabaseName(prefix, targetSpec.generation);
  // Whatever an earlier, interrupted attempt left behind is not trusted: start the copy afresh.
  await Dexie.delete(targetName);

  const source = openGenerationDatabase(prefix, sourceSpec);
  const target = openGenerationDatabase(prefix, targetSpec);
  let failure: StorageUpgradeError | undefined;
  try {
    await source.open();
    await target.open();
    await migration.copy(source, target);

    const sourceSummary = await summariseDatabase(source);
    const expected = migration.expected ? migration.expected(sourceSummary) : sourceSummary;
    const actual = await summariseDatabase(target);
    if (!sameSummary(expected, actual)) {
      failure = new StorageUpgradeError(
        sourceSpec.generation,
        `The copy to format generation ${targetSpec.generation} did not pass verification.`,
      );
    }
  } catch (error) {
    failure = new StorageUpgradeError(
      sourceSpec.generation,
      `Copying to format generation ${targetSpec.generation} failed.`,
      { cause: error },
    );
  } finally {
    source.close();
    target.close();
  }

  if (failure) {
    // Remove the bad copy. If even that fails, the next attempt deletes it before copying.
    await Dexie.delete(targetName).catch(() => undefined);
    throw failure;
  }
}

/**
 * Deletes the databases of generations that were replaced on an earlier start, and forgets them.
 * Call it only after the current generation has opened successfully.
 */
export async function deleteObsoleteGenerations(
  prefix: string,
  generations: readonly number[],
): Promise<void> {
  if (generations.length === 0) return;
  const meta = openMeta(prefix);
  try {
    for (const generation of generations) {
      await Dexie.delete(generationDatabaseName(prefix, generation));
    }
    const pointer = await readPointer(meta);
    if (pointer) {
      await writePointer(meta, {
        ...pointer,
        obsolete: pointer.obsolete.filter((generation) => !generations.includes(generation)),
      });
    }
  } finally {
    meta.close();
  }
}

/** The migrations between real generations. None yet: generation 1 is the first. */
export const MIGRATIONS: readonly Migration[] = [];
