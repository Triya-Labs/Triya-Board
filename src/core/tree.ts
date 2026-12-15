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
      /**
       * Nothing is inside: no folder and no board, filter or not. Drawn without a chevron and
       * closed, as a file explorer draws an empty folder, so the row under it never looks as
       * if it were inside (DECISIONS D-048).
       */
      readonly empty: boolean;
    }
  | {
      readonly kind: "folder";
      readonly id: string;
      readonly depth: number;
      readonly folder: FolderRecord;
      readonly expanded: boolean;
      readonly boardCount: number;
      readonly empty: boolean;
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

/** How the Explorer orders what is inside a place (REDESIGN.md §6.1, Q3). Folders always come first. */
export type TreeSort = "name" | "number" | "changed";

export const TREE_SORTS: readonly { readonly sort: TreeSort; readonly name: string }[] = [
  { sort: "name", name: "Name" },
  { sort: "number", name: "Number" },
  { sort: "changed", name: "Last changed" },
];

export function isTreeSort(value: unknown): value is TreeSort {
  return value === "name" || value === "number" || value === "changed";
}

export interface TreeOptions {
  /** Defaults to "name". */
  readonly sort?: TreeSort;
  /**
   * Shows only what matches this text, and the projects and folders it is in, all unfolded.
   * Whatever is inside a matching project or folder is shown too. Blank shows everything.
   */
  readonly filter?: string;
}

const bySortKey = (a: FolderRecord, b: FolderRecord) =>
  a.sortKey < b.sortKey ? -1 : a.sortKey > b.sortKey ? 1 : 0;

function compareFolders(a: FolderRecord, b: FolderRecord): number {
  return compareNames(a.name, b.name) || bySortKey(a, b);
}

function compareBoards(a: BoardRecord, b: BoardRecord): number {
  return compareNames(boardDisplayName(a), boardDisplayName(b)) || a.createdAt - b.createdAt;
}

/** Boards with a number first, in number order, then the others by title. */
function compareBoardsByNumber(a: BoardRecord, b: BoardRecord): number {
  if (a.number !== null && b.number === null) return -1;
  if (a.number === null && b.number !== null) return 1;
  return (
    compareNames(a.number ?? "", b.number ?? "") ||
    compareNames(a.title, b.title) ||
    a.createdAt - b.createdAt
  );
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
  /** Boards anywhere inside a place, by project or folder id. */
  readonly counts: Map<string, number>;
  /** The latest change to a folder or anything inside it, by folder id. */
  readonly changed: Map<string, number>;
  /** Every place, parents before what is inside them. */
  readonly order: readonly string[];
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

function indexTree(input: TreeInput, sort: TreeSort = "name"): Index {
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

  // Every place, parents first: a walk from the projects. Counts and latest changes are then
  // added up in one pass from the deepest places back to the projects.
  const order: string[] = input.projects.map((project) => project.id);
  for (let at = 0; at < order.length; at += 1) {
    for (const folder of foldersIn.get(order[at] ?? "") ?? []) order.push(folder.id);
  }
  const counts = new Map<string, number>();
  const changed = new Map<string, number>();
  for (let at = order.length - 1; at >= 0; at -= 1) {
    const key = order[at] ?? "";
    const boards = boardsIn.get(key) ?? [];
    let count = boards.length;
    let latest = byId.get(key)?.updatedAt ?? 0;
    for (const board of boards) latest = Math.max(latest, board.updatedAt);
    for (const folder of foldersIn.get(key) ?? []) {
      count += counts.get(folder.id) ?? 0;
      latest = Math.max(latest, changed.get(folder.id) ?? 0);
    }
    counts.set(key, count);
    changed.set(key, latest);
  }

  const folderOrder =
    sort === "changed"
      ? (a: FolderRecord, b: FolderRecord) =>
          (changed.get(b.id) ?? 0) - (changed.get(a.id) ?? 0) || compareFolders(a, b)
      : compareFolders;
  const boardOrder =
    sort === "number"
      ? compareBoardsByNumber
      : sort === "changed"
        ? (a: BoardRecord, b: BoardRecord) => b.updatedAt - a.updatedAt || compareBoards(a, b)
        : compareBoards;
  for (const list of foldersIn.values()) list.sort(folderOrder);
  for (const list of boardsIn.values()) list.sort(boardOrder);
  return { foldersIn, boardsIn, counts, changed, order };
}

/** Lower-cased text a filter is matched against, without regard to case. */
const matches = (name: string, query: string) => name.toLowerCase().includes(query);

/**
 * The places that hold something matching the filter: the place itself, or anything at any
 * depth inside it. Worked out from the deepest places back, without recursion.
 */
function placesWithMatches(input: TreeInput, index: Index, query: string): Set<string> {
  const names = new Map<string, string>();
  for (const project of input.projects) names.set(project.id, project.name);
  for (const folder of input.folders) names.set(folder.id, folder.name);
  const found = new Set<string>();
  for (let at = index.order.length - 1; at >= 0; at -= 1) {
    const key = index.order[at] ?? "";
    const hit =
      matches(names.get(key) ?? "", query) ||
      (index.boardsIn.get(key) ?? []).some((board) => matches(boardDisplayName(board), query)) ||
      (index.foldersIn.get(key) ?? []).some((folder) => found.has(folder.id));
    if (hit) found.add(key);
  }
  return found;
}

/**
 * The tree as the rows the Explorer shows, top to bottom: each project, and under an open
 * project or folder its folders and then its boards. `collapsed` holds the ids of the projects
 * and folders the user has folded shut. With a filter, only what matches is shown, unfolded.
 */
export function buildTreeRows(
  input: TreeInput,
  collapsed: ReadonlySet<string>,
  options: TreeOptions = {},
): TreeRow[] {
  const index = indexTree(input, options.sort);
  const query = (options.filter ?? "").trim().toLowerCase();
  const filtering = query !== "";
  const found = filtering ? placesWithMatches(input, index, query) : undefined;
  const rows: TreeRow[] = [];
  const isEmpty = (key: string) => !index.foldersIn.has(key) && !index.boardsIn.has(key);

  type Pending =
    | { readonly folder: FolderRecord; readonly depth: number; readonly all: boolean }
    | { readonly board: BoardRecord; readonly depth: number };
  /**
   * What is inside a place, as a stack: the next row to show is on top. `all` is true inside a
   * place that matches the filter, or sits in one that does: there everything is shown.
   */
  const contents = (key: string, depth: number, all: boolean): Pending[] => {
    const inside: Pending[] = [
      ...(index.foldersIn.get(key) ?? [])
        .filter((folder) => all || !found || found.has(folder.id))
        .map((folder) => ({ folder, depth, all })),
      ...(index.boardsIn.get(key) ?? [])
        .filter((board) => all || !found || matches(boardDisplayName(board), query))
        .map((board) => ({ board, depth })),
    ];
    return inside.reverse();
  };

  for (const project of [...input.projects].sort(compareProjects)) {
    if (found && !found.has(project.id)) continue;
    const expanded = filtering || !collapsed.has(project.id);
    rows.push({
      kind: "project",
      id: project.id,
      depth: 0,
      project,
      expanded,
      boardCount: index.counts.get(project.id) ?? 0,
      empty: isEmpty(project.id),
    });
    if (!expanded) continue;
    const stack = contents(project.id, 1, filtering && matches(project.name, query));
    for (let item = stack.pop(); item !== undefined; item = stack.pop()) {
      if ("board" in item) {
        rows.push({ kind: "board", id: item.board.id, depth: item.depth, board: item.board });
        continue;
      }
      const open = filtering || !collapsed.has(item.folder.id);
      rows.push({
        kind: "folder",
        id: item.folder.id,
        depth: item.depth,
        folder: item.folder,
        expanded: open,
        boardCount: index.counts.get(item.folder.id) ?? 0,
        empty: isEmpty(item.folder.id),
      });
      if (!open) continue;
      const all = item.all || (filtering && matches(item.folder.name, query));
      stack.push(...contents(item.folder.id, item.depth + 1, all));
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
  /**
   * Why this place cannot be chosen, or null when it can: everything is there already; a folder
   * would go into itself or below itself; a folder of the same name is there already.
   */
  readonly unavailable: "current" | "inside-itself" | "name-taken" | null;
}

/** What is being moved, and where it is now. */
export type Moving =
  | { readonly kind: "board"; readonly projectId: string; readonly folderId: string | null }
  | {
      readonly kind: "folder";
      readonly id: string;
      readonly projectId: string;
      readonly parentId: string | null;
      /** Its name, to find a folder of the same name at the destination. */
      readonly name?: string;
    };

/** Two folder names that a file system would take for the same: compared without case. */
export function sameFolderName(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/**
 * Every place the Move dialog offers, top to bottom: each project and all its folders. A place
 * everything is in already cannot be chosen, a folder cannot go into itself or below itself,
 * and not where a folder of its name is already.
 */
export function moveDestinations(
  input: TreeInput,
  moving: Moving | readonly Moving[],
): Destination[] {
  const items: readonly Moving[] = Array.isArray(moving) ? moving : [moving as Moving];
  const rows = buildTreeRows({ ...input, boards: [] }, new Set());
  const inside = new Set<string>();
  for (const item of items) {
    if (item.kind !== "folder") continue;
    for (const id of folderSubtree(input.folders, [], item.id).folderIds) inside.add(id);
  }
  const movingFolders = items.flatMap((item) => (item.kind === "folder" ? [item] : []));
  const destinations: Destination[] = [];
  for (const row of rows) {
    if (row.kind === "board") continue;
    const projectId = row.kind === "project" ? row.project.id : row.folder.projectId;
    const folderId = row.kind === "project" ? null : row.folder.id;
    const current =
      items.length > 0 &&
      items.every(
        (item) =>
          item.projectId === projectId &&
          (item.kind === "folder" ? item.parentId : item.folderId) === folderId,
      );
    const nameTaken = movingFolders.some(
      (item) =>
        item.name !== undefined &&
        !(item.projectId === projectId && item.parentId === folderId) &&
        input.folders.some(
          (other) =>
            other.id !== item.id &&
            other.projectId === projectId &&
            other.parentId === folderId &&
            sameFolderName(other.name, item.name ?? ""),
        ),
    );
    destinations.push({
      projectId,
      folderId,
      name: row.kind === "project" ? row.project.name : row.folder.name,
      depth: row.depth,
      unavailable:
        folderId !== null && inside.has(folderId)
          ? "inside-itself"
          : current
            ? "current"
            : nameTaken
              ? "name-taken"
              : null,
    });
  }
  return destinations;
}
