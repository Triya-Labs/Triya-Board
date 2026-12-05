import { canonicalDraftContent, extractSearchText, referencedFileIds } from "@/core/draftContent";
import { sha256Hex } from "@/core/hash";
import type {
  BlobRecord,
  BoardRecord,
  DraftRecord,
  FolderRecord,
  ProjectRecord,
  SettingsMap,
  StoredFile,
} from "@/core/model";
import { DEFAULT_BOARD_TITLE, UNFILED_PROJECT_ID } from "@/core/model";
import { DEFAULT_STYLE_MODE, isStyleMode, styleAppState } from "@/core/style";
import { BoardNotFoundError } from "./errors";
import type { TriyaDatabase } from "./generations";
import { CURRENT_GENERATION, GENERATIONS, openCurrentDatabase } from "./generations";
import type { Migration } from "./migrate";
import { deleteObsoleteGenerations, MIGRATIONS, resolveGeneration } from "./migrate";
import type { DraftToSave, NewBoard, NewFolder, Storage } from "./types";

/**
 * The storage layer's implementation: Dexie over IndexedDB (ARCHITECTURE §5). This module is
 * loaded on demand through `openStorage()` in `./index`, so the database library is not part of
 * the app shell.
 */

export interface OpenOptions {
  /** Prefix for database names. Tests use it to keep their databases apart. */
  readonly namePrefix?: string;
  /** Replaceable for tests. */
  readonly now?: () => number;
  readonly newId?: () => string;
  /** Replaceable for tests of the upgrade path. */
  readonly latestGeneration?: number;
  readonly migrations?: readonly Migration[];
}

export interface OpenedStorage {
  readonly storage: Storage;
  /** The database itself. Only for tests and for this layer. */
  readonly db: TriyaDatabase;
}

const EMPTY_DRAFT_CONTENT = canonicalDraftContent([]);

export async function openStorageRuntime(options: OpenOptions = {}): Promise<OpenedStorage> {
  const prefix = options.namePrefix ?? "";
  const now = options.now ?? Date.now;
  const newId = options.newId ?? (() => crypto.randomUUID());

  const resolved = await resolveGeneration({
    prefix,
    generations: GENERATIONS,
    migrations: options.migrations ?? MIGRATIONS,
    latest: options.latestGeneration ?? CURRENT_GENERATION,
  });

  const db = openCurrentDatabase(prefix);
  await db.open();
  await ensureUnfiledProject(db, now);
  // The current generation opened: generations replaced on an earlier start can go (§5.5).
  await deleteObsoleteGenerations(prefix, resolved.obsoleteAtStart);

  const emptyDraftHash = await sha256Hex(EMPTY_DRAFT_CONTENT);

  const createBoard = async (input: NewBoard = {}): Promise<BoardRecord> => {
    return db.transaction("rw", db.boards, db.drafts, db.settings, async () => insertBoard(input));
  };

  /** Must run inside a transaction over boards, drafts and settings. */
  const insertBoard = async (input: NewBoard, id = newId()): Promise<BoardRecord> => {
    const remembered = (await db.settings.get("lastStyle"))?.value;
    const style = isStyleMode(remembered) ? remembered : DEFAULT_STYLE_MODE;
    const time = now();
    const board: BoardRecord = {
      id,
      projectId: input.projectId ?? UNFILED_PROJECT_ID,
      folderId: input.folderId ?? null,
      title: normaliseTitle(input.title),
      number: null,
      stripVariant: null,
      searchText: "",
      draftHash: emptyDraftHash,
      issuedHash: null,
      lastOpenedAt: time,
      createdAt: time,
      updatedAt: time,
      trashedAt: null,
    };
    const draft: DraftRecord = {
      boardId: board.id,
      elements: [],
      appState: styleAppState(style),
      fileIds: [],
      savedAt: time,
    };
    await db.boards.add(board);
    await db.drafts.add(draft);
    return board;
  };

  const liveBoard = async (id: string): Promise<BoardRecord | undefined> => {
    const board = await db.boards.get(id);
    return board && board.trashedAt === null ? board : undefined;
  };

  const storage: Storage = {
    generation: resolved.generation,

    projects: {
      async get(id) {
        return db.projects.get(id);
      },
      async list() {
        const projects = (await db.projects.toArray()).filter(
          (project) => project.trashedAt === null,
        );
        return projects.sort((a, b) => {
          if (a.id === UNFILED_PROJECT_ID) return -1;
          if (b.id === UNFILED_PROJECT_ID) return 1;
          return a.name.localeCompare(b.name, "en");
        });
      },
    },

    folders: {
      async create(input: NewFolder) {
        const time = now();
        const folder: FolderRecord = {
          id: newId(),
          projectId: input.projectId,
          parentId: input.parentId ?? null,
          name: input.name.trim(),
          // Folders made later sort after earlier ones until the user reorders them (Phase 2).
          sortKey: String(time).padStart(15, "0"),
          createdAt: time,
          updatedAt: time,
          trashedAt: null,
        };
        await db.folders.add(folder);
        return folder;
      },
      async get(id) {
        return db.folders.get(id);
      },
      async listByProject(projectId) {
        const folders = await db.folders.where("projectId").equals(projectId).toArray();
        return folders
          .filter((folder) => folder.trashedAt === null)
          .sort((a, b) => (a.sortKey < b.sortKey ? -1 : a.sortKey > b.sortKey ? 1 : 0));
      },
    },

    boards: {
      create: createBoard,
      async createFirstBoardOnFirstRun(id) {
        return db.transaction("rw", db.boards, db.drafts, db.settings, async () => {
          const done = (await db.settings.get("firstRunDone"))?.value === true;
          // Asking again for the same first board returns it; any other call gets nothing.
          if (done) return id === undefined ? null : ((await liveBoard(id)) ?? null);
          await db.settings.put({ key: "firstRunDone", value: true });
          return insertBoard({}, id);
        });
      },
      get: liveBoard,
      async listRecent() {
        const boards = await db.boards.orderBy("lastOpenedAt").reverse().toArray();
        return boards.filter((board) => board.trashedAt === null);
      },
      async rename(id, title) {
        return db.transaction("rw", db.boards, async () => {
          const board = await liveBoard(id);
          if (!board) throw new BoardNotFoundError(id);
          const renamed: BoardRecord = { ...board, title: normaliseTitle(title), updatedAt: now() };
          await db.boards.put(renamed);
          return renamed;
        });
      },
      async markOpened(id) {
        await db.boards.update(id, { lastOpenedAt: now() });
      },
    },

    drafts: {
      async get(boardId) {
        return db.drafts.get(boardId);
      },
      async save(input: DraftToSave) {
        // Everything that needs time or hashing happens before the transaction starts, so the
        // transaction itself is nothing but reads and writes.
        const fileIds = referencedFileIds(input.elements);
        const draftHash = await sha256Hex(canonicalDraftContent(input.elements));
        const searchText = extractSearchText(input.elements);
        const time = now();
        const offered = new Map(
          await Promise.all(
            input.files.map(async (file) => [file.id, await blobRecord(file, time)] as const),
          ),
        );
        const draft: DraftRecord = {
          boardId: input.boardId,
          elements: input.elements,
          appState: input.appState,
          fileIds,
          savedAt: time,
        };

        await db.transaction("rw", db.boards, db.drafts, db.blobs, async () => {
          const board = await liveBoard(input.boardId);
          if (!board) throw new BoardNotFoundError(input.boardId);

          const stored = await db.blobs.bulkGet(fileIds);
          const missing: BlobRecord[] = [];
          fileIds.forEach((id, index) => {
            if (stored[index]) return;
            // An image that is still loading, or failed to load, has no data yet. The draft is
            // saved all the same; the file is stored by the save that first supplies it.
            const record = offered.get(id);
            if (record) missing.push(record);
          });
          if (missing.length > 0) await db.blobs.bulkAdd(missing);

          await db.drafts.put(draft);
          await db.boards.put({ ...board, searchText, draftHash, updatedAt: time });
        });
        return draft;
      },
    },

    blobs: {
      async put(blob, mimeType) {
        const hash = await sha256Hex(blob);
        const record = await blobRecord({ id: hash, blob, mimeType }, now());
        await db.transaction("rw", db.blobs, async () => {
          if (!(await db.blobs.get(hash))) await db.blobs.add(record);
        });
        return hash;
      },
      async get(hash) {
        return db.blobs.get(hash);
      },
      async getFiles(hashes) {
        const records = await db.blobs.bulkGet([...hashes]);
        const files: StoredFile[] = [];
        for (const record of records) {
          if (record) files.push(storedFile(record));
        }
        return files;
      },
      async existing(hashes) {
        const records = await db.blobs.bulkGet([...hashes]);
        return new Set(records.flatMap((record) => (record ? [record.hash] : [])));
      },
    },

    settings: {
      async get<K extends keyof SettingsMap>(key: K) {
        return (await db.settings.get(key))?.value as SettingsMap[K] | undefined;
      },
      async set(key, value) {
        await db.settings.put({ key, value });
      },
    },

    close() {
      db.close();
    },
  };

  return { storage, db };
}

function normaliseTitle(title: string | undefined): string {
  const trimmed = (title ?? "").replace(/\s+/g, " ").trim();
  return trimmed === "" ? DEFAULT_BOARD_TITLE : trimmed;
}

/** Reads the bytes out of a file. Async, so it must happen before a transaction starts. */
async function blobRecord(file: StoredFile, time: number): Promise<BlobRecord> {
  const bytes = await file.blob.arrayBuffer();
  return {
    hash: file.id,
    bytes,
    mimeType: file.mimeType,
    size: bytes.byteLength,
    createdAt: time,
  };
}

function storedFile(record: BlobRecord): StoredFile {
  return {
    id: record.hash,
    blob: new Blob([record.bytes], { type: record.mimeType }),
    mimeType: record.mimeType,
  };
}

/** The built-in Unfiled project exists from the first start (ORG-4). */
async function ensureUnfiledProject(db: TriyaDatabase, now: () => number): Promise<void> {
  await db.transaction("rw", db.projects, async () => {
    if (await db.projects.get(UNFILED_PROJECT_ID)) return;
    const time = now();
    const unfiled: ProjectRecord = {
      id: UNFILED_PROJECT_ID,
      name: "Unfiled",
      numberPrefix: "",
      revisionScheme: "letters",
      defaultStripVariant: "minimal",
      createdAt: time,
      updatedAt: time,
      trashedAt: null,
    };
    await db.projects.add(unfiled);
  });
}
