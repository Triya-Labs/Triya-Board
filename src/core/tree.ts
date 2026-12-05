import type { BoardRecord, FolderRecord, ProjectRecord } from "./model";
import { UNFILED_PROJECT_ID } from "./model";

/**
 * The project tree (ORG-1): projects hold folders nested to any depth, which hold boards. Pure
 * functions over the stored records. Nothing here recurses, so a very deep tree cannot overflow
 * the stack, and a broken parent link (a cycle, or a parent that is gone) cannot hang the app:
 * such an item is shown at the root of its project.
 */

export interface TreeInput {
  readonly projects: readonly ProjectRecord[];
  readonly folders: readonly FolderRecord[];
  readonly boards: readonly BoardRecord[];
}

export type TreeRow =
  | {
      readonly kind: "project";
      readonly id: string;
      readonly depth: 0;
      readonly project: ProjectRecord;
      readonly expanded: boolean;
      /** Boards anywhere inside. */
      readonly boardCount: number;
    }
  | {
      readonly kind: "folder";
      readonly id: string;
      readonly depth: number;
      readonly folder: FolderRecord;
      readonly expanded: boolean;
      readonly boardCount: number;
    }
  | {
      readonly kind: "board";
      readonly id: string;
      readonly depth: number;
      readonly board: BoardRecord;
    };

let collator: Intl.Collator | undefined;

/** Orders names the way people expect: without regard to case, and "2" before "10". */
export function compareNames(a: string, b: string): number {
  collator ??= new Intl.Collator("en", { numeric: true, sensitivity: "base" });
  return collator.compare(a, b);
}

/** A board as it is named in lists: its number, if it has one, then its title. */
export function boardDisplayName(board: Pick<BoardRecord, "title" | "number">): string {
  return board.number ? `${board.number} ${board.title}` : board.title;
}

function compareFolders(a: FolderRecord, b: FolderRecord): number {
  return (
    compareNames(a.name, b.name) || (a.sortKey < b.sortKey ? -1 : a.sortKey > b.sortKey ? 1 : 0)
  );
}

function compareBoards(a: BoardRecord, b: BoardRecord): number {
  return compareNames(boardDisplayName(a), boardDisplayName(b)) || a.createdAt - b.createdAt;
}

/** The built-in Unfiled project first, then the others by name. */
export function compareProjects(a: ProjectRecord, b: ProjectRecord): number {
  if (a.id === UNFILED_PROJECT_ID) return b.id === UNFILED_PROJECT_ID ? 0 : -1;
  if (b.id === UNFILED_PROJECT_ID) return 1;
  return compareNames(a.name, b.name);
}

interface Index {
  /** Folders by the place they are shown in: `<projectId>` at the root, else `<folderId>`. */
  readonly foldersIn: Map<string, FolderRecord[]>;
  readonly boardsIn: Map<string, BoardRecord[]>;
}

function push<T>(map: Map<string, T[]>, key: string, value: T): void {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

/**
 * True when a folder is shown under its parent. A folder whose parent is gone or sits in another
 * project is shown at the root of its own project instead, and so is every folder of a circle
 * of parents; none of that can be made through the app, but stored data is never trusted to be
 * tidy.
 */
function isNested(folder: FolderRecord, byId: ReadonlyMap<string, FolderRecord>): boolean {
  const seen = new Set([folder.id]);
  let current = folder;
  while (current.parentId !== null) {
    const parent = byId.get(current.parentId);
    if (!parent || parent.projectId !== current.projectId) return current !== folder;
    // Back at the start: the folder is part of a circle.
    if (parent.id === folder.id) return false;
    // A circle further up, which this folder merely hangs from.
    if (seen.has(parent.id)) return true;
    seen.add(parent.id);
    current = parent;
  }
  return current !== folder;
}

function indexTree(input: TreeInput): Index {
  const byId = new Map(input.folders.map((folder) => [folder.id, folder]));
  const foldersIn = new Map<string, FolderRecord[]>();
  const boardsIn = new Map<string, BoardRecord[]>();
  for (const folder of input.folders) {
    const parentId = folder.parentId;
    const nested = parentId !== null && isNested(folder, byId);
    push(foldersIn, nested ? parentId : folder.projectId, folder);
  }
  for (const board of input.boards) {
    const folderId = board.folderId;
    const inFolder = folderId !== null && byId.get(folderId)?.projectId === board.projectId;
    push(boardsIn, inFolder ? folderId : board.projectId, board);
  }
  for (const list of foldersIn.values()) list.sort(compareFolders);
  for (const list of boardsIn.values()) list.sort(compareBoards);
  return { foldersIn, boardsIn };
}

/** How many boards sit in a place or anywhere below it. `key` is a project id or a folder id. */
function countBoards(index: Index, key: string): number {
  let count = 0;
  const pending = [key];
  for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
    count += index.boardsIn.get(next)?.length ?? 0;
    for (const folder of index.foldersIn.get(next) ?? []) pending.push(folder.id);
  }
  return count;
}

/**
 * The tree as the rows the home screen shows, top to bottom: each project, and under an open
 * project or folder its folders and then its boards. `collapsed` holds the ids of the projects
 * and folders the user has folded shut.
 */
export function buildTreeRows(input: TreeInput, collapsed: ReadonlySet<string>): TreeRow[] {
  const index = indexTree(input);
  const rows: TreeRow[] = [];

  type Pending =
    | { readonly folder: FolderRecord; readonly depth: number }
    | { readonly board: BoardRecord; readonly depth: number };
  /** What is inside a place, as a stack: the next row to show is on top. */
  const contents = (key: string, depth: number): Pending[] => {
    const inside: Pending[] = [
      ...(index.foldersIn.get(key) ?? []).map((folder) => ({ folder, depth })),
      ...(index.boardsIn.get(key) ?? []).map((board) => ({ board, depth })),
    ];
    return inside.reverse();
  };

  for (const project of [...input.projects].sort(compareProjects)) {
    const expanded = !collapsed.has(project.id);
    rows.push({
      kind: "project",
      id: project.id,
      depth: 0,
      project,
      expanded,
      boardCount: countBoards(index, project.id),
    });
    if (!expanded) continue;
    const stack = contents(project.id, 1);
    for (let item = stack.pop(); item !== undefined; item = stack.pop()) {
      if ("board" in item) {
        rows.push({ kind: "board", id: item.board.id, depth: item.depth, board: item.board });
        continue;
      }
      const open = !collapsed.has(item.folder.id);
      rows.push({
        kind: "folder",
        id: item.folder.id,
        depth: item.depth,
        folder: item.folder,
        expanded: open,
        boardCount: countBoards(index, item.folder.id),
      });
      if (open) stack.push(...contents(item.folder.id, item.depth + 1));
    }
  }
  return rows;
}

export interface Subtree {
  /** The folder itself first, then every folder below it. */
  readonly folderIds: string[];
  /** Every board in any of those folders. */
  readonly boardIds: string[];
}

/**
 * A folder and everything below it, by the parent links as they are stored. `folders` and
 * `boards` decide what counts: pass live records to get the live subtree.
 */
export function folderSubtree(
  folders: readonly FolderRecord[],
  boards: readonly BoardRecord[],
  folderId: string,
): Subtree {
  const children = new Map<string, string[]>();
  for (const folder of folders) {
    if (folder.parentId !== null) push(children, folder.parentId, folder.id);
  }
  const folderIds: string[] = [];
  const seen = new Set<string>();
  const pending = [folderId];
  for (let next = pending.shift(); next !== undefined; next = pending.shift()) {
    if (seen.has(next)) continue;
    seen.add(next);
    folderIds.push(next);
    pending.push(...(children.get(next) ?? []));
  }
  const boardIds = boards
    .filter((board) => board.folderId !== null && seen.has(board.folderId))
    .map((board) => board.id);
  return { folderIds, boardIds };
}

/** True when `candidateId` is `folderId` itself or a folder somewhere below it. */
export function isInsideFolder(
  folders: readonly FolderRecord[],
  folderId: string,
  candidateId: string,
): boolean {
  return folderSubtree(folders, [], folderId).folderIds.includes(candidateId);
}

/**
 * A place in words, for lists and the Trash: "Pump Station / Sketches / Piping". `folderId` null
 * is the root of the project.
 */
export function locationPath(
  projects: readonly Pick<ProjectRecord, "id" | "name">[],
  folders: readonly Pick<FolderRecord, "id" | "name" | "parentId">[],
  projectId: string,
  folderId: string | null,
): string {
  const byId = new Map(folders.map((folder) => [folder.id, folder]));
  const names: string[] = [];
  const seen = new Set<string>();
  for (let id = folderId; id !== null && !seen.has(id); ) {
    seen.add(id);
    const folder = byId.get(id);
    if (!folder) break;
    names.unshift(folder.name);
    id = folder.parentId;
  }
  const project = projects.find((candidate) => candidate.id === projectId);
  return [project?.name ?? "Unfiled", ...names].join(" / ");
}

/** A place something can be moved to (ORG-2): the root of a project, or a folder. */
export interface Destination {
  readonly projectId: string;
  /** Null for the root of the project. */
  readonly folderId: string | null;
  readonly name: string;
  readonly depth: number;
  /** Why this place cannot be chosen, or null when it can. */
  readonly unavailable: "current" | "inside-itself" | null;
}

/** What is being moved, and where it is now. */
export type Moving =
  | { readonly kind: "board"; readonly projectId: string; readonly folderId: string | null }
  | {
      readonly kind: "folder";
      readonly id: string;
      readonly projectId: string;
      readonly parentId: string | null;
    };

/**
 * Every place the Move dialog offers, top to bottom: each project and all its folders. The place
 * the item is in already cannot be chosen, and a folder cannot go into itself or below itself.
 */
export function moveDestinations(input: TreeInput, moving: Moving): Destination[] {
  const rows = buildTreeRows({ ...input, boards: [] }, new Set());
  const inside =
    moving.kind === "folder"
      ? new Set(folderSubtree(input.folders, [], moving.id).folderIds)
      : new Set<string>();
  const currentFolder = moving.kind === "folder" ? moving.parentId : moving.folderId;
  const destinations: Destination[] = [];
  for (const row of rows) {
    if (row.kind === "board") continue;
    const projectId = row.kind === "project" ? row.project.id : row.folder.projectId;
    const folderId = row.kind === "project" ? null : row.folder.id;
    const current = projectId === moving.projectId && folderId === currentFolder;
    destinations.push({
      projectId,
      folderId,
      name: row.kind === "project" ? row.project.name : row.folder.name,
      depth: row.depth,
      unavailable:
        folderId !== null && inside.has(folderId) ? "inside-itself" : current ? "current" : null,
    });
  }
  return destinations;
}
