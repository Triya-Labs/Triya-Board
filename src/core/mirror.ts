import type { ExportInput, ExportPlan } from "./dataFormat";
import {
  FORMAT_VERSION,
  formatJson,
  LIBRARY_FILE,
  MANIFEST_FILE,
  MIRROR_BOOKKEEPING_FILE,
  MIRROR_TRASH_DIR,
  PROJECT_FILE,
  REVISIONS_DIR,
  ROOT_DIR,
} from "./dataFormat";

/**
 * The folder mirror's bookkeeping and planning (STO-2, ARCHITECTURE §10.3). Pure: it decides
 * what a mirror run writes, moves and removes, from the export plan of everything and from the
 * bookkeeping file the last run left in the folder. `src/mirror` carries the plan out.
 *
 * Every file of the mirror has a key that stays the same while its subject lives (a board's
 * draft, a revision's PDF, a project's `project.json`), and a stamp that changes when its
 * content may have: the board's last change for a draft, nothing ever for a revision. A file
 * whose key and stamp are unchanged and whose place is unchanged is not looked at again, so a
 * run reads only what changed and never reads the folder itself.
 */

/** Paths start with `Triya Board/`, the folder the mirror writes in, and use `/`. */
export const MIRROR_ROOT = ROOT_DIR;
export const MIRROR_MANIFEST_PATH = `${ROOT_DIR}/${MIRROR_BOOKKEEPING_FILE}`;
export const MIRROR_TRASH_PATH = `${ROOT_DIR}/${MIRROR_TRASH_DIR}`;

export type MirrorFileKind =
  | "triya"
  | "library"
  | "project"
  | "draft"
  | "revision-scene"
  | "revision-pdf";

/** The records a mirror file is made from. A file goes when one of them does. */
export interface MirrorOwners {
  readonly projectId?: string;
  readonly boardId?: string;
  readonly revisionId?: string;
}

/** One file the mirror holds, as the bookkeeping file records it. */
export interface MirrorEntry {
  readonly path: string;
  readonly key: string;
  readonly stamp: string;
  /** SHA-256 of the content, lower-case hex. */
  readonly hash: string;
  readonly size: number;
  readonly owners: MirrorOwners;
  /** The board's folder, which goes to `_Trash` as a whole when the board is deleted. */
  readonly boardDir?: string;
  /** A revision's folder, which goes to `_Trash` when the revision is withdrawn. */
  readonly revisionDir?: string;
}

/** `.triya-mirror.json`. */
export interface MirrorManifest {
  readonly format: typeof MIRROR_MANIFEST_FORMAT;
  readonly version: number;
  readonly writtenAt: string;
  readonly files: readonly MirrorEntry[];
  /** Folders the mirror made, so that it can take them away again when they empty. */
  readonly dirs: readonly string[];
  /** Files that should have gone but could not be removed yet. The next run tries again. */
  readonly stale: readonly string[];
}

export const MIRROR_MANIFEST_FORMAT = "triya-board-mirror";
export const MIRROR_MANIFEST_VERSION = 1;

/** A file the mirror should hold now. */
export interface DesiredFile {
  readonly path: string;
  readonly key: string;
  readonly stamp: string;
  readonly kind: MirrorFileKind;
  /** The project, board or revision whose content this is. Empty for the root files. */
  readonly ref: string;
  readonly owners: MirrorOwners;
  readonly boardDir?: string;
  readonly revisionDir?: string;
  /** For `project.json`: its text, which the plan already holds. */
  readonly text?: string;
}

export interface MirrorTargets {
  readonly files: readonly DesiredFile[];
  /** Every folder, parents first, the empty ones of the app included. */
  readonly dirs: readonly string[];
}

/** A short, stable hash of some text, for stamps. Not for security. */
export function stampOf(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, "0") + (h1 >>> 0).toString(16).padStart(8, "0");
}

/**
 * What the mirror should hold for a full export plan: the same folders and files as the zip of
 * everything (EXP-1), each with its key and stamp.
 */
export function mirrorTargets(
  plan: ExportPlan,
  input: ExportInput,
  appVersion: string,
): MirrorTargets {
  const boards = new Map(input.boards.map((board) => [board.id, board]));
  const files: DesiredFile[] = [
    {
      path: `${ROOT_DIR}/${MANIFEST_FILE}`,
      key: "triya",
      // Written again only when the app that writes it changes: its time is when it was.
      stamp: `${FORMAT_VERSION}:${appVersion}`,
      kind: "triya",
      ref: "",
      owners: {},
    },
  ];
  if (plan.scope === "all") {
    files.push({
      path: `${ROOT_DIR}/${LIBRARY_FILE}`,
      key: "library",
      // Changes whenever an item is added, renamed or deleted.
      stamp: `items:${stampOf(
        JSON.stringify(
          (input.library ?? []).map((item) => [item.id, item.name, item.updatedAt, item.fileIds]),
        ),
      )}`,
      kind: "library",
      ref: "",
      owners: {},
    });
  }
  const dirs: string[] = [ROOT_DIR];
  for (const project of plan.projects) {
    const projectDir = `${ROOT_DIR}/${project.dir}`;
    dirs.push(projectDir);
    const text = formatJson(project.manifest);
    files.push({
      path: `${projectDir}/${PROJECT_FILE}`,
      key: `project:${project.projectId}`,
      stamp: stampOf(text),
      kind: "project",
      ref: project.projectId,
      owners: { projectId: project.projectId },
      text,
    });
    for (const dir of project.folderDirs) dirs.push(`${ROOT_DIR}/${dir}`);
    for (const board of project.boards) {
      const boardDir = `${ROOT_DIR}/${board.dir}`;
      const record = boards.get(board.boardId);
      dirs.push(boardDir);
      const owners = { projectId: project.projectId, boardId: board.boardId };
      files.push({
        path: `${ROOT_DIR}/${board.draftPath}`,
        key: `draft:${board.boardId}`,
        stamp: record ? `${record.updatedAt}:${record.draftHash}` : "unknown",
        kind: "draft",
        ref: board.boardId,
        owners,
        boardDir,
      });
      if (board.revisions.length > 0) dirs.push(`${boardDir}/${REVISIONS_DIR}`);
      for (const revision of board.revisions) {
        const revisionDir = `${ROOT_DIR}/${revision.dir}`;
        dirs.push(revisionDir);
        const revisionOwners = { ...owners, revisionId: revision.revisionId };
        // A revision never changes (REV-5): its files are written once.
        files.push({
          path: `${ROOT_DIR}/${revision.scenePath}`,
          key: `scene:${revision.revisionId}`,
          stamp: "issued",
          kind: "revision-scene",
          ref: revision.revisionId,
          owners: revisionOwners,
          boardDir,
          revisionDir,
        });
        files.push({
          path: `${ROOT_DIR}/${revision.pdfPath}`,
          key: `pdf:${revision.revisionId}`,
          stamp: "issued",
          kind: "revision-pdf",
          ref: revision.revisionId,
          owners: revisionOwners,
          boardDir,
          revisionDir,
        });
      }
    }
  }
  return { files, dirs };
}

/** A file of the mirror that goes to `_Trash`, and where. */
export interface TrashMove {
  readonly entry: MirrorEntry;
  readonly to: string;
}

export interface MirrorWrite {
  readonly file: DesiredFile;
  /** What the mirror holds under the same key, if anything: its place and content. */
  readonly previous?: MirrorEntry;
}

/** What one run does, in the order it does it. */
export interface MirrorRunPlan {
  /** Files of deleted boards and withdrawn revisions, moved into `_Trash`. Done first. */
  readonly trashMoves: readonly TrashMove[];
  /** Folders to make that the mirror does not have yet. */
  readonly mkdirs: readonly string[];
  /** Files that are new, changed, or in a new place. */
  readonly writes: readonly MirrorWrite[];
  /** Entries whose subject is gone for good (out of the app's Trash too). */
  readonly removals: readonly MirrorEntry[];
  /** Files left behind by earlier runs. Removed unless a file of this run lives there now. */
  readonly stale: readonly string[];
  /** Every path the mirror holds once the run is done, in lower case. */
  readonly finalPaths: ReadonlySet<string>;
}

const lower = (path: string) => path.toLowerCase();
const isUnder = (path: string, dir: string) => lower(path).startsWith(`${lower(dir)}/`);
const parentOf = (path: string) => path.slice(0, path.lastIndexOf("/"));

/**
 * Plans one run from the bookkeeping of the last (`null` when there is none: everything is
 * written) and from what the mirror should hold now. `inTrash` holds the ids of every project,
 * board and revision that is in the app's Trash: their files move to `_Trash`; files of records
 * that are gone altogether are removed.
 */
export function planMirrorRun(
  manifest: MirrorManifest | null,
  targets: MirrorTargets,
  inTrash: ReadonlySet<string>,
): MirrorRunPlan {
  const previous = new Map((manifest?.files ?? []).map((entry) => [entry.key, entry]));
  const desiredKeys = new Set(targets.files.map((file) => file.key));

  const writes: MirrorWrite[] = [];
  for (const file of targets.files) {
    const before = previous.get(file.key);
    if (before && before.path === file.path && before.stamp === file.stamp) continue;
    writes.push(before ? { file, previous: before } : { file });
  }

  const vanished = (manifest?.files ?? []).filter((entry) => !desiredKeys.has(entry.key));
  const trashed = (entry: MirrorEntry) =>
    [entry.owners.revisionId, entry.owners.boardId, entry.owners.projectId].some(
      (id) => id !== undefined && inTrash.has(id),
    );
  const alreadyInTrash = (entry: MirrorEntry) => isUnder(entry.path, MIRROR_TRASH_PATH);

  const removals: MirrorEntry[] = [];
  const toTrash: MirrorEntry[] = [];
  for (const entry of vanished) {
    if (!trashed(entry)) removals.push(entry);
    else if (!alreadyInTrash(entry)) toTrash.push(entry);
  }

  const trashMoves = planTrashMoves(toTrash, manifest?.files ?? [], inTrash);

  const finalPaths = new Set<string>();
  for (const file of targets.files) finalPaths.add(lower(file.path));
  for (const entry of vanished) {
    if (trashed(entry) && alreadyInTrash(entry)) finalPaths.add(lower(entry.path));
  }
  for (const move of trashMoves) finalPaths.add(lower(move.to));

  const known = new Set((manifest?.dirs ?? []).map(lower));
  const mkdirs = targets.dirs.filter((dir) => !known.has(lower(dir)));

  return {
    trashMoves,
    mkdirs,
    writes,
    removals,
    stale: [...(manifest?.stale ?? [])],
    finalPaths,
  };
}

/**
 * Where files go in `_Trash`: under the same path they had, so a deleted board's folder is
 * found where one would look for it. A folder that is taken there already (an earlier board of
 * the same name) gets " (2)", " (3)", …
 */
function planTrashMoves(
  entries: readonly MirrorEntry[],
  all: readonly MirrorEntry[],
  inTrash: ReadonlySet<string>,
): TrashMove[] {
  const unitOf = (entry: MirrorEntry): string => {
    const boardGone =
      (entry.owners.boardId !== undefined && inTrash.has(entry.owners.boardId)) ||
      (entry.owners.projectId !== undefined && inTrash.has(entry.owners.projectId));
    if (!boardGone && entry.revisionDir) return entry.revisionDir;
    if (entry.boardDir) return entry.boardDir;
    return entry.path;
  };
  const taken = new Set(
    all.filter((entry) => isUnder(entry.path, MIRROR_TRASH_PATH)).map((entry) => lower(entry.path)),
  );
  const occupied = (unit: string) => {
    const key = lower(unit);
    for (const path of taken) if (path === key || path.startsWith(`${key}/`)) return true;
    return false;
  };

  const units = new Map<string, MirrorEntry[]>();
  for (const entry of entries) {
    const unit = unitOf(entry);
    units.set(unit, [...(units.get(unit) ?? []), entry]);
  }

  const moves: TrashMove[] = [];
  for (const [unit, members] of units) {
    const relative = unit.slice(ROOT_DIR.length + 1);
    const wanted = `${MIRROR_TRASH_PATH}/${relative}`;
    let target = wanted;
    const isFile = members.length === 1 && members[0]?.path === unit;
    for (let count = 2; occupied(target); count += 1) {
      if (isFile) {
        const dot = wanted.lastIndexOf(".");
        const slash = wanted.lastIndexOf("/");
        target =
          dot > slash
            ? `${wanted.slice(0, dot)} (${count})${wanted.slice(dot)}`
            : `${wanted} (${count})`;
      } else {
        target = `${wanted} (${count})`;
      }
    }
    for (const entry of members) {
      const to = isFile ? target : `${target}${entry.path.slice(unit.length)}`;
      moves.push({ entry, to });
      taken.add(lower(to));
    }
  }
  return moves;
}

/**
 * Folders the mirror made that nothing of it lives in any more, deepest first. They are taken
 * away only when they are empty, so a file someone put there keeps its folder.
 */
export function unusedDirs(
  dirs: readonly string[],
  targets: MirrorTargets,
  entries: readonly MirrorEntry[],
): string[] {
  const used = new Set(targets.dirs.map(lower));
  for (const entry of entries) {
    for (let dir = parentOf(entry.path); dir.length > ROOT_DIR.length; dir = parentOf(dir)) {
      used.add(lower(dir));
    }
  }
  used.add(lower(ROOT_DIR));
  return [...new Set(dirs)]
    .filter((dir) => !used.has(lower(dir)))
    .sort((a, b) => b.split("/").length - a.split("/").length || (a < b ? 1 : -1));
}

/** Every folder above a path inside the mirror, from `Triya Board/…` down. */
export function dirsAbove(path: string): string[] {
  const parts = path.split("/").slice(0, -1);
  return parts.map((_, index) => parts.slice(0, index + 1).join("/"));
}

/** Reads the bookkeeping file, or null when it is missing, damaged or from a newer version. */
export function parseMirrorManifest(text: string | null): MirrorManifest | null {
  if (text === null) return null;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null) return null;
  const manifest = value as Partial<MirrorManifest>;
  if (manifest.format !== MIRROR_MANIFEST_FORMAT) return null;
  if (manifest.version !== MIRROR_MANIFEST_VERSION) return null;
  if (!Array.isArray(manifest.files) || !Array.isArray(manifest.dirs)) return null;
  const files = manifest.files.filter(
    (entry): entry is MirrorEntry =>
      typeof entry === "object" &&
      entry !== null &&
      typeof entry.path === "string" &&
      entry.path.startsWith(`${ROOT_DIR}/`) &&
      typeof entry.key === "string" &&
      typeof entry.stamp === "string" &&
      typeof entry.hash === "string" &&
      typeof entry.owners === "object" &&
      entry.owners !== null,
  );
  const paths = (list: unknown): string[] =>
    Array.isArray(list)
      ? list.filter(
          (path): path is string =>
            typeof path === "string" && (path === ROOT_DIR || path.startsWith(`${ROOT_DIR}/`)),
        )
      : [];
  return {
    format: MIRROR_MANIFEST_FORMAT,
    version: MIRROR_MANIFEST_VERSION,
    writtenAt: typeof manifest.writtenAt === "string" ? manifest.writtenAt : "",
    files,
    dirs: paths(manifest.dirs),
    stale: paths(manifest.stale),
  };
}

export function mirrorManifest(
  files: Iterable<MirrorEntry>,
  dirs: Iterable<string>,
  stale: Iterable<string>,
  writtenAt: number,
): MirrorManifest {
  return {
    format: MIRROR_MANIFEST_FORMAT,
    version: MIRROR_MANIFEST_VERSION,
    writtenAt: new Date(writtenAt).toISOString(),
    files: [...files].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0)),
    dirs: [...new Set(dirs)].sort(),
    stale: [...new Set(stale)].sort(),
  };
}

// ---------------------------------------------------------------------------------------------
// The link and its state, as kept in `settings`
// ---------------------------------------------------------------------------------------------

/**
 * The linked folder (`settings` key `mirror`). The handle is the browser's
 * `FileSystemDirectoryHandle`, kept as it is: IndexedDB can hold it.
 */
export interface MirrorLink {
  /** Changes with every link, so that a run for an older link can tell. */
  readonly id: string;
  readonly handle: object;
  /** The chosen folder's name, for people. */
  readonly folderName: string;
  readonly linkedAt: number;
}

export type MirrorProblemKind =
  /** The browser wants the user to allow access again: one tap resumes. */
  | "paused"
  /** Access was refused. */
  | "denied"
  /** The folder is not there any more. */
  | "gone"
  /** A write failed: a full disk, a file held open elsewhere. */
  | "failed";

export interface MirrorProblem {
  readonly kind: MirrorProblemKind;
  readonly at: number;
}

/** What the window that runs the mirror last found (`settings` key `mirrorStatus`). */
export interface MirrorStatusRecord {
  /** The link this is about. A status for another link means nothing. */
  readonly linkId: string;
  /** When the last run that finished began. Everything up to then is in the mirror. */
  readonly lastWriteAt: number | null;
  readonly problem: MirrorProblem | null;
}

export type MirrorState =
  | { readonly kind: "off" }
  | { readonly kind: "current"; readonly folderName: string; readonly lastWriteAt: number | null }
  | { readonly kind: "paused"; readonly folderName: string; readonly lastWriteAt: number | null }
  | {
      readonly kind: "problem";
      readonly problem: Exclude<MirrorProblemKind, "paused">;
      readonly folderName: string;
      readonly lastWriteAt: number | null;
    };

/** The mirror's state from the link and the status the running window recorded. */
export function mirrorState(
  link: MirrorLink | null | undefined,
  status: MirrorStatusRecord | null | undefined,
): MirrorState {
  if (!link) return { kind: "off" };
  const own = status && status.linkId === link.id ? status : null;
  const lastWriteAt = own?.lastWriteAt ?? null;
  const folderName = link.folderName;
  const problem = own?.problem ?? null;
  if (problem === null) return { kind: "current", folderName, lastWriteAt };
  if (problem.kind === "paused") return { kind: "paused", folderName, lastWriteAt };
  return { kind: "problem", problem: problem.kind, folderName, lastWriteAt };
}

/** Words for a mirror problem, for the backup dialog. */
export function describeMirrorProblem(problem: MirrorProblemKind): string {
  switch (problem) {
    case "paused":
      return "The browser needs your permission again to write to the folder. Mirroring is paused until you resume it.";
    case "denied":
      return "The browser refused access to the folder, so nothing is being written to it. Link the folder again to resume.";
    case "gone":
      return "The folder cannot be found: it may have been moved, renamed or deleted. Link a folder again to resume.";
    case "failed":
      return "The last write to the folder failed, for example because the drive is full or a file is open in another program. It is tried again after the next change.";
  }
}
