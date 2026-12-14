import {
  canonicalDraftContent,
  extractSearchText,
  legacyDraftContent,
  referencedFileIds,
} from "@/core/draftContent";
import { planMove } from "@/core/explorer/plan";
import { sha256Hex } from "@/core/hash";
import { NAME_MAX_LENGTH } from "@/core/limits";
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
import { normaliseNumber, numberClashes, suggestNextNumber } from "@/core/numbering";
import { DEFAULT_REVISION_SCHEME, isRevisionScheme, parseCustomLabels } from "@/core/revisions";
import { DEFAULT_STRIP_VARIANT, isStripVariant } from "@/core/strip";
import { DEFAULT_STYLE_MODE, isStyleMode, styleAppState } from "@/core/style";
import { folderSubtree, sameFolderName } from "@/core/tree";
import { createBackupRuntime } from "./backupRuntime";
import { blobRecord, storedFile } from "./blobRecords";
import { trackChanges } from "./changeTracking";
import {
  BoardNotFoundError,
  BuiltInProjectError,
  InvalidMoveError,
  ItemNotFoundError,
  NameTakenError,
} from "./errors";
import type { TriyaDatabase } from "./generations";
import { CURRENT_GENERATION, GENERATIONS, openCurrentDatabase } from "./generations";
import { createImportsRepository } from "./importRuntime";
import { createLibraryRepository } from "./libraryRuntime";
import type { Migration } from "./migrate";
import { deleteObsoleteGenerations, MIGRATIONS, resolveGeneration } from "./migrate";
import { createRevisionsRepository } from "./revisionsRuntime";
import { createThumbnailsRepository } from "./thumbnailsRuntime";
import { createTrashEntryWriter, createTrashRepository } from "./trashRuntime";
import type {
  BoardChanges,
  DraftToSave,
  ItemPlace,
  MoveResult,
  NewBoard,
  NewFolder,
  NewProject,
  Place,
  SceneToImport,
  Storage,
} from "./types";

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
    return db.transaction(
      "rw",
      [db.projects, db.folders, db.boards, db.drafts, db.settings],
      async () => insertBoard(input),
    );
  };

  /**
   * Must run inside a transaction over projects, folders, boards, drafts and settings.
   * `content` is the drawing the board starts with; left out, the board is blank.
   */
  const insertBoard = async (
    input: NewBoard,
    id = newId(),
    content?: Pick<DraftRecord, "elements" | "appState" | "fileIds"> &
      Pick<BoardRecord, "draftHash" | "searchText">,
  ): Promise<BoardRecord> => {
    const place = await livePlace({
      projectId: input.projectId ?? UNFILED_PROJECT_ID,
      folderId: input.folderId ?? null,
    });
    const remembered = (await db.settings.get("lastStyle"))?.value;
    const style = isStyleMode(remembered) ? remembered : DEFAULT_STYLE_MODE;
    const time = now();
    const board: BoardRecord = {
      id,
      projectId: place.projectId,
      folderId: place.folderId,
      title: normaliseTitle(input.title),
      number: normaliseNumber(input.number),
      stripVariant: null,
      searchText: content?.searchText ?? "",
      draftHash: content?.draftHash ?? emptyDraftHash,
      issuedHash: null,
      lastOpenedAt: time,
      createdAt: time,
      updatedAt: time,
      trashedAt: null,
    };
    const draft: DraftRecord = {
      boardId: board.id,
      elements: content?.elements ?? [],
      // The drawing style used last applies to what is drawn next; a drawing from outside keeps
      // the rest of what it came with.
      appState: { ...styleAppState(style), ...content?.appState },
      fileIds: content?.fileIds ?? [],
      savedAt: time,
    };
    await db.boards.add(board);
    await db.drafts.add(draft);
    return board;
  };

  /**
   * Checks that a place exists and is not in the Trash, and returns it. The built-in Unfiled
   * project is always there. Must run inside a transaction over projects and folders.
   */
  const livePlace = async (place: Place): Promise<Place> => {
    // The first board is made before anything else exists; Unfiled needs no look-up.
    if (place.projectId === UNFILED_PROJECT_ID && place.folderId === null) return place;
    const project = await db.projects.get(place.projectId);
    if (!project || project.trashedAt !== null) {
      throw new ItemNotFoundError("project", place.projectId);
    }
    if (place.folderId !== null) {
      const folder = await db.folders.get(place.folderId);
      if (!folder || folder.trashedAt !== null) {
        throw new ItemNotFoundError("folder", place.folderId);
      }
      if (folder.projectId !== place.projectId) {
        throw new InvalidMoveError("The folder is not in that project");
      }
    }
    return place;
  };

  const liveProject = async (id: string): Promise<ProjectRecord> => {
    const project = await db.projects.get(id);
    if (!project || project.trashedAt !== null) throw new ItemNotFoundError("project", id);
    return project;
  };

  const liveFolder = async (id: string): Promise<FolderRecord> => {
    const folder = await db.folders.get(id);
    if (!folder || folder.trashedAt !== null) throw new ItemNotFoundError("folder", id);
    return folder;
  };

  const liveBoard = async (id: string): Promise<BoardRecord | undefined> => {
    const board = await db.boards.get(id);
    return board && board.trashedAt === null ? board : undefined;
  };

  /**
   * Refuses a folder name another live folder in the same place has (REDESIGN.md §6.3). Must run
   * inside a transaction over folders.
   */
  const assertFolderNameFree = async (
    place: Place,
    name: string,
    exceptId?: string,
  ): Promise<void> => {
    const siblings = await db.folders.where("projectId").equals(place.projectId).toArray();
    const taken = siblings.some(
      (folder) =>
        folder.id !== exceptId &&
        folder.trashedAt === null &&
        folder.parentId === place.folderId &&
        sameFolderName(folder.name, name),
    );
    if (taken) throw new NameTakenError(name);
  };

  /**
   * Puts a folder into a place, and everything below it into the folder's new project. What is
   * below goes by the parent links, whether in the Trash or not: what is restored later must find
   * itself in the project its folder is in by then. Must run inside a transaction over folders
   * and boards; the place is checked already.
   */
  const placeFolder = async (folder: FolderRecord, place: Place, time: number) => {
    const everyFolder = await db.folders.toArray();
    const inside = folderSubtree(everyFolder, [], folder.id).folderIds;
    if (place.folderId !== null && inside.includes(place.folderId)) {
      throw new InvalidMoveError("A folder cannot be moved into itself");
    }
    if (place.projectId !== folder.projectId || place.folderId !== folder.parentId) {
      await assertFolderNameFree(place, folder.name, folder.id);
    }
    const moved: FolderRecord = {
      ...folder,
      projectId: place.projectId,
      parentId: place.folderId,
      updatedAt: time,
    };
    await db.folders.put(moved);
    if (place.projectId !== folder.projectId) {
      const below = inside.filter((folderId) => folderId !== folder.id);
      await db.folders.where("id").anyOf(below).modify({ projectId: place.projectId });
      await db.boards.where("folderId").anyOf(inside).modify({ projectId: place.projectId });
    }
    return moved;
  };

  const backup = createBackupRuntime({ db, now });

  const storage: Storage = {
    generation: resolved.generation,

    projects: {
      async create(input: NewProject) {
        const time = now();
        const scheme = isRevisionScheme(input.revisionScheme)
          ? input.revisionScheme
          : DEFAULT_REVISION_SCHEME;
        const project: ProjectRecord = {
          id: newId(),
          name: normaliseName(input.name, DEFAULT_PROJECT_NAME),
          numberPrefix: (input.numberPrefix ?? "").trim(),
          revisionScheme: scheme,
          ...customLabels(scheme, input.customRevisionLabels),
          defaultStripVariant: isStripVariant(input.defaultStripVariant)
            ? input.defaultStripVariant
            : DEFAULT_STRIP_VARIANT,
          createdAt: time,
          updatedAt: time,
          trashedAt: null,
        };
        await db.projects.add(project);
        return project;
      },
      async get(id) {
        return db.projects.get(id);
      },
      async update(id, changes) {
        if (id === UNFILED_PROJECT_ID) throw new BuiltInProjectError();
        return db.transaction("rw", db.projects, async () => {
          const project = await liveProject(id);
          const scheme = isRevisionScheme(changes.revisionScheme)
            ? changes.revisionScheme
            : project.revisionScheme;
          const { customRevisionLabels: previousLabels, ...rest } = project;
          const updated: ProjectRecord = {
            ...rest,
            name:
              changes.name === undefined
                ? project.name
                : normaliseName(changes.name, DEFAULT_PROJECT_NAME),
            numberPrefix:
              changes.numberPrefix === undefined
                ? project.numberPrefix
                : changes.numberPrefix.trim(),
            revisionScheme: scheme,
            ...customLabels(scheme, changes.customRevisionLabels ?? previousLabels),
            defaultStripVariant: isStripVariant(changes.defaultStripVariant)
              ? changes.defaultStripVariant
              : project.defaultStripVariant,
            updatedAt: now(),
          };
          await db.projects.put(updated);
          return updated;
        });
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
        return db.transaction("rw", db.projects, db.folders, async () => {
          const place = await livePlace({
            projectId: input.projectId,
            folderId: input.parentId ?? null,
          });
          const name = normaliseName(input.name, DEFAULT_FOLDER_NAME);
          await assertFolderNameFree(place, name);
          const time = now();
          const folder: FolderRecord = {
            id: newId(),
            projectId: place.projectId,
            parentId: place.folderId,
            name,
            // Kept for a later "reorder by hand"; until then the tree orders folders by name.
            sortKey: String(time).padStart(15, "0"),
            createdAt: time,
            updatedAt: time,
            trashedAt: null,
          };
          await db.folders.add(folder);
          return folder;
        });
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
      async listAll() {
        return (await db.folders.toArray()).filter((folder) => folder.trashedAt === null);
      },
      async rename(id, name) {
        return db.transaction("rw", db.folders, async () => {
          const folder = await liveFolder(id);
          const wanted = normaliseName(name, DEFAULT_FOLDER_NAME);
          await assertFolderNameFree(
            { projectId: folder.projectId, folderId: folder.parentId },
            wanted,
            folder.id,
          );
          const renamed: FolderRecord = { ...folder, name: wanted, updatedAt: now() };
          await db.folders.put(renamed);
          return renamed;
        });
      },
      async move(id, to) {
        return db.transaction("rw", db.projects, db.folders, db.boards, async () => {
          const folder = await liveFolder(id);
          const place = await livePlace(to);
          return placeFolder(folder, place, now());
        });
      },
    },

    boards: {
      create: createBoard,
      async createFirstBoardOnFirstRun(id) {
        const tables = [db.projects, db.folders, db.boards, db.drafts, db.settings];
        return db.transaction("rw", tables, async () => {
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
      async listAll() {
        return (await db.boards.toArray()).filter((board) => board.trashedAt === null);
      },
      async update(id, changes: BoardChanges) {
        return db.transaction("rw", db.boards, async () => {
          const board = await liveBoard(id);
          if (!board) throw new BoardNotFoundError(id);
          const updated: BoardRecord = {
            ...board,
            title: changes.title === undefined ? board.title : normaliseTitle(changes.title),
            number: changes.number === undefined ? board.number : normaliseNumber(changes.number),
            stripVariant:
              changes.stripVariant === null || isStripVariant(changes.stripVariant)
                ? changes.stripVariant
                : board.stripVariant,
            updatedAt: now(),
          };
          await db.boards.put(updated);
          return updated;
        });
      },
      async move(id, to) {
        return db.transaction("rw", db.projects, db.folders, db.boards, async () => {
          const board = await liveBoard(id);
          if (!board) throw new BoardNotFoundError(id);
          const place = await livePlace(to);
          // Only the place changes: title, number and history travel with the board (ORG-3).
          const moved: BoardRecord = {
            ...board,
            projectId: place.projectId,
            folderId: place.folderId,
            updatedAt: now(),
          };
          await db.boards.put(moved);
          return moved;
        });
      },
      async duplicate(id) {
        const tables = [db.projects, db.folders, db.boards, db.drafts, db.settings];
        return db.transaction("rw", tables, async () => {
          const board = await liveBoard(id);
          if (!board) throw new BoardNotFoundError(id);
          const draft = await db.drafts.get(id);
          let number: string | null = null;
          if (board.number !== null) {
            const project = await db.projects.get(board.projectId);
            const used = await db.boards.where("projectId").equals(board.projectId).toArray();
            number = suggestNextNumber(
              project?.numberPrefix ?? "",
              used.flatMap((other) => (other.number === null ? [] : [other.number])),
            );
          }
          const suffix = " (copy)";
          const copy = await insertBoard(
            {
              projectId: board.projectId,
              folderId: board.folderId,
              title: `${board.title.slice(0, NAME_MAX_LENGTH - suffix.length)}${suffix}`,
              number,
            },
            newId(),
            {
              elements: draft?.elements ?? [],
              appState: draft?.appState ?? {},
              fileIds: draft?.fileIds ?? [],
              draftHash: board.draftHash,
              searchText: board.searchText,
            },
          );
          // The pictures are stored once, by their content: the copy's draft refers to the same
          // ones, which keeps them for as long as either board does.
          const withStrip: BoardRecord = { ...copy, stripVariant: board.stripVariant };
          await db.boards.put(withStrip);
          return withStrip;
        });
      },
      async numbersInProject(projectId) {
        const boards = await db.boards.where("projectId").equals(projectId).toArray();
        return boards.flatMap((board) =>
          board.number === null
            ? []
            : [
                {
                  boardId: board.id,
                  number: board.number,
                  title: board.title,
                  trashed: board.trashedAt !== null,
                },
              ],
        );
      },
      async importScene(scene: SceneToImport) {
        // Hashing and reading bytes happen before the transaction, as in `drafts.save`.
        const fileIds = referencedFileIds(scene.elements);
        const draftHash = await sha256Hex(canonicalDraftContent(scene.elements));
        const searchText = extractSearchText(scene.elements);
        const time = now();
        const wanted = new Set(fileIds);
        const offered = await Promise.all(
          scene.files.filter((file) => wanted.has(file.id)).map((file) => blobRecord(file, time)),
        );
        const tables = [db.projects, db.folders, db.boards, db.drafts, db.blobs, db.settings];
        return db.transaction("rw", tables, async () => {
          const stored = await db.blobs.bulkGet(offered.map((record) => record.hash));
          const missing = offered.filter((_record, index) => !stored[index]);
          if (missing.length > 0) await db.blobs.bulkAdd(missing);
          const place = { projectId: scene.projectId, folderId: scene.folderId };
          return insertBoard({ title: scene.title, ...place }, newId(), {
            elements: scene.elements,
            appState: scene.appState,
            fileIds,
            draftHash,
            searchText,
          });
        });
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
        const currentHash = await sha256Hex(canonicalDraftContent(input.elements));
        const legacy = legacyDraftContent(input.elements);
        const legacyHash = legacy === undefined ? undefined : await sha256Hex(legacy);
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

        const missingFileIds: string[] = [];
        let draftHash = currentHash;
        await db.transaction("rw", db.boards, db.drafts, db.blobs, async () => {
          // A board in the Trash is saved too: the window that still has it open must not lose
          // what is drawn there, and the copy in the Trash is the one that would be restored.
          const board = await db.boards.get(input.boardId);
          if (!board) throw new BoardNotFoundError(input.boardId);

          const stored = await db.blobs.bulkGet(fileIds);
          const missing: BlobRecord[] = [];
          fileIds.forEach((id, index) => {
            if (stored[index]) return;
            // An image that is still loading, or failed to load, has no data yet. The draft is
            // saved all the same; the file is stored by the save that first supplies it.
            const record = offered.get(id);
            if (record) missing.push(record);
            else missingFileIds.push(id);
          });
          if (missing.length > 0) await db.blobs.bulkAdd(missing);

          // A revision issued before D-046 was hashed in the older form: a draft that is exactly
          // that revision keeps its hash, so it does not count as changed.
          draftHash =
            legacyHash !== undefined && board.issuedHash === legacyHash ? legacyHash : currentHash;
          await db.drafts.put(draft);
          await db.boards.put({ ...board, searchText, draftHash, updatedAt: time });
        });
        return { ...draft, draftHash, missingFileIds };
      },
    },

    revisions: createRevisionsRepository({
      db,
      now,
      newId,
      addTrashEntry: createTrashEntryWriter({ db, newId }),
      insertBoard: (input, id, content) => insertBoard(input, id, content),
    }),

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

    trash: createTrashRepository({ db, now, newId }),

    settings: {
      async get<K extends keyof SettingsMap>(key: K) {
        return (await db.settings.get(key))?.value as SettingsMap[K] | undefined;
      },
      async set(key, value) {
        await db.settings.put({ key, value });
      },
    },

    backup: {
      report: () => backup.report(),
      recordFullBackup: (startedAt) => backup.recordFullBackup(startedAt),
      dismissReminder: () => backup.dismissReminder(),
    },

    imports: createImportsRepository({ db, now, newId }),

    library: createLibraryRepository({ db, now, newId }),

    thumbnails: createThumbnailsRepository({ db, now }),
    organise: {
      async move(items, to) {
        return db.transaction(
          "rw",
          db.projects,
          db.folders,
          db.boards,
          async (): Promise<MoveResult> => {
            // Checked again here, against the data as it is now (REDESIGN.md §6.3).
            const place = await livePlace(to);
            if (items.some((item) => item.kind === "project")) {
              throw new InvalidMoveError("A project cannot be moved");
            }
            for (const item of items) {
              if (item.kind === "board" && !(await liveBoard(item.id))) {
                throw new BoardNotFoundError(item.id);
              }
              if (item.kind === "folder") await liveFolder(item.id);
            }
            const isLive = (record: { readonly trashedAt: number | null }) =>
              record.trashedAt === null;
            const projects = (await db.projects.toArray()).filter(isLive);
            const folders = (await db.folders.toArray()).filter(isLive);
            const boards = (await db.boards.toArray()).filter(isLive);
            const plan = planMove({ projects, folders, boards }, items, place);
            if (!plan.ok) {
              if (plan.code === "name-taken") throw new NameTakenError(plan.name ?? "");
              throw new InvalidMoveError(plan.reason);
            }

            const time = now();
            const previous: ItemPlace[] = [];
            const movedBoardIds = new Set<string>();
            const boardById = new Map(boards.map((board) => [board.id, board]));
            const folderById = new Map(folders.map((folder) => [folder.id, folder]));
            for (const folderId of plan.folderIds) {
              const folder = folderById.get(folderId);
              if (!folder) continue;
              previous.push({
                kind: "folder",
                id: folder.id,
                projectId: folder.projectId,
                folderId: folder.parentId,
              });
              await placeFolder(folder, place, time);
              if (folder.projectId !== place.projectId) {
                for (const id of folderSubtree(folders, boards, folder.id).boardIds) {
                  movedBoardIds.add(id);
                }
              }
            }
            for (const boardId of plan.boardIds) {
              const board = boardById.get(boardId);
              if (!board) continue;
              previous.push({
                kind: "board",
                id: board.id,
                projectId: board.projectId,
                folderId: board.folderId,
              });
              await db.boards.put({
                ...board,
                projectId: place.projectId,
                folderId: place.folderId,
                updatedAt: time,
              });
              if (board.projectId !== place.projectId) movedBoardIds.add(board.id);
            }

            // A number that is taken in the project the boards went to warns (ORG-3, DOC-3).
            const clashingNumbers: string[] = [];
            if (movedBoardIds.size > 0) {
              const there = await db.boards.where("projectId").equals(place.projectId).toArray();
              const used = there
                .filter((board) => !movedBoardIds.has(board.id) && board.number !== null)
                .map((board) => ({
                  boardId: board.id,
                  number: board.number ?? "",
                  title: board.title,
                  trashed: board.trashedAt !== null,
                }));
              for (const id of movedBoardIds) {
                const number = boardById.get(id)?.number ?? null;
                if (numberClashes(number, used).length > 0 && number !== null) {
                  clashingNumbers.push(number);
                }
              }
            }
            return { previous, clashingNumbers };
          },
        );
      },

      async putBack(places) {
        await db.transaction("rw", db.projects, db.folders, db.boards, async () => {
          const time = now();
          for (const item of places) {
            const place = await livePlace(item);
            if (item.kind === "folder") {
              await placeFolder(await liveFolder(item.id), place, time);
            } else {
              const board = await liveBoard(item.id);
              if (!board) throw new BoardNotFoundError(item.id);
              await db.boards.put({
                ...board,
                projectId: place.projectId,
                folderId: place.folderId,
                updatedAt: time,
              });
            }
          }
        });
      },
    },

    close() {
      db.close();
    },
  };

  return { storage: trackChanges(storage, () => backup.noteChange()), db };
}

const DEFAULT_PROJECT_NAME = "Untitled project";
const DEFAULT_FOLDER_NAME = "New folder";

function normaliseName(name: string | undefined, fallback: string): string {
  const trimmed = (name ?? "").replace(/\s+/g, " ").trim().slice(0, NAME_MAX_LENGTH).trim();
  return trimmed === "" ? fallback : trimmed;
}

function normaliseTitle(title: string | undefined): string {
  return normaliseName(title, DEFAULT_BOARD_TITLE);
}

/** The custom labels to store with a scheme: the cleaned list for "custom", nothing otherwise. */
function customLabels(
  scheme: ProjectRecord["revisionScheme"],
  labels: readonly string[] | undefined,
): Pick<ProjectRecord, "customRevisionLabels"> {
  if (scheme !== "custom") return {};
  return { customRevisionLabels: parseCustomLabels((labels ?? []).join("\n")) };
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
      defaultStripVariant: DEFAULT_STRIP_VARIANT,
      createdAt: time,
      updatedAt: time,
      trashedAt: null,
    };
    await db.projects.add(unfiled);
  });
}
