import { dataUrlToBytes } from "./dataUrl";
import { ExcalidrawFileError, parseExcalidrawFile } from "./drawingFile";
import { documentName, safeFileName } from "./fileName";
import type { ParsedLibraryFile } from "./library";
import { LibraryFileError, parseLibraryFile } from "./library";
import { NAME_MAX_LENGTH } from "./limits";
import type {
  BoardRecord,
  FolderRecord,
  LibraryItemRecord,
  PersistedAppState,
  ProjectRecord,
  RevisionRecord,
  RevisionScheme,
  StoredElement,
  StripVariant,
} from "./model";
import { UNFILED_PROJECT_ID } from "./model";
import { inIssueOrder, isDuplicateLabel, isRevisionDate, isRevisionScheme } from "./revisions";
import { isStripVariant } from "./strip";
import { boardDisplayName, compareNames } from "./tree";

/**
 * The open data format (EXP-1, DATA-FORMAT.md, ARCHITECTURE §10.1): how the app's records are
 * laid out as real folders, standard `.excalidraw` files, stored PDFs and plain JSON, and how
 * such a tree is read back. The zip export writes it (Phase 8) and the folder mirror will
 * (Phase 9).
 *
 * This module is pure: it plans the tree from records and reads a tree that is already in
 * memory. Writing bytes is `src/format`'s job.
 */

export const FORMAT_NAME = "triya-board";
/** A reader accepts this version and older ones, and refuses newer ones. */
export const FORMAT_VERSION = 1;

/** The folder everything sits in, inside a zip. */
export const ROOT_DIR = "Triya Board";
export const MANIFEST_FILE = "triya.json";
export const PROJECT_FILE = "project.json";
export const LIBRARY_FILE = "library.excalidrawlib";
export const REVISIONS_DIR = "revisions";
export const DRAWING_EXTENSION = ".excalidraw";
export const PDF_EXTENSION = ".pdf";
/** What a mirror folder may also hold (Phase 9). Importers ignore both. */
export const MIRROR_BOOKKEEPING_FILE = ".triya-mirror.json";
export const MIRROR_TRASH_DIR = "_Trash";

export type ExportScope =
  | { readonly kind: "all" }
  | { readonly kind: "project"; readonly projectId: string }
  | { readonly kind: "folder"; readonly folderId: string }
  | { readonly kind: "board"; readonly boardId: string };

export type ScopeKind = ExportScope["kind"];
const SCOPE_KINDS: readonly ScopeKind[] = ["all", "project", "folder", "board"];

/** `triya.json`, at the root of every export. */
export interface TriyaManifest {
  readonly format: typeof FORMAT_NAME;
  readonly formatVersion: number;
  readonly appVersion: string;
  /** ISO 8601. */
  readonly writtenAt: string;
  /** Only `all` counts as a backup (STO-3). */
  readonly scope: ScopeKind;
}

export interface FolderManifest {
  readonly id: string;
  readonly parentId: string | null;
  readonly name: string;
  /** The folder's path inside the project folder, as written. For people; readers use ids. */
  readonly path: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface RevisionManifest {
  readonly id: string;
  /** The revision's place in the board's sequence, from 1. */
  readonly seq: number;
  readonly label: string;
  /** `YYYY-MM-DD` */
  readonly date: string;
  readonly description: string;
  /** When the revision was stored. ISO 8601. */
  readonly issuedAt: string;
  /** The frozen board, relative to the board's folder. */
  readonly scene: string;
  /** The PDF stored at issue, byte for byte, relative to the board's folder. */
  readonly pdf: string;
  readonly pdfEngine: string;
  /** The name the PDF was given at issue (OUT-3). */
  readonly pdfFileName: string;
}

export interface BoardManifest {
  readonly id: string;
  /** Null at the root of the project. */
  readonly folderId: string | null;
  readonly title: string;
  readonly number: string | null;
  /** Null means "the project's default". */
  readonly stripVariant: StripVariant | null;
  /** The board's folder, relative to the project folder. */
  readonly path: string;
  /** The draft, relative to the board's folder. */
  readonly draft: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  /** Oldest first. */
  readonly revisions: readonly RevisionManifest[];
}

/** `project.json`, one per project folder: the authoritative metadata. */
export interface ProjectManifest {
  readonly id: string;
  readonly name: string;
  /** True for the built-in Unfiled project (ORG-4). */
  readonly builtIn: boolean;
  readonly numberPrefix: string;
  readonly revisionScheme: RevisionScheme;
  /** Only with the `custom` scheme. */
  readonly customRevisionLabels?: readonly string[];
  readonly defaultStripVariant: StripVariant;
  readonly createdAt: string;
  readonly updatedAt: string;
  /** Parents before their children. */
  readonly folders: readonly FolderManifest[];
  readonly boards: readonly BoardManifest[];
}

/** The records an export is planned from. Everything in the Trash is left out by the caller. */
export interface ExportInput {
  readonly projects: readonly ProjectRecord[];
  readonly folders: readonly FolderRecord[];
  readonly boards: readonly BoardRecord[];
  /** Each board's revisions that are not in the Trash. */
  readonly revisions: ReadonlyMap<string, readonly RevisionRecord[]>;
  /**
   * The items of the personal library that are not in the Trash, newest first: they go into
   * `library.excalidrawlib` of a full export (STO-4). None when left out.
   */
  readonly library?: readonly LibraryItemRecord[];
}

/** Paths are relative to the root folder, with `/` between the parts. */
export interface PlannedRevision {
  readonly revisionId: string;
  readonly dir: string;
  readonly scenePath: string;
  readonly pdfPath: string;
}

export interface PlannedBoard {
  readonly boardId: string;
  readonly dir: string;
  readonly draftPath: string;
  readonly revisions: readonly PlannedRevision[];
}

export interface PlannedProject {
  readonly projectId: string;
  readonly dir: string;
  readonly manifest: ProjectManifest;
  /** Every folder's directory, parents first. */
  readonly folderDirs: readonly string[];
  readonly boards: readonly PlannedBoard[];
}

export interface ExportPlan {
  readonly scope: ScopeKind;
  readonly projects: readonly PlannedProject[];
}

/** Why something asked for an export cannot be found: it was deleted in the meantime. */
export class ExportTargetError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ExportTargetError";
  }
}

const iso = (time: number) => new Date(time).toISOString();
const join = (...parts: string[]) => parts.filter((part) => part !== "").join("/");

/**
 * Names in one folder, kept apart without regard to case (DATA-FORMAT "Naming rules"): a name
 * that is taken gets " (2)", " (3)", … and every name is safe on Windows, macOS and Linux.
 */
export class FolderNames {
  private readonly taken = new Set<string>();

  constructor(reserved: readonly string[] = []) {
    for (const name of reserved) this.taken.add(name.toLowerCase());
  }

  /** A name for `wanted` that nothing else in this folder has, and takes it. */
  claim(wanted: string): string {
    const base = safeFileName(wanted);
    if (this.take(base)) return base;
    for (let count = 2; ; count += 1) {
      const suffix = ` (${count})`;
      const candidate = `${safeFileName(wanted, NAME_MAX_LENGTH - suffix.length)}${suffix}`;
      if (this.take(candidate)) return candidate;
    }
  }

  private take(name: string): boolean {
    const key = name.toLowerCase();
    if (this.taken.has(key)) return false;
    this.taken.add(key);
    return true;
  }
}

/** A file name with an extension, the name cut short enough that the whole stays in bounds. */
function fileName(name: string, extension: string): string {
  return `${safeFileName(name, NAME_MAX_LENGTH - extension.length)}${extension}`;
}

/** What goes into an export of one scope, project by project. */
interface Selection {
  readonly project: ProjectRecord;
  readonly folders: readonly FolderRecord[];
  readonly boards: readonly BoardRecord[];
}

/** The live folders of a project whose parents are live too, and the boards in them. */
function liveTree(input: ExportInput, project: ProjectRecord): Selection {
  const inProject = input.folders.filter((folder) => folder.projectId === project.id);
  const byId = new Map(inProject.map((folder) => [folder.id, folder]));
  const reachable = new Set<string>();
  const isReachable = (folder: FolderRecord, seen = new Set<string>()): boolean => {
    if (reachable.has(folder.id)) return true;
    if (seen.has(folder.id)) return false;
    seen.add(folder.id);
    if (folder.parentId === null) return true;
    const parent = byId.get(folder.parentId);
    return parent !== undefined && isReachable(parent, seen);
  };
  for (const folder of inProject) {
    if (isReachable(folder)) reachable.add(folder.id);
  }
  return {
    project,
    folders: inProject.filter((folder) => reachable.has(folder.id)),
    boards: input.boards.filter(
      (board) =>
        board.projectId === project.id &&
        (board.folderId === null || reachable.has(board.folderId)),
    ),
  };
}

/** A folder and the folders above it, up to the root of its project. */
function chainOf(folderId: string | null, folders: readonly FolderRecord[]): FolderRecord[] {
  const byId = new Map(folders.map((folder) => [folder.id, folder]));
  const chain: FolderRecord[] = [];
  let current = folderId === null ? undefined : byId.get(folderId);
  while (current && !chain.includes(current)) {
    chain.unshift(current);
    current = current.parentId === null ? undefined : byId.get(current.parentId);
  }
  return chain;
}

/** A folder and everything below it. */
function subtreeOf(folderId: string, folders: readonly FolderRecord[]): Set<string> {
  const inside = new Set([folderId]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const folder of folders) {
      if (folder.parentId !== null && inside.has(folder.parentId) && !inside.has(folder.id)) {
        inside.add(folder.id);
        grew = true;
      }
    }
  }
  return inside;
}

function select(input: ExportInput, scope: ExportScope): Selection[] {
  const projectsInOrder = [...input.projects].sort((a, b) => {
    if (a.id === UNFILED_PROJECT_ID) return -1;
    if (b.id === UNFILED_PROJECT_ID) return 1;
    return compareNames(a.name, b.name) || (a.id < b.id ? -1 : 1);
  });
  const projectOf = (id: string) => {
    const project = input.projects.find((candidate) => candidate.id === id);
    if (!project) throw new ExportTargetError("The project is no longer there.");
    return project;
  };
  switch (scope.kind) {
    case "all":
      return projectsInOrder.map((project) => liveTree(input, project));
    case "project":
      return [liveTree(input, projectOf(scope.projectId))];
    case "folder": {
      const folder = input.folders.find((candidate) => candidate.id === scope.folderId);
      if (!folder) throw new ExportTargetError("The folder is no longer there.");
      const tree = liveTree(input, projectOf(folder.projectId));
      if (!tree.folders.includes(folder)) {
        throw new ExportTargetError("The folder is no longer there.");
      }
      const inside = subtreeOf(folder.id, tree.folders);
      const above = chainOf(folder.parentId, tree.folders);
      return [
        {
          project: tree.project,
          folders: [...above, ...tree.folders.filter((candidate) => inside.has(candidate.id))],
          boards: tree.boards.filter(
            (board) => board.folderId !== null && inside.has(board.folderId),
          ),
        },
      ];
    }
    case "board": {
      const board = input.boards.find((candidate) => candidate.id === scope.boardId);
      if (!board) throw new ExportTargetError("The board is no longer there.");
      const tree = liveTree(input, projectOf(board.projectId));
      if (!tree.boards.includes(board)) {
        throw new ExportTargetError("The board is no longer there.");
      }
      return [
        { project: tree.project, folders: chainOf(board.folderId, tree.folders), boards: [board] },
      ];
    }
  }
}

function compareFolders(a: FolderRecord, b: FolderRecord): number {
  return compareNames(a.name, b.name) || (a.sortKey < b.sortKey ? -1 : 1) || (a.id < b.id ? -1 : 1);
}

function compareBoards(a: BoardRecord, b: BoardRecord): number {
  return (
    compareNames(boardDisplayName(a), boardDisplayName(b)) ||
    a.createdAt - b.createdAt ||
    (a.id < b.id ? -1 : 1)
  );
}

function planProject(
  selection: Selection,
  projectDir: string,
  revisionsOf: (boardId: string) => readonly RevisionRecord[],
): PlannedProject {
  const { project } = selection;
  const childBoards = (folderId: string | null) =>
    selection.boards.filter((board) => board.folderId === folderId).sort(compareBoards);

  const folderManifests: FolderManifest[] = [];
  const folderDirs: string[] = [];
  const boards: PlannedBoard[] = [];
  const boardManifests: BoardManifest[] = [];

  const planBoard = (board: BoardRecord, parentPath: string, names: FolderNames) => {
    const dirName = names.claim(documentName({ ...board, revision: null }));
    const path = join(parentPath, dirName);
    const dir = join(projectDir, path);
    const draft = fileName(dirName, DRAWING_EXTENSION);
    const revisionNames = new FolderNames();
    const revisions = inIssueOrder(revisionsOf(board.id));
    const planned: PlannedRevision[] = [];
    const manifests: RevisionManifest[] = [];
    for (const revision of revisions) {
      const revisionDir = join(REVISIONS_DIR, revisionNames.claim(`Rev ${revision.label}`));
      const base = documentName({ ...board, revision: revision.label });
      const scene = join(revisionDir, fileName(base, DRAWING_EXTENSION));
      const pdf = join(revisionDir, fileName(base, PDF_EXTENSION));
      planned.push({
        revisionId: revision.id,
        dir: join(dir, revisionDir),
        scenePath: join(dir, scene),
        pdfPath: join(dir, pdf),
      });
      manifests.push({
        id: revision.id,
        seq: revision.seq,
        label: revision.label,
        date: revision.date,
        description: revision.description,
        issuedAt: iso(revision.issuedAt),
        scene,
        pdf,
        pdfEngine: revision.pdfEngine,
        pdfFileName: revision.pdfFileName,
      });
    }
    boards.push({ boardId: board.id, dir, draftPath: join(dir, draft), revisions: planned });
    boardManifests.push({
      id: board.id,
      folderId: board.folderId,
      title: board.title,
      number: board.number,
      stripVariant: board.stripVariant,
      path,
      draft,
      createdAt: iso(board.createdAt),
      updatedAt: iso(board.updatedAt),
      revisions: manifests,
    });
  };

  // Folders before boards in each folder, so a folder keeps its plain name over a board's.
  const planFolder = (parentId: string | null, parentPath: string, names: FolderNames) => {
    const folders = selection.folders
      .filter((folder) => folder.parentId === parentId)
      .sort(compareFolders);
    const placed = folders.map((folder) => {
      const path = join(parentPath, names.claim(folder.name));
      folderManifests.push({
        id: folder.id,
        parentId: folder.parentId,
        name: folder.name,
        path,
        createdAt: iso(folder.createdAt),
        updatedAt: iso(folder.updatedAt),
      });
      folderDirs.push(join(projectDir, path));
      return { folder, path };
    });
    for (const board of childBoards(parentId)) planBoard(board, parentPath, names);
    for (const { folder, path } of placed) planFolder(folder.id, path, new FolderNames());
  };
  planFolder(null, "", new FolderNames([PROJECT_FILE]));

  const manifest: ProjectManifest = {
    id: project.id,
    name: project.name,
    builtIn: project.id === UNFILED_PROJECT_ID,
    numberPrefix: project.numberPrefix,
    revisionScheme: project.revisionScheme,
    ...(project.revisionScheme === "custom"
      ? { customRevisionLabels: [...(project.customRevisionLabels ?? [])] }
      : {}),
    defaultStripVariant: project.defaultStripVariant,
    createdAt: iso(project.createdAt),
    updatedAt: iso(project.updatedAt),
    folders: folderManifests,
    boards: boardManifests,
  };
  return { projectId: project.id, dir: projectDir, manifest, folderDirs, boards };
}

/**
 * Plans an export: which folders and files it holds, under which names, and what each
 * `project.json` says. Everything in the input is taken as live; the Trash is left out by the
 * caller. Throws `ExportTargetError` when the scope's project, folder or board is not there.
 */
export function planExport(input: ExportInput, scope: ExportScope): ExportPlan {
  const rootNames = new FolderNames([
    MANIFEST_FILE,
    LIBRARY_FILE,
    MIRROR_BOOKKEEPING_FILE,
    MIRROR_TRASH_DIR,
  ]);
  const revisionsOf = (boardId: string) => input.revisions.get(boardId) ?? [];
  return {
    scope: scope.kind,
    projects: select(input, scope).map((selection) =>
      planProject(selection, rootNames.claim(selection.project.name), revisionsOf),
    ),
  };
}

export function triyaManifest(scope: ScopeKind, appVersion: string, writtenAt: number) {
  const manifest: TriyaManifest = {
    format: FORMAT_NAME,
    formatVersion: FORMAT_VERSION,
    appVersion,
    writtenAt: iso(writtenAt),
    scope,
  };
  return manifest;
}

/** JSON as the format writes it: two-space indented, with a final newline. */
export function formatJson(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

/** The name an export's zip is offered under: "Triya Board backup 2026-12-06.zip". */
export function exportFileName(
  scope: ScopeKind,
  subject: string,
  writtenAt: number,
  utcOffsetMinutes = 0,
): string {
  const local = new Date(writtenAt - utcOffsetMinutes * 60_000);
  const day = local.toISOString().slice(0, 10);
  const base = scope === "all" ? `Triya Board backup ${day}` : `${subject} ${day}`;
  return fileName(base, ".zip");
}

// ---------------------------------------------------------------------------------------------
// Reading an export back (EXP-3)
// ---------------------------------------------------------------------------------------------

/** Why an export cannot be imported, in words for the user. Nothing has been written. */
export class ImportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ImportError";
  }
}

export interface ImportedFile {
  readonly id: string;
  readonly mimeType: string;
  readonly bytes: Uint8Array<ArrayBuffer>;
}

/** A drawing as read from an `.excalidraw` file in the export. */
export interface ImportedScene {
  readonly elements: readonly StoredElement[];
  readonly appState: PersistedAppState;
  readonly files: readonly ImportedFile[];
}

export interface ImportedRevision {
  readonly seq: number;
  readonly label: string;
  readonly date: string;
  readonly description: string;
  readonly issuedAt: number;
  readonly pdfEngine: string;
  readonly pdfFileName: string;
  readonly scene: ImportedScene;
  /** Byte for byte as it was stored at issue. */
  readonly pdf: Uint8Array<ArrayBuffer>;
}

export interface ImportedBoard {
  /** The id in the export. Used only to connect records within one import. */
  readonly key: string;
  readonly folderKey: string | null;
  readonly title: string;
  readonly number: string | null;
  readonly stripVariant: StripVariant | null;
  readonly createdAt: number;
  readonly updatedAt: number;
  readonly draft: ImportedScene;
  /** Oldest first. */
  readonly revisions: readonly ImportedRevision[];
}

export interface ImportedFolder {
  readonly key: string;
  readonly parentKey: string | null;
  readonly name: string;
  readonly createdAt: number;
  readonly updatedAt: number;
}

export interface ImportedProject {
  readonly name: string;
  readonly builtIn: boolean;
  readonly numberPrefix: string;
  readonly revisionScheme: RevisionScheme;
  readonly customRevisionLabels?: readonly string[];
  readonly defaultStripVariant: StripVariant;
  readonly createdAt: number;
  readonly updatedAt: number;
  /** Parents before their children. */
  readonly folders: readonly ImportedFolder[];
  readonly boards: readonly ImportedBoard[];
}

export interface ImportedExport {
  readonly formatVersion: number;
  readonly appVersion: string;
  /** When the export was written, or null when it does not say. */
  readonly writtenAt: number | null;
  readonly scope: ScopeKind;
  readonly projects: readonly ImportedProject[];
  /** The export's personal library (STO-4), when it has `library.excalidrawlib`. */
  readonly library?: ParsedLibraryFile;
}

export interface ImportSummary {
  readonly projects: number;
  readonly folders: number;
  readonly boards: number;
  readonly revisions: number;
  /** Items in the export's library, before those the library has already are left out. */
  readonly libraryItems: number;
}

export function summariseImport(imported: ImportedExport): ImportSummary {
  let folders = 0;
  let boards = 0;
  let revisions = 0;
  for (const project of imported.projects) {
    folders += project.folders.length;
    boards += project.boards.length;
    for (const board of project.boards) revisions += board.revisions.length;
  }
  return {
    projects: imported.projects.length,
    folders,
    boards,
    revisions,
    libraryItems: imported.library?.items.length ?? 0,
  };
}

const NOT_AN_EXPORT =
  "This zip is not a Triya Board export. Choose a zip made with “Back up everything” or “Export as zip”.";
const damaged = (what: string) =>
  new ImportError(`The export is incomplete or damaged: ${what}. Nothing was imported.`);

type Json = Record<string, unknown>;
const isRecord = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function text(record: Json, key: string, where: string): string {
  const value = record[key];
  if (typeof value !== "string") throw damaged(`${where} has no ${key}`);
  return value;
}

function textOrNull(record: Json, key: string, where: string): string | null {
  const value = record[key];
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") throw damaged(`${where} has a ${key} that is not text`);
  return value;
}

function time(record: Json, key: string, where: string): number {
  const value = Date.parse(text(record, key, where));
  if (Number.isNaN(value)) throw damaged(`${where} has a ${key} that is not a date`);
  return value;
}

/** Entries of the zip, by path. Folders (paths ending in `/`) are not entries. */
export type ExportFiles = ReadonlyMap<string, Uint8Array>;

const decoder = new TextDecoder();

function readJson(files: ExportFiles, path: string, what: string): Json {
  const bytes = files.get(path);
  if (!bytes) throw damaged(`${what} (“${path}”) is missing`);
  let value: unknown;
  try {
    value = JSON.parse(decoder.decode(bytes));
  } catch {
    throw damaged(`${what} (“${path}”) cannot be read`);
  }
  if (!isRecord(value)) throw damaged(`${what} (“${path}”) cannot be read`);
  return value;
}

function readScene(files: ExportFiles, path: string): ImportedScene {
  const bytes = files.get(path);
  if (!bytes) throw damaged(`the drawing “${path}” is missing`);
  let parsed: ReturnType<typeof parseExcalidrawFile>;
  try {
    parsed = parseExcalidrawFile(decoder.decode(bytes), { keepView: true });
  } catch (error) {
    if (error instanceof ExcalidrawFileError) throw damaged(`the drawing “${path}” cannot be read`);
    throw error;
  }
  const embedded = parsed.files.flatMap((file): ImportedFile[] => {
    try {
      const { bytes: data, mimeType } = dataUrlToBytes(file.dataURL);
      return [{ id: file.id, mimeType: file.mimeType || mimeType, bytes: data }];
    } catch {
      // A picture that cannot be decoded is left out, as when a plain file is opened (EXP-5).
      return [];
    }
  });
  return { elements: parsed.elements, appState: parsed.appState, files: embedded };
}

const dirOf = (path: string) => path.slice(0, path.lastIndexOf("/") + 1);
const ignored = (path: string) =>
  path.startsWith("__MACOSX/") || path.split("/").includes(".DS_Store");

/** Where the export's root is inside the zip: the folder that holds `triya.json`. */
function findRoot(files: ExportFiles): string {
  const candidates = [...files.keys()]
    .filter((path) => !ignored(path))
    .filter((path) => path === MANIFEST_FILE || path.endsWith(`/${MANIFEST_FILE}`))
    .map(dirOf);
  if (candidates.length === 0) throw new ImportError(NOT_AN_EXPORT);
  const depth = (dir: string) => dir.split("/").length;
  const shallowest = Math.min(...candidates.map(depth));
  const roots = candidates.filter((dir) => depth(dir) === shallowest);
  if (roots.length > 1) {
    throw new ImportError("This zip holds more than one export. Import them one at a time.");
  }
  return roots[0] ?? "";
}

function readProject(files: ExportFiles, root: string, projectDir: string): ImportedProject {
  const where = `the project “${projectDir}”`;
  const manifest = readJson(
    files,
    `${root}${projectDir}/${PROJECT_FILE}`,
    `${where}'s project.json`,
  );
  const name = text(manifest, "name", where);
  const scheme = manifest.revisionScheme;
  if (!isRevisionScheme(scheme)) throw damaged(`${where} has an unknown revision scheme`);
  const variant = manifest.defaultStripVariant;
  if (!isStripVariant(variant)) throw damaged(`${where} has an unknown title strip`);
  const customLabels = manifest.customRevisionLabels;
  if (
    customLabels !== undefined &&
    (!Array.isArray(customLabels) || !customLabels.every((label) => typeof label === "string"))
  ) {
    throw damaged(`${where} has custom revision labels that cannot be read`);
  }
  if (!Array.isArray(manifest.folders) || !Array.isArray(manifest.boards)) {
    throw damaged(`${where} has no list of folders and boards`);
  }

  const folders: ImportedFolder[] = manifest.folders.map((entry, index) => {
    if (!isRecord(entry)) throw damaged(`${where} has a folder that cannot be read`);
    const folderWhere = `folder ${index + 1} of ${where}`;
    return {
      key: text(entry, "id", folderWhere),
      parentKey: textOrNull(entry, "parentId", folderWhere),
      name: text(entry, "name", folderWhere),
      createdAt: time(entry, "createdAt", folderWhere),
      updatedAt: time(entry, "updatedAt", folderWhere),
    };
  });
  const folderKeys = new Set(folders.map((folder) => folder.key));
  if (folderKeys.size !== folders.length) throw damaged(`${where} lists a folder twice`);
  // Parents before children, and every parent there: a tree, not a loop.
  const placed = new Set<string>();
  const ordered: ImportedFolder[] = [];
  let pending = folders;
  while (pending.length > 0) {
    const ready = pending.filter(
      (folder) => folder.parentKey === null || placed.has(folder.parentKey),
    );
    if (ready.length === 0) throw damaged(`${where} has folders whose parent is missing`);
    for (const folder of ready) {
      placed.add(folder.key);
      ordered.push(folder);
    }
    pending = pending.filter((folder) => !placed.has(folder.key));
  }

  const boardKeys = new Set<string>();
  const boards: ImportedBoard[] = manifest.boards.map((entry, index) => {
    if (!isRecord(entry)) throw damaged(`${where} has a board that cannot be read`);
    const boardWhere = `board ${index + 1} of ${where}`;
    const key = text(entry, "id", boardWhere);
    if (boardKeys.has(key)) throw damaged(`${where} lists a board twice`);
    boardKeys.add(key);
    const folderKey = textOrNull(entry, "folderId", boardWhere);
    if (folderKey !== null && !folderKeys.has(folderKey)) {
      throw damaged(`${boardWhere} is in a folder that is not listed`);
    }
    const stripVariant = entry.stripVariant ?? null;
    if (stripVariant !== null && !isStripVariant(stripVariant)) {
      throw damaged(`${boardWhere} has an unknown title strip`);
    }
    const boardDir = `${root}${projectDir}/${text(entry, "path", boardWhere)}/`;
    if (!Array.isArray(entry.revisions)) throw damaged(`${boardWhere} has no list of revisions`);
    const labels: string[] = [];
    const revisions = entry.revisions.map((revision, revisionIndex): ImportedRevision => {
      if (!isRecord(revision)) throw damaged(`${boardWhere} has a revision that cannot be read`);
      const revisionWhere = `revision ${revisionIndex + 1} of ${boardWhere}`;
      const label = text(revision, "label", revisionWhere).trim();
      if (label === "" || isDuplicateLabel(label, labels)) {
        throw damaged(`${revisionWhere} has a missing or repeated label`);
      }
      labels.push(label);
      const date = text(revision, "date", revisionWhere);
      if (!isRevisionDate(date)) throw damaged(`${revisionWhere} has a date that is not one`);
      const seq = revision.seq;
      if (typeof seq !== "number" || !Number.isInteger(seq) || seq < 1) {
        throw damaged(`${revisionWhere} has no place in the sequence`);
      }
      const pdfPath = boardDir + text(revision, "pdf", revisionWhere);
      const pdf = files.get(pdfPath);
      if (!pdf) throw damaged(`the PDF “${pdfPath}” is missing`);
      return {
        seq,
        label,
        date,
        description: typeof revision.description === "string" ? revision.description : "",
        issuedAt: time(revision, "issuedAt", revisionWhere),
        pdfEngine: text(revision, "pdfEngine", revisionWhere),
        pdfFileName: text(revision, "pdfFileName", revisionWhere),
        scene: readScene(files, boardDir + text(revision, "scene", revisionWhere)),
        pdf: Uint8Array.from(pdf),
      };
    });
    return {
      key,
      folderKey,
      title: text(entry, "title", boardWhere),
      number: textOrNull(entry, "number", boardWhere),
      stripVariant,
      createdAt: time(entry, "createdAt", boardWhere),
      updatedAt: time(entry, "updatedAt", boardWhere),
      draft: readScene(files, boardDir + text(entry, "draft", boardWhere)),
      revisions: inIssueOrder(revisions),
    };
  });

  return {
    name,
    builtIn: manifest.builtIn === true,
    numberPrefix: typeof manifest.numberPrefix === "string" ? manifest.numberPrefix : "",
    revisionScheme: scheme,
    ...(scheme === "custom" ? { customRevisionLabels: (customLabels ?? []) as string[] } : {}),
    defaultStripVariant: variant,
    createdAt: time(manifest, "createdAt", where),
    updatedAt: time(manifest, "updatedAt", where),
    folders: ordered,
    boards,
  };
}

/** The personal library of an export (STO-4), or undefined when it has none. */
function readLibrary(files: ExportFiles, path: string): ParsedLibraryFile | undefined {
  const bytes = files.get(path);
  if (!bytes) return undefined;
  try {
    return parseLibraryFile(decoder.decode(bytes));
  } catch (error) {
    if (error instanceof LibraryFileError) throw damaged(`the library “${path}” cannot be read`);
    throw error;
  }
}

/**
 * Reads an export that is in memory, entry by entry (EXP-3). Everything is checked before
 * anything is returned: an export that is partial, damaged, foreign or from a newer format is
 * refused with an `ImportError` that says why, and the caller then writes nothing.
 */
export function readExport(files: ExportFiles): ImportedExport {
  const root = findRoot(files);
  const manifest = readJson(files, `${root}${MANIFEST_FILE}`, MANIFEST_FILE);
  if (manifest.format !== FORMAT_NAME) throw new ImportError(NOT_AN_EXPORT);
  const version = manifest.formatVersion;
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1) {
    throw new ImportError(NOT_AN_EXPORT);
  }
  if (version > FORMAT_VERSION) {
    throw new ImportError(
      `This export was written by a newer version of Triya Board (format ${version}; this app reads up to ${FORMAT_VERSION}). Update the app, then import it again. Nothing was imported.`,
    );
  }
  const scope = SCOPE_KINDS.find((kind) => kind === manifest.scope) ?? "all";
  const writtenAt =
    typeof manifest.writtenAt === "string" ? Date.parse(manifest.writtenAt) : Number.NaN;

  const projectDirs = new Set<string>();
  for (const path of files.keys()) {
    if (!path.startsWith(root) || ignored(path)) continue;
    const parts = path.slice(root.length).split("/");
    if (parts.length === 2 && parts[1] === PROJECT_FILE && parts[0] !== MIRROR_TRASH_DIR) {
      projectDirs.add(parts[0] ?? "");
    }
  }
  if (projectDirs.size === 0) throw damaged("it holds no project");
  const projects = [...projectDirs]
    .sort(compareNames)
    .map((dir) => readProject(files, root, dir))
    // The built-in Unfiled project first, as everywhere.
    .sort((a, b) => Number(b.builtIn) - Number(a.builtIn));

  const library = readLibrary(files, `${root}${LIBRARY_FILE}`);

  return {
    formatVersion: version,
    appVersion: typeof manifest.appVersion === "string" ? manifest.appVersion : "",
    writtenAt: Number.isNaN(writtenAt) ? null : writtenAt,
    scope,
    projects,
    ...(library ? { library } : {}),
  };
}
