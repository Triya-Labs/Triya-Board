import { UNFILED_PROJECT_ID } from "../model";
import type { TreeInput } from "../tree";
import { folderSubtree, sameFolderName } from "../tree";
import type { ItemRef, PlaceRef } from "./items";

/**
 * Plans for changes to many items at once (TREE-4, TREE-5, REDESIGN.md §6.3). The Explorer asks
 * here before anything is written; storage checks again inside its transaction, against data
 * that another window may have changed in the meantime. A plan that cannot be carried out says
 * why, and nothing is changed.
 */

export type MovePlan =
  | {
      readonly ok: true;
      /** What is moved. A folder takes everything in it along. */
      readonly folderIds: readonly string[];
      readonly boardIds: readonly string[];
      /** Items that are there already, or go along inside a folder that is moved. */
      readonly unchanged: number;
    }
  | {
      readonly ok: false;
      readonly code: MoveRefusal;
      readonly reason: string;
      /** The folder name that is taken, for "name-taken". */
      readonly name?: string;
    };

/** Why a move is refused, for code; `reason` says it in words. */
export type MoveRefusal =
  | "nothing"
  | "project"
  | "place-gone"
  | "item-gone"
  | "inside-itself"
  | "name-taken";

/** The folder a folder or a board is in, up the parent links, with a guard against circles. */
function ancestors(
  folderId: string | null,
  parentOf: ReadonlyMap<string, string | null>,
): Set<string> {
  const seen = new Set<string>();
  for (let id = folderId; id !== null && !seen.has(id); id = parentOf.get(id) ?? null) {
    seen.add(id);
  }
  return seen;
}

/**
 * Moves `items` into `to`. Folders and boards only: a project is a root and stays one. An item
 * inside a folder that is moved as well goes along with it, once. A folder cannot go into itself
 * or anywhere below itself, and not where a folder of the same name is.
 */
export function planMove(input: TreeInput, items: readonly ItemRef[], to: PlaceRef): MovePlan {
  const projects = new Map(input.projects.map((project) => [project.id, project]));
  const folders = new Map(input.folders.map((folder) => [folder.id, folder]));
  const boards = new Map(input.boards.map((board) => [board.id, board]));
  if (items.length === 0) return { ok: false, code: "nothing", reason: "Nothing is selected." };
  if (items.some((item) => item.kind === "project")) {
    return {
      ok: false,
      code: "project",
      reason: "A project cannot be moved. Move what is in it instead.",
    };
  }
  if (!projects.has(to.projectId)) {
    return { ok: false, code: "place-gone", reason: "The place to move to is no longer there." };
  }
  const target = to.folderId === null ? null : folders.get(to.folderId);
  if (to.folderId !== null && (!target || target.projectId !== to.projectId)) {
    return { ok: false, code: "place-gone", reason: "The place to move to is no longer there." };
  }
  for (const item of items) {
    const known = item.kind === "folder" ? folders.has(item.id) : boards.has(item.id);
    if (!known) {
      return {
        ok: false,
        code: "item-gone",
        reason: "Something that was chosen is no longer there.",
      };
    }
  }

  const parentOf = new Map(input.folders.map((folder) => [folder.id, folder.parentId]));
  const chosenFolders = new Set(items.filter((i) => i.kind === "folder").map((i) => i.id));
  /** True when an item sits somewhere inside a folder that is moved too. */
  const carried = (folderId: string | null, self?: string) => {
    for (const id of ancestors(folderId, parentOf)) {
      if (id !== self && chosenFolders.has(id)) return true;
    }
    return false;
  };

  // A folder cannot go into itself, or below itself.
  if (to.folderId !== null) {
    for (const id of chosenFolders) {
      if (folderSubtree(input.folders, [], id).folderIds.includes(to.folderId)) {
        return {
          ok: false,
          code: "inside-itself",
          reason: "A folder cannot go into itself or into a folder inside it.",
        };
      }
    }
  }

  const folderIds: string[] = [];
  const boardIds: string[] = [];
  let unchanged = 0;
  for (const item of items) {
    if (item.kind === "folder") {
      const folder = folders.get(item.id);
      if (!folder) continue;
      const here = folder.projectId === to.projectId && folder.parentId === to.folderId;
      if (carried(folder.parentId, folder.id) || here) unchanged += 1;
      else folderIds.push(folder.id);
    } else {
      const board = boards.get(item.id);
      if (!board) continue;
      const here = board.projectId === to.projectId && board.folderId === to.folderId;
      if (carried(board.folderId) || here) unchanged += 1;
      else boardIds.push(board.id);
    }
  }

  // Folder names in one place are kept apart, as a file system does.
  const names: string[] = input.folders
    .filter(
      (folder) =>
        folder.projectId === to.projectId &&
        folder.parentId === to.folderId &&
        !folderIds.includes(folder.id),
    )
    .map((folder) => folder.name);
  for (const id of folderIds) {
    const name = folders.get(id)?.name ?? "";
    if (names.some((other) => sameFolderName(other, name))) {
      return {
        ok: false,
        code: "name-taken",
        name,
        reason: `There is already a folder called “${name}” there.`,
      };
    }
    names.push(name);
  }
  return { ok: true, folderIds, boardIds, unchanged };
}

export type TrashPlan =
  | {
      readonly ok: true;
      readonly projectIds: readonly string[];
      readonly folderIds: readonly string[];
      readonly boardIds: readonly string[];
    }
  | { readonly ok: false; readonly reason: string };

/**
 * Moves `items` to the Trash: one entry for each item, and nothing twice. What is inside a
 * folder or project that goes too goes with it, in that entry. Unfiled is built in (ORG-4).
 */
export function planTrash(input: TreeInput, items: readonly ItemRef[]): TrashPlan {
  if (items.length === 0) return { ok: false, reason: "Nothing is selected." };
  if (items.some((item) => item.kind === "project" && item.id === UNFILED_PROJECT_ID)) {
    return { ok: false, reason: "Unfiled is built in and cannot be moved to the Trash." };
  }
  const folders = new Map(input.folders.map((folder) => [folder.id, folder]));
  const boards = new Map(input.boards.map((board) => [board.id, board]));
  const projectIds = new Set(items.filter((i) => i.kind === "project").map((i) => i.id));
  const chosenFolders = new Set(items.filter((i) => i.kind === "folder").map((i) => i.id));
  const parentOf = new Map(input.folders.map((folder) => [folder.id, folder.parentId]));
  const covered = (projectId: string, folderId: string | null, self?: string) => {
    if (projectIds.has(projectId)) return true;
    for (const id of ancestors(folderId, parentOf)) {
      if (id !== self && chosenFolders.has(id)) return true;
    }
    return false;
  };
  const folderIds: string[] = [];
  const boardIds: string[] = [];
  for (const item of items) {
    if (item.kind === "folder") {
      const folder = folders.get(item.id);
      if (!folder) return { ok: false, reason: "Something that was chosen is no longer there." };
      if (!covered(folder.projectId, folder.parentId, folder.id)) folderIds.push(folder.id);
    } else if (item.kind === "board") {
      const board = boards.get(item.id);
      if (!board) return { ok: false, reason: "Something that was chosen is no longer there." };
      if (!covered(board.projectId, board.folderId)) boardIds.push(board.id);
    }
  }
  return { ok: true, projectIds: [...projectIds], folderIds, boardIds };
}

/** True when a folder in that place already has this name; `exceptId` is the folder renamed. */
export function folderNameTaken(
  input: Pick<TreeInput, "folders">,
  place: PlaceRef,
  name: string,
  exceptId?: string,
): boolean {
  return input.folders.some(
    (folder) =>
      folder.id !== exceptId &&
      folder.projectId === place.projectId &&
      folder.parentId === place.folderId &&
      sameFolderName(folder.name, name),
  );
}
