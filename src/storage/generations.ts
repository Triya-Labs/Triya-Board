import type { Table } from "dexie";
import Dexie from "dexie";
import type {
  BlobRecord,
  BoardRecord,
  DraftRecord,
  FolderRecord,
  ProjectRecord,
  SettingRecord,
  TrashRecord,
} from "@/core/model";

/**
 * A format generation: one database, named `triya-g<N>` (ARCHITECTURE §5.2, §5.5).
 *
 * `versions` are the Dexie schema versions inside the generation, oldest first. An additive
 * change (a new table, index or optional field) appends a version here. A change that rewrites
 * existing records is a new generation with a migration in `migrations.ts`.
 */
export interface GenerationSpec {
  readonly generation: number;
  readonly versions: readonly Readonly<Record<string, string>>[];
}

/** Generation 1. Tables for later phases exist from the start, so adding them is no change. */
export const GENERATION_1: GenerationSpec = {
  generation: 1,
  versions: [
    {
      projects: "id",
      folders: "id, projectId, parentId",
      boards: "id, projectId, folderId, lastOpenedAt",
      drafts: "boardId",
      revisions: "id, boardId, [boardId+seq]",
      blobs: "hash",
      trash: "id, expiresAt, [kind+targetId]",
      library: "id",
      settings: "key",
    },
  ],
};

export const GENERATIONS: readonly GenerationSpec[] = [GENERATION_1];

/** The generation this version of the app reads and writes. */
export const CURRENT_GENERATION = 1;

export function generationDatabaseName(prefix: string, generation: number): string {
  return `${prefix}triya-g${generation}`;
}

/** Opens the database of a generation with the given schema, creating it if it is not there. */
export function openGenerationDatabase(prefix: string, spec: GenerationSpec): Dexie {
  const db = new Dexie(generationDatabaseName(prefix, spec.generation));
  spec.versions.forEach((stores, index) => {
    db.version(index + 1).stores({ ...stores });
  });
  return db;
}

/** The current generation's database, with its tables typed. */
export interface TriyaDatabase extends Dexie {
  projects: Table<ProjectRecord, string>;
  folders: Table<FolderRecord, string>;
  boards: Table<BoardRecord, string>;
  drafts: Table<DraftRecord, string>;
  blobs: Table<BlobRecord, string>;
  trash: Table<TrashRecord, string>;
  settings: Table<SettingRecord, string>;
  /** Filled from Phase 5 (revisions) and Phase 11 (library). Typed by the phase that fills it. */
  revisions: Table<Record<string, unknown>, string>;
  library: Table<Record<string, unknown>, string>;
}

export function openCurrentDatabase(prefix: string): TriyaDatabase {
  const spec = GENERATIONS.find((candidate) => candidate.generation === CURRENT_GENERATION);
  if (!spec) throw new Error(`No schema for generation ${CURRENT_GENERATION}`);
  return openGenerationDatabase(prefix, spec) as TriyaDatabase;
}
