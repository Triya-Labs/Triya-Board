import "./explorer.css";
import type { KeyboardEvent, MouseEvent, PointerEvent } from "react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ItemRef, PlaceRef } from "@/core/explorer/items";
import { describeItems, itemKey, parseItemKey } from "@/core/explorer/items";
import type { KeyRow, TypeAhead } from "@/core/explorer/keyboard";
import { addTypeAhead, treeKey, typeAheadTarget } from "@/core/explorer/keyboard";
import { folderNameTaken, planMove, planTrash } from "@/core/explorer/plan";
import type { Selection } from "@/core/explorer/selection";
import {
  NO_SELECTION,
  pruneSelection,
  selectOnly,
  selectRange,
  toggleSelected,
} from "@/core/explorer/selection";
import {
  TRASH_RETENTION_DAYS,
  TREE_MAX_INDENT_LEVELS,
  TREE_OVERSCAN_ROWS,
  TREE_VIRTUAL_FROM_ROWS,
} from "@/core/limits";
import type { BoardRecord, FolderRecord, ProjectRecord } from "@/core/model";
import { UNFILED_PROJECT_ID } from "@/core/model";
import type { UsedNumber } from "@/core/numbering";
import { suggestNextNumber } from "@/core/numbering";
import type { TreeRow, TreeSort } from "@/core/tree";
import {
  boardDisplayName,
  buildTreeRows,
  folderSubtree,
  isTreeSort,
  locationPath,
  TREE_SORTS,
} from "@/core/tree";
import type { Storage } from "@/storage";
import type { BoardDetails } from "@/ui/BoardDetailsDialog";
import { BoardDetailsDialog } from "@/ui/BoardDetailsDialog";
import { ConfirmDialog } from "@/ui/ConfirmDialog";
import { Icon } from "@/ui/icons";
import { Chip } from "@/ui/kit/Chip";
import { InlineEdit } from "@/ui/kit/InlineEdit";
import { LongPress } from "@/ui/kit/longPress";
import type { MenuGroup, MenuItem } from "@/ui/kit/Menu";
import { Menu } from "@/ui/kit/Menu";
import { Tooltip } from "@/ui/kit/Tooltip";
import { showNotice, useNoticeStore } from "@/ui/noticeStore";
import type { ExplorerCommand } from "./commands";
import { EXPLORER_COMMAND_EVENT } from "./commands";
import type { DropTarget } from "./dragTree";
import { useFileDropTarget, useTreeDrag } from "./dragTree";
import { MoveDialog } from "./MoveDialog";
import type { ProjectSettings } from "./ProjectDialog";
import { ProjectDialog } from "./ProjectDialog";
import { refusal } from "./refusal";
import type { UndoStep } from "./undo";
import { pushUndo, takeUndo } from "./undo";

/** What the Explorer shows, as read from storage at one moment. */
export interface ExplorerData {
  readonly storage: Storage;
  /** Projects, folders and boards that are not in the Trash. */
  readonly projects: readonly ProjectRecord[];
  readonly folders: readonly FolderRecord[];
  readonly boards: readonly BoardRecord[];
  /** The label of each board's latest revision, by board id (TREE-1). */
  readonly latestLabels: ReadonlyMap<string, string>;
}

export interface ExplorerProps {
  readonly data: ExplorerData;
  /** The projects and folders folded shut. */
  readonly collapsed: ReadonlySet<string>;
  readonly setCollapsed: (next: ReadonlySet<string>) => void;
  /** Reads everything again. */
  readonly reload: () => Promise<void>;
  readonly onOpenBoard: (boardId: string) => void;
  /** Exports one item as a zip (EXP-2). Called straight from the tap: the save picker needs it. */
  readonly onExport: (item: ItemRef, name: string) => void;
  /** The board open in the editor, highlighted. */
  readonly currentBoardId?: string;
  /**
   * Called when the person picks one row by click, tap or the arrow keys (Home shows that
   * project's or folder's boards, Phase 19). Not called for selections the Explorer makes itself.
   */
  readonly onPick?: (item: ItemRef) => void;
  /**
   * Shows one item (Phase 21): what is above it unfolds, it becomes the row the keyboard and the
   * toolbar's "New" buttons start from, and it is scrolled into view. Acted on whenever a new
   * object is passed.
   */
  readonly reveal?: ExplorerReveal;
}

/** What `reveal` asks for. */
export interface ExplorerReveal {
  readonly item: ItemRef;
  /** Selects the item as well, as a click would. */
  readonly select: boolean;
  /** Moves the keyboard onto its row. */
  readonly focus: boolean;
}

/** A row as drawn: a tree row, or the field of an item being created. */
interface ViewRow {
  readonly key: string;
  readonly kind: "project" | "folder" | "board" | "new";
  readonly depth: number;
  readonly name: string;
  readonly row?: TreeRow;
}

type Editing =
  | { readonly mode: "rename"; readonly key: string }
  | {
      readonly mode: "new";
      readonly kind: "folder" | "board";
      readonly place: PlaceRef;
      /** The number a new board gets: the project's next free one (DOC-2). */
      readonly number: string | null;
    };

type Open =
  | { readonly kind: "project"; readonly project?: ProjectRecord }
  | { readonly kind: "move"; readonly items: readonly ItemRef[] }
  | { readonly kind: "trash"; readonly items: readonly ItemRef[] }
  | {
      readonly kind: "details";
      readonly board: BoardRecord;
      readonly used: readonly UsedNumber[];
      readonly suggestion: string | null;
    };

const NEW_KEY = "new:item";
/** The empty space under the rows: a click there clears the selection, a drop goes to the top. */
const TAIL_KEY = "tail:";
/** How long a row that was just made or moved is marked, so the eye finds it (D-048). */
const FLASH_MS = 1600;

/**
 * The Explorer's own toast, if one is up: a newer change replaces it, and it goes when the
 * Explorer does, so its Undo never stands over a screen it does not belong to.
 */
let explorerToast: number | null = null;
function dismissExplorerToast(): void {
  if (explorerToast !== null) useNoticeStore.getState().dismiss(explorerToast);
  explorerToast = null;
}
const plural = (count: number, one: string) => `${count} ${one}${count === 1 ? "" : "s"}`;

function rowName(row: TreeRow): string {
  if (row.kind === "project") return row.project.name;
  if (row.kind === "folder") return row.folder.name;
  return boardDisplayName(row.board);
}

function rowPlace(row: TreeRow): PlaceRef {
  if (row.kind === "project") return { projectId: row.project.id, folderId: null };
  if (row.kind === "folder") return { projectId: row.folder.projectId, folderId: row.folder.id };
  return { projectId: row.board.projectId, folderId: row.board.folderId };
}

/** The row of a place: the project's row for its root, else the folder's. */
function placeKeyOf(place: PlaceRef): string {
  return place.folderId === null
    ? itemKey({ kind: "project", id: place.projectId })
    : itemKey({ kind: "folder", id: place.folderId });
}

/**
 * A row's indent: one step per level it is inside, each with a guide line down from the chevron
 * of the place above, as VS Code draws them, so what is inside what reads at a glance (D-048).
 */
function Indent({ depth }: { readonly depth: number }) {
  const levels = Math.min(depth, TREE_MAX_INDENT_LEVELS);
  return (
    <span className="tb-explorer__indent" aria-hidden="true">
      {Array.from({ length: levels }, (_, level) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: the guides of a row are its levels.
        <span key={level} className="tb-explorer__guide" />
      ))}
    </span>
  );
}

/** The row height the stylesheet gives rows: 44 px by touch, 36 px with a mouse (UI-3). */
function rowHeight(): number {
  return typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches ? 44 : 36;
}

/**
 * The Explorer (TREE-1 … TREE-8, TREE-11 … TREE-13, REDESIGN.md §6): projects, folders and
 * boards as an IDE-style tree. Inline create and rename, multi-select, the keyboard of a file
 * tree, a row menu by right-click, Shift+F10, "…" or a long press, many-item moves and deletes
 * in one transaction, and Undo. Everything works by touch without a keyboard: the toolbar, the
 * "…" button on every row, select mode and the selection bar cover what keys and right-clicks
 * do.
 */
export function Explorer({
  data,
  collapsed,
  setCollapsed,
  reload,
  onOpenBoard,
  onExport,
  currentBoardId,
  onPick,
  reveal: revealAsked,
}: ExplorerProps) {
  const { storage } = data;
  const [sort, setSort] = useState<TreeSort>("name");
  const [filter, setFilter] = useState<string | null>(null);
  const [selection, setSelection] = useState<Selection>(NO_SELECTION);
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const [selectMode, setSelectMode] = useState(false);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [menuKey, setMenuKey] = useState<string | null>(null);
  const [cut, setCut] = useState<readonly ItemRef[]>([]);
  const [open, setOpen] = useState<Open | null>(null);
  const [sortMenu, setSortMenu] = useState(false);
  /** Where a right-click opened the menu: it opens there, as a desktop's does (D-048). */
  const [menuPoint, setMenuPoint] = useState<{ x: number; y: number } | null>(null);
  /** The menu of the empty space under the rows, opened by a right-click there. */
  const [tailMenu, setTailMenu] = useState<{ x: number; y: number } | null>(null);
  /** Rows just made or moved, marked for a moment. */
  const [flashKeys, setFlashKeys] = useState<ReadonlySet<string>>(new Set());
  const flashTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const tree = useRef<HTMLDivElement>(null);
  const tail = useRef<HTMLDivElement>(null);
  const menuAnchor = useRef<HTMLElement | null>(null);
  const sortButton = useRef<HTMLButtonElement>(null);
  /** Set when the keyboard should follow `focusKey` onto its row after the next render. */
  const wantFocus = useRef(false);
  /** The row to scroll into view once it is drawn. */
  const scrollToKey = useRef<string | null>(null);
  const typed = useRef<TypeAhead | null>(null);
  /** A long press opened the menu: the click that ends it must not also act on the row. */
  const swallowClick = useRef(false);
  const longPress = useRef<LongPress | null>(null);
  /** The folder the last click unfolded: the double-click it may be part of leaves it open. */
  const openedByClick = useRef<string | null>(null);

  // The order chosen last is remembered on this device.
  useEffect(() => {
    storage.settings.get("explorerSort").then(
      (stored) => {
        if (isTreeSort(stored)) setSort(stored);
      },
      (error: unknown) => console.error("The tree's order could not be read", error),
    );
  }, [storage]);

  const byId = useMemo(
    () => ({
      projects: new Map(data.projects.map((project) => [project.id, project])),
      folders: new Map(data.folders.map((folder) => [folder.id, folder])),
      boards: new Map(data.boards.map((board) => [board.id, board])),
    }),
    [data],
  );

  const treeRows = useMemo(
    () => buildTreeRows(data, collapsed, { sort, filter: filter ?? "" }),
    [data, collapsed, sort, filter],
  );

  const rows = useMemo((): ViewRow[] => {
    const view: ViewRow[] = treeRows.map((row) => ({
      key: itemKey(row),
      kind: row.kind,
      depth: row.depth,
      name: rowName(row),
      row,
    }));
    if (editing?.mode !== "new") return view;
    // The field of a new item stands first inside its place, as in an IDE.
    const parentKey = placeKeyOf(editing.place);
    const at = view.findIndex((row) => row.key === parentKey);
    const parent = view[at];
    if (!parent) return view;
    view.splice(at + 1, 0, { key: NEW_KEY, kind: "new", depth: parent.depth + 1, name: "" });
    return view;
  }, [treeRows, editing]);

  const rowKeys = useMemo(() => rows.map((row) => row.key), [rows]);
  const rowIndex = useMemo(() => new Map(rowKeys.map((key, index) => [key, index])), [rowKeys]);

  /** Whether an item still exists (in the data, not only among the rows shown). */
  const exists = useCallback(
    (key: string) => {
      if (key === NEW_KEY) return false;
      const item = parseItemKey(key);
      if (item.kind === "project") return byId.projects.has(item.id);
      if (item.kind === "folder") return byId.folders.has(item.id);
      return byId.boards.has(item.id);
    },
    [byId],
  );

  // The tree was read again: keep the selection, the cut items and the focus by id (TREE-11).
  useEffect(() => {
    setSelection((current) => pruneSelection(current, exists));
    setCut((current) => {
      const kept = current.filter((item) => exists(itemKey(item)));
      return kept.length === current.length ? current : kept;
    });
    setMenuKey((current) => (current !== null && !exists(current) ? null : current));
    setEditing((current) => (current?.mode === "rename" && !exists(current.key) ? null : current));
  }, [exists]);

  const effectiveFocus =
    focusKey !== null && rowIndex.has(focusKey) ? focusKey : (rowKeys[0] ?? null);

  // The keyboard follows the focused row, found by id: rows come and go as the list scrolls.
  // A row that is not there yet (a new folder before the tree is read again) is waited for.
  useLayoutEffect(() => {
    if (!wantFocus.current || focusKey === null || !rowIndex.has(focusKey)) return;
    wantFocus.current = false;
    const element = tree.current?.querySelector<HTMLElement>(
      `[data-key="${CSS.escape(focusKey)}"]`,
    );
    element?.focus();
  });

  const focusRow = useCallback((key: string) => {
    wantFocus.current = true;
    setFocusKey(key);
  }, []);

  /** Marks rows for a moment and brings the first into view: what was just made or moved. */
  const flash = useCallback((keys: readonly string[]) => {
    clearTimeout(flashTimer.current);
    setFlashKeys(new Set(keys));
    scrollToKey.current = keys[0] ?? null;
    flashTimer.current = setTimeout(() => setFlashKeys(new Set()), FLASH_MS);
  }, []);
  useEffect(() => () => clearTimeout(flashTimer.current), []);

  // ---- Windowing (TREE-12): only the rows in view are drawn on a long tree. ----
  const [range, setRange] = useState<{ start: number; end: number }>({ start: 0, end: 0 });
  const height = useMemo(rowHeight, []);
  const virtual = rows.length > TREE_VIRTUAL_FROM_ROWS;
  useEffect(() => {
    if (!virtual) return;
    let frame = 0;
    const measure = () => {
      frame = 0;
      const box = tree.current?.getBoundingClientRect();
      if (!box) return;
      const top = Math.max(0, -box.top);
      const bottom = Math.max(0, window.innerHeight - box.top);
      setRange({
        start: Math.max(0, Math.floor(top / height) - TREE_OVERSCAN_ROWS),
        end: Math.min(rows.length, Math.ceil(bottom / height) + TREE_OVERSCAN_ROWS),
      });
    };
    const schedule = () => {
      if (frame === 0) frame = requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener("scroll", schedule, { capture: true, passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule, { capture: true });
      window.removeEventListener("resize", schedule);
    };
  }, [virtual, rows.length, height]);

  const shown = useMemo(() => {
    if (!virtual) return rows.map((row, index) => ({ row, index }));
    const indexes = new Set<number>();
    for (let at = range.start; at < Math.min(range.end, rows.length); at += 1) indexes.add(at);
    // The focused row and the one being edited stay, so the keyboard never lands nowhere.
    for (const key of [effectiveFocus, editing?.mode === "rename" ? editing.key : NEW_KEY]) {
      const at = key === null ? undefined : rowIndex.get(key);
      if (at !== undefined) indexes.add(at);
    }
    return [...indexes]
      .sort((a, b) => a - b)
      .flatMap((index) => {
        const row = rows[index];
        return row ? [{ row, index }] : [];
      });
  }, [virtual, rows, range, effectiveFocus, editing, rowIndex]);

  // ---- Helpers over items ----
  const nameOf = useCallback(
    (item: ItemRef): string => {
      if (item.kind === "project") return byId.projects.get(item.id)?.name ?? "";
      if (item.kind === "folder") return byId.folders.get(item.id)?.name ?? "";
      const board = byId.boards.get(item.id);
      return board ? boardDisplayName(board) : "";
    },
    [byId],
  );
  const placeName = (place: PlaceRef) =>
    locationPath(data.projects, data.folders, place.projectId, place.folderId);
  const placeOfKey = (key: string): PlaceRef => {
    const row = rows[rowIndex.get(key) ?? -1]?.row;
    return row ? rowPlace(row) : { projectId: UNFILED_PROJECT_ID, folderId: null };
  };
  /** What an action on this row acts on: the whole selection when the row is part of it. */
  const itemsFor = (key: string): ItemRef[] => {
    if (selection.keys.has(key) && selection.keys.size > 1) {
      return rowKeys.filter((other) => selection.keys.has(other)).map(parseItemKey);
    }
    return [parseItemKey(key)];
  };
  const selectedItems = (): ItemRef[] =>
    [...selection.keys].filter((key) => key !== NEW_KEY).map(parseItemKey);

  const collapseAll = () =>
    setCollapsed(new Set([...data.projects.map((p) => p.id), ...data.folders.map((f) => f.id)]));

  const setExpanded = (id: string, expanded: boolean) => {
    if (collapsed.has(id) !== expanded) return;
    const next = new Set(collapsed);
    if (expanded) next.delete(id);
    else next.add(id);
    setCollapsed(next);
  };

  /** Unfolds a place and everything above it, so what was put there can be seen. */
  const reveal = (place: PlaceRef) => {
    const open = new Set<string>([place.projectId]);
    const byId = new Map(data.folders.map((folder) => [folder.id, folder]));
    let id = place.folderId;
    // Bounded by the folder count, in case stored data holds a cycle.
    for (let step = 0; id !== null && step <= data.folders.length; step += 1) {
      open.add(id);
      id = byId.get(id)?.parentId ?? null;
    }
    if (![...open].some((each) => collapsed.has(each))) return;
    setCollapsed(new Set([...collapsed].filter((each) => !open.has(each))));
  };

  // ---- Changes, each with a toast and an Undo ----
  const runUndo = useCallback(
    async (step?: UndoStep) => {
      const taken = takeUndo(step);
      if (!taken) {
        showNotice("info", "There is nothing to undo.");
        return;
      }
      try {
        await taken.run();
        dismissExplorerToast();
        explorerToast = showNotice("info", `Undone: ${taken.label}.`);
      } catch (error) {
        console.error("Undo failed", error);
        showNotice("error", `${taken.label} could not be undone. ${refusal(error)}`);
      }
      await reload();
    },
    [reload],
  );

  /** Shows what was done, with an Undo that carries out the inverse. */
  const done = (text: string, undo: UndoStep | null) => {
    if (undo) pushUndo(undo);
    dismissExplorerToast();
    explorerToast = showNotice(
      "info",
      text,
      undo ? { action: { label: "Undo", run: () => void runUndo(undo) } } : {},
    );
  };

  useEffect(() => dismissExplorerToast, []);

  /** Runs a change; a refusal says why, and the tree shows the data as it is now. */
  const change = async (what: string, action: () => Promise<void>) => {
    try {
      await action();
    } catch (error) {
      console.error(`${what} failed`, error);
      showNotice("error", `${what} did not work. ${refusal(error)}`);
    }
    await reload();
  };

  const readNumbering = async (projectId: string) => {
    const [project, used] = await Promise.all([
      storage.projects.get(projectId),
      storage.boards.numbersInProject(projectId),
    ]);
    return {
      used,
      suggestion: suggestNextNumber(
        project?.numberPrefix ?? "",
        used.map((entry) => entry.number),
      ),
    };
  };

  const startNew = (kind: "folder" | "board", place: PlaceRef) => {
    setFilter(null);
    setOpen(null);
    // The place opens, so the new item's field shows where it goes.
    const next = new Set(collapsed);
    next.delete(place.projectId);
    if (place.folderId !== null) next.delete(place.folderId);
    if (next.size !== collapsed.size) setCollapsed(next);
    if (kind === "folder") {
      setEditing({ mode: "new", kind, place, number: null });
      return;
    }
    readNumbering(place.projectId).then(
      ({ suggestion }) => setEditing({ mode: "new", kind, place, number: suggestion }),
      (error: unknown) => console.error("The project's numbers could not be read", error),
    );
  };

  const commitNew = (name: string) => {
    if (editing?.mode !== "new") return;
    const { kind, place, number } = editing;
    setEditing(null);
    if (kind === "board") {
      void change("Creating the board", async () => {
        const board = await storage.boards.create({ ...place, title: name, number });
        onOpenBoard(board.id);
      });
      return;
    }
    void change("Creating the folder", async () => {
      const folder = await storage.folders.create({
        projectId: place.projectId,
        parentId: place.folderId,
        name,
      });
      // The place it went into stays the chosen one, so the next New folder makes another
      // beside it, as in a file explorer; the new one is marked and shown (D-048).
      const placeKey = placeKeyOf(place);
      focusRow(placeKey);
      setSelection(selectOnly(placeKey));
      flash([itemKey({ kind: "folder", id: folder.id })]);
      done(`Folder “${folder.name}” created in ${placeName(place)}.`, {
        label: `New folder “${folder.name}”`,
        run: () => storage.trash.trashMany([{ kind: "folder", id: folder.id }]),
      });
    });
  };

  const commitRename = (key: string, name: string) => {
    setEditing(null);
    focusRow(key);
    const item = parseItemKey(key);
    const before = item.kind === "board" ? (byId.boards.get(item.id)?.title ?? "") : nameOf(item);
    if (name === before) return;
    void change("Renaming", async () => {
      if (item.kind === "folder") {
        await storage.folders.rename(item.id, name);
        done(`Renamed to “${name}”.`, {
          label: "Rename",
          run: () => storage.folders.rename(item.id, before),
        });
      } else if (item.kind === "board") {
        await storage.boards.rename(item.id, name);
        done(`Renamed to “${name}”.`, {
          label: "Rename",
          run: () => storage.boards.rename(item.id, before),
        });
      } else {
        await storage.projects.update(item.id, { name });
        done(`Renamed to “${name}”.`, {
          label: "Rename",
          run: () => storage.projects.update(item.id, { name: before }),
        });
      }
    });
  };

  /** Checks a folder name against its future siblings (REDESIGN.md §6.3). */
  const folderNameProblem = (place: PlaceRef, exceptId?: string) => (name: string) =>
    folderNameTaken(data, place, name, exceptId)
      ? `There is already a folder called “${name}” here.`
      : null;

  const moveItems = async (items: readonly ItemRef[], to: PlaceRef) => {
    const plan = planMove(data, items, to);
    if (!plan.ok) {
      showNotice("error", `Nothing was moved. ${plan.reason}`);
      return;
    }
    if (plan.folderIds.length + plan.boardIds.length === 0) {
      showNotice(
        "info",
        `${describeItems(items)} ${items.length === 1 ? "is" : "are"} there already.`,
      );
      return;
    }
    await change("Moving", async () => {
      const result = await storage.organise.move(items, to);
      setCut([]);
      reveal(to);
      // What moved is chosen and marked where it now is, so the eye follows it (D-048).
      const keys = items.map(itemKey);
      setSelection({ keys: new Set(keys), anchor: keys[0] ?? null });
      if (keys[0]) focusRow(keys[0]);
      flash(keys);
      const moved = result.previous.length;
      const what =
        moved === 1 && result.previous[0]
          ? `“${nameOf(result.previous[0])}”`
          : plural(moved, "item");
      const clashes =
        result.clashingNumbers.length === 0
          ? ""
          : ` ${result.clashingNumbers.join(", ")} ${result.clashingNumbers.length === 1 ? "is" : "are"} already used in ${placeName({ projectId: to.projectId, folderId: null })}; ${result.clashingNumbers.length === 1 ? "it keeps its number" : "they keep their numbers"}.`;
      done(`Moved ${what} to ${placeName(to)}.${clashes}`, {
        label: `Move of ${plural(moved, "item")}`,
        run: () => storage.organise.putBack(result.previous),
      });
    });
  };

  // ---- Drag and drop (TREE-9, TREE-10) ----
  /**
   * What a row stands for as a drop target: a project or folder itself, a board its place. The
   * empty space under the rows stands for the top of the project the items are in, as the
   * space under a file explorer's tree stands for its root (D-048).
   */
  const dropTargetOf = (key: string, items: readonly ItemRef[] = []): DropTarget | null => {
    if (key === TAIL_KEY) {
      const projects = new Set(
        items.map((item) =>
          item.kind === "folder"
            ? byId.folders.get(item.id)?.projectId
            : item.kind === "board"
              ? byId.boards.get(item.id)?.projectId
              : undefined,
        ),
      );
      const [projectId] = projects;
      if (projects.size !== 1 || projectId === undefined) return null;
      const place = { projectId, folderId: null };
      return { place, placeKey: placeKeyOf(place), folded: false };
    }
    const row = rows[rowIndex.get(key) ?? -1]?.row;
    if (!row) return null;
    // A folder let go over its own row stays where it is, quietly, as on a desktop: it stands
    // for the place the folder is in, like a board's row does.
    if (row.kind === "folder" && items.some((item) => itemKey(item) === key)) {
      const place = rowPlaceOfParent(row.folder);
      return { place, placeKey: placeKeyOf(place), folded: false };
    }
    if (row.kind !== "board") {
      return { place: rowPlace(row), placeKey: key, folded: !row.expanded && !row.empty };
    }
    const place = rowPlace(row);
    return { place, placeKey: placeKeyOf(place), folded: false };
  };
  const unfold = (key: string) => setExpanded(parseItemKey(key).id, true);
  const drag = useTreeDrag({
    tree,
    itemsFor: (key) => {
      if (!exists(key) || (editing?.mode === "rename" && editing.key === key)) return null;
      const items = itemsFor(key);
      return items.some((item) => item.kind === "project") ? null : items;
    },
    targetOf: dropTargetOf,
    check: (items, place) => {
      const plan = planMove(data, items, place);
      return plan.ok
        ? { ok: true, moves: plan.folderIds.length + plan.boardIds.length }
        : { ok: false, reason: plan.reason };
    },
    nameOf,
    placeName,
    unfold,
    onStart: () => {
      // A finger held long enough also opened the row menu; dragging on puts it away.
      longPress.current?.cancel();
      setMenuKey(null);
    },
    onDrop: (items, place) => void moveItems(items, place),
    onRefused: (reason) => showNotice("error", `Nothing was moved. ${reason}`),
  });
  const fileTarget = useFileDropTarget(tree, dropTargetOf, unfold);

  /** The row that takes the place of rows about to go, with what is inside them, for the keyboard. */
  const rowAfterRemoving = (gone: ReadonlySet<string>): string | null => {
    const kept: string[] = [];
    let first = -1;
    let removedDepth: number | null = null;
    for (const row of rows) {
      if (row.kind === "new") continue;
      if (removedDepth !== null && row.depth > removedDepth) continue;
      removedDepth = null;
      if (gone.has(row.key)) {
        removedDepth = row.depth;
        if (first < 0) first = kept.length;
        continue;
      }
      kept.push(row.key);
    }
    if (first < 0) return null;
    return kept[first] ?? kept[first - 1] ?? null;
  };

  const trashItems = async (items: readonly ItemRef[]) => {
    const plan = planTrash(data, items);
    if (!plan.ok) {
      showNotice("error", `Nothing was moved to the Trash. ${plan.reason}`);
      return;
    }
    const ordered: ItemRef[] = [
      ...plan.projectIds.map((id) => ({ kind: "project" as const, id })),
      ...plan.folderIds.map((id) => ({ kind: "folder" as const, id })),
      ...plan.boardIds.map((id) => ({ kind: "board" as const, id })),
    ];
    const one = ordered.length === 1 && ordered[0] ? `“${nameOf(ordered[0])}”` : null;
    const next = rowAfterRemoving(new Set(ordered.map(itemKey)));
    await change("Moving to the Trash", async () => {
      const entries = await storage.trash.trashMany(ordered);
      setSelection(NO_SELECTION);
      // The keyboard goes on from the row that took their place, as in a file explorer.
      if (next !== null) focusRow(next);
      done(
        `Moved ${one ?? describeItems(ordered)} to the Trash. ${one ? "It" : "They"} can be restored for ${TRASH_RETENTION_DAYS} days.`,
        {
          label: `Move to Trash of ${describeItems(ordered)}`,
          run: () => storage.trash.restoreMany(entries.map((entry) => entry.id).reverse()),
        },
      );
    });
  };

  const duplicate = (boardId: string) =>
    change("Duplicating the board", async () => {
      const copy = await storage.boards.duplicate(boardId);
      focusRow(itemKey({ kind: "board", id: copy.id }));
      setSelection(selectOnly(itemKey({ kind: "board", id: copy.id })));
      flash([itemKey({ kind: "board", id: copy.id })]);
      done(`Made “${boardDisplayName(copy)}”.`, {
        label: `Duplicate “${boardDisplayName(copy)}”`,
        run: () => storage.trash.trashMany([{ kind: "board", id: copy.id }]),
      });
    });

  const cutItems = (items: readonly ItemRef[]) => {
    const movable = items.filter((item) => item.kind !== "project");
    if (movable.length === 0) {
      showNotice("info", "A project cannot be moved. Cut what is in it instead.");
      return;
    }
    setCut(movable);
    showNotice(
      "info",
      `Cut ${describeItems(movable)}. Choose where they go and paste: Ctrl+V or Paste in its menu.`,
    );
  };

  const paste = (key: string) => {
    if (cut.length === 0) return;
    void moveItems(cut, placeOfKey(key));
  };

  const saveProject = (settings: ProjectSettings, project?: ProjectRecord) => {
    setOpen(null);
    void change(project ? "Saving the project" : "Creating the project", async () => {
      if (project) {
        await storage.projects.update(project.id, settings);
        return;
      }
      const created = await storage.projects.create(settings);
      focusRow(itemKey({ kind: "project", id: created.id }));
      setSelection(selectOnly(itemKey({ kind: "project", id: created.id })));
      done(`Project “${created.name}” created.`, {
        label: `New project “${created.name}”`,
        run: () => storage.trash.trashMany([{ kind: "project", id: created.id }]),
      });
    });
  };

  const startDetails = (board: BoardRecord) => {
    readNumbering(board.projectId).then(
      ({ used, suggestion }) => setOpen({ kind: "details", board, used, suggestion }),
      (error: unknown) => console.error("The project's numbers could not be read", error),
    );
  };

  // ---- The row menu (TREE-7) ----
  const menuGroups = (key: string): MenuGroup[] => {
    const items = itemsFor(key);
    const pasteItem = (target: string): MenuItem[] => {
      if (cut.length === 0) return [];
      const plan = planMove(data, cut, placeOfKey(target));
      return [
        {
          id: "paste",
          label: `Paste ${describeItems(cut)}`,
          icon: "move",
          shortcut: "Ctrl+V",
          disabled: !plan.ok,
          reason: plan.ok ? undefined : plan.reason,
          onSelect: () => paste(target),
        },
      ];
    };
    if (items.length > 1) {
      const projects = items.some((item) => item.kind === "project");
      const unfiled = items.some(
        (item) => item.kind === "project" && item.id === UNFILED_PROJECT_ID,
      );
      return [
        {
          label: describeItems(items),
          items: [
            {
              id: "cut",
              label: "Cut",
              icon: "move",
              shortcut: "Ctrl+X",
              disabled: projects,
              reason: projects ? "Projects cannot be moved" : undefined,
              onSelect: () => cutItems(items),
            },
            {
              id: "move",
              label: "Move to…",
              icon: "move",
              disabled: projects,
              reason: projects ? "Projects cannot be moved" : undefined,
              onSelect: () => setOpen({ kind: "move", items }),
            },
          ],
        },
        {
          items: [
            {
              id: "delete",
              label: "Move to Trash",
              icon: "trash",
              shortcut: "Del",
              danger: true,
              disabled: unfiled,
              reason: unfiled ? "Unfiled is built in" : undefined,
              onSelect: () => setOpen({ kind: "trash", items }),
            },
          ],
        },
      ];
    }
    const item = parseItemKey(key);
    const trash: MenuItem = {
      id: "delete",
      label: "Move to Trash",
      icon: "trash",
      shortcut: "Del",
      danger: true,
      onSelect: () => setOpen({ kind: "trash", items: [item] }),
    };
    const exportItem: MenuItem = {
      id: "export",
      label: "Export as zip",
      icon: "export",
      onSelect: () => onExport(item, nameOf(item)),
    };
    const rename: MenuItem = {
      id: "rename",
      label: "Rename",
      icon: "rename",
      shortcut: "F2",
      onSelect: () => setEditing({ mode: "rename", key }),
    };
    if (item.kind === "board") {
      const board = byId.boards.get(item.id);
      if (!board) return [];
      return [
        {
          items: [
            { id: "open", label: "Open", icon: "board", onSelect: () => onOpenBoard(board.id) },
            rename,
            {
              id: "details",
              label: "Title and number…",
              icon: "rename",
              onSelect: () => startDetails(board),
            },
            {
              id: "duplicate",
              label: "Duplicate",
              icon: "duplicate",
              onSelect: () => void duplicate(board.id),
            },
          ],
        },
        {
          items: [
            {
              id: "cut",
              label: "Cut",
              icon: "move",
              shortcut: "Ctrl+X",
              onSelect: () => cutItems([item]),
            },
            {
              id: "move",
              label: "Move to…",
              icon: "move",
              onSelect: () => setOpen({ kind: "move", items: [item] }),
            },
          ],
        },
        { items: [exportItem, trash] },
      ];
    }
    const place = placeOfKey(key);
    const create: MenuGroup = {
      items: [
        {
          id: "new-board",
          label: "New board",
          icon: "new-board",
          onSelect: () => startNew("board", place),
        },
        {
          id: "new-folder",
          label: "New folder",
          icon: "new-folder",
          onSelect: () => startNew("folder", place),
        },
      ],
    };
    if (item.kind === "folder") {
      return [
        create,
        {
          items: [
            rename,
            {
              id: "cut",
              label: "Cut",
              icon: "move",
              shortcut: "Ctrl+X",
              onSelect: () => cutItems([item]),
            },
            ...pasteItem(key),
            {
              id: "move",
              label: "Move to…",
              icon: "move",
              onSelect: () => setOpen({ kind: "move", items: [item] }),
            },
          ],
        },
        { items: [exportItem, trash] },
      ];
    }
    // A project. Unfiled is built in: it keeps its name and settings and stays (ORG-4).
    const project = byId.projects.get(item.id);
    const builtIn = item.id === UNFILED_PROJECT_ID;
    const own: MenuItem[] =
      builtIn || !project
        ? []
        : [
            rename,
            {
              id: "settings",
              label: "Project settings…",
              icon: "settings",
              onSelect: () => setOpen({ kind: "project", project }),
            },
          ];
    const groups: MenuGroup[] = [create];
    const middle = [...own, ...pasteItem(key)];
    if (middle.length > 0) groups.push({ items: middle });
    groups.push({ items: builtIn ? [exportItem] : [exportItem, trash] });
    return groups;
  };

  /** Opens a row's menu at its "…" button, or where the pointer is for a right-click. */
  const openMenu = (key: string, point: { x: number; y: number } | null = null) => {
    if (!selection.keys.has(key)) setSelection(selectOnly(key));
    setFocusKey(key);
    setTailMenu(null);
    menuAnchor.current =
      tree.current?.querySelector<HTMLElement>(
        `[data-key="${CSS.escape(key)}"] [data-testid="tree-actions"]`,
      ) ?? null;
    setMenuPoint(point);
    setMenuKey(key);
  };

  // ---- Commands from the screen around the Explorer (Home's cards and empty states) ----
  const onCommand = useRef<(command: ExplorerCommand) => void>(undefined);
  onCommand.current = (command) => {
    if (command.type === "new") {
      startNew(command.kind, command.place);
      return;
    }
    if (command.type === "select") {
      if (command.item === null) {
        setSelection(NO_SELECTION);
        return;
      }
      const key = itemKey(command.item);
      if (!exists(key)) return;
      setSelection(selectOnly(key));
      setFocusKey(key);
      const { item } = command;
      if (item.kind === "folder") {
        const folder = byId.folders.get(item.id);
        if (folder) reveal(rowPlaceOfParent(folder));
      }
      return;
    }
    const key = itemKey(command.item);
    if (!exists(key)) return;
    if (!selection.keys.has(key)) setSelection(selectOnly(key));
    menuAnchor.current = command.anchor;
    setMenuKey(key);
  };
  useEffect(() => {
    const listen = (event: Event) => {
      const { detail } = event as CustomEvent<ExplorerCommand>;
      if (detail) onCommand.current?.(detail);
    };
    window.addEventListener(EXPLORER_COMMAND_EVENT, listen);
    return () => window.removeEventListener(EXPLORER_COMMAND_EVENT, listen);
  }, []);

  // ---- An item to show, from the screen around the Explorer (the editor's panel, Phase 21) ----
  const onReveal = useRef<(asked: ExplorerReveal) => void>(undefined);
  onReveal.current = ({ item, select, focus }) => {
    const key = itemKey(item);
    if (!exists(key)) return;
    if (item.kind === "board") {
      const board = byId.boards.get(item.id);
      if (board) reveal({ projectId: board.projectId, folderId: board.folderId });
    } else if (item.kind === "folder") {
      const folder = byId.folders.get(item.id);
      if (folder) reveal(rowPlaceOfParent(folder));
    }
    setFilter(null);
    if (select) setSelection(selectOnly(key));
    wantFocus.current = focus;
    setFocusKey(key);
    scrollToKey.current = key;
  };
  useEffect(() => {
    if (revealAsked) onReveal.current?.(revealAsked);
  }, [revealAsked]);
  useLayoutEffect(() => {
    const key = scrollToKey.current;
    if (key === null) return;
    const element = tree.current?.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`);
    // Not drawn yet: its place unfolds in the next render.
    if (!element) return;
    scrollToKey.current = null;
    element.scrollIntoView({ block: "nearest" });
  });

  // ---- Pointer and keyboard on rows ----
  const onRowClick = (event: MouseEvent, view: ViewRow) => {
    if (view.kind === "new" || !view.row) return;
    // Clicks in a rename field are the field's own.
    if (editing?.mode === "rename" && editing.key === view.key) return;
    // The click that ends a drag on the row it started from.
    if (drag.takeClick()) {
      event.preventDefault();
      return;
    }
    if (swallowClick.current) {
      swallowClick.current = false;
      event.preventDefault();
      return;
    }
    const { key, row } = view;
    // The chevron folds and unfolds, and does nothing else, as in a file explorer (D-048).
    if (
      row.kind !== "board" &&
      !row.empty &&
      event.target instanceof Element &&
      event.target.closest("[data-fold]")
    ) {
      event.preventDefault();
      openedByClick.current = null;
      setExpanded(row.id, !row.expanded);
      return;
    }
    setFocusKey(key);
    if (event.ctrlKey || event.metaKey || selectMode) {
      event.preventDefault();
      setSelection(toggleSelected(selection, key));
      return;
    }
    if (event.shiftKey) {
      event.preventDefault();
      setSelection(selectRange(selection, rowKeys, key));
      return;
    }
    setSelection(selectOnly(key));
    onPick?.(parseItemKey(key));
    if (row.kind === "board") {
      event.preventDefault();
      onOpenBoard(row.board.id);
      return;
    }
    // A click chooses a project or folder and shows what is in it; it never folds it, so the
    // place a New goes into can be chosen without hiding it (D-048). The second click of a
    // double-click leaves folding to the double-click.
    if (event.detail > 1) return;
    const unfold = !row.expanded && !row.empty;
    openedByClick.current = unfold ? key : null;
    if (unfold) setExpanded(row.id, true);
  };

  /** A double-click folds or unfolds, unless its first click has just unfolded the row. */
  const onRowDoubleClick = (event: MouseEvent, view: ViewRow) => {
    const row = view.row;
    if (!row || row.kind === "board" || row.empty) return;
    if (event.ctrlKey || event.metaKey || event.shiftKey || selectMode) return;
    if (editing?.mode === "rename" && editing.key === view.key) return;
    if (event.target instanceof Element && event.target.closest("[data-fold]")) return;
    if (openedByClick.current === view.key) {
      openedByClick.current = null;
      return;
    }
    setExpanded(row.id, !row.expanded);
  };

  const onRowPointerDown = (event: PointerEvent, key: string) => {
    // A new press starts afresh: a long-press is not always followed by a click to swallow.
    swallowClick.current = false;
    if (event.pointerType === "mouse") return;
    longPress.current?.cancel();
    longPress.current = new LongPress(() => {
      swallowClick.current = true;
      openMenu(key);
    });
    longPress.current.down(event.clientX, event.clientY);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (editing !== null || event.target instanceof HTMLInputElement) return;
    const keyRows: KeyRow[] = rows.map((row) => ({
      key: row.key,
      kind: row.kind,
      depth: row.depth,
      expanded: row.row && row.row.kind !== "board" ? row.row.expanded : undefined,
      name: row.name,
    }));
    const command = treeKey(keyRows, effectiveFocus, selection, {
      key: event.key,
      shift: event.shiftKey,
      mod: event.ctrlKey || event.metaKey,
      alt: event.altKey,
    });
    if (!command) return;
    event.preventDefault();
    event.stopPropagation();
    switch (command.type) {
      case "focus":
        focusRow(command.key);
        if (command.selection) {
          setSelection(command.selection);
          if (command.selection.keys.size === 1) onPick?.(parseItemKey(command.key));
        }
        break;
      case "select":
        setSelection(command.selection);
        break;
      case "expand":
      case "collapse":
        setExpanded(parseItemKey(command.key).id, command.type === "expand");
        break;
      case "open":
        onOpenBoard(parseItemKey(command.key).id);
        break;
      case "rename": {
        const item = parseItemKey(command.key);
        if (item.kind === "project" && item.id === UNFILED_PROJECT_ID) {
          showNotice("info", "Unfiled is built in and keeps its name.");
        } else {
          setEditing({ mode: "rename", key: command.key });
        }
        break;
      }
      case "menu":
        openMenu(command.key);
        break;
      case "trash":
        if (effectiveFocus !== null) setOpen({ kind: "trash", items: itemsFor(effectiveFocus) });
        break;
      case "cut":
        if (effectiveFocus !== null) cutItems(itemsFor(effectiveFocus));
        break;
      case "paste":
        paste(command.key);
        break;
      case "undo":
        void runUndo();
        break;
      case "clear":
        setSelection(effectiveFocus ? selectOnly(effectiveFocus) : NO_SELECTION);
        setCut([]);
        break;
      case "type-ahead": {
        typed.current = addTypeAhead(typed.current, command.char, Date.now());
        const from = effectiveFocus === null ? -1 : (rowIndex.get(effectiveFocus) ?? -1);
        const target = rows[typeAheadTarget(keyRows, from, typed.current.text)];
        if (target) {
          focusRow(target.key);
          setSelection(selectOnly(target.key));
        }
        break;
      }
    }
  };

  // ---- Drawing ----
  const focusedPlace =
    effectiveFocus === null || effectiveFocus === NEW_KEY
      ? { projectId: UNFILED_PROJECT_ID, folderId: null }
      : placeOfKey(effectiveFocus);
  const cutKeys = new Set(cut.map(itemKey));
  // The place a drag or dragged files would go to, and the rows inside it, drawn as one block.
  const dropKey = drag.view?.placeKey ?? fileTarget;
  const dropState = drag.view ? drag.view.state : fileTarget !== null ? "into" : "none";
  const dropZone = new Set<string>();
  const dropAt = dropKey === null ? undefined : rowIndex.get(dropKey);
  if (dropAt !== undefined) {
    const depth = rows[dropAt]?.depth ?? 0;
    for (let at = dropAt + 1; at < rows.length && (rows[at]?.depth ?? 0) > depth; at += 1) {
      dropZone.add(rowKeys[at] ?? "");
    }
  }
  const draggedKeys = new Set(drag.view?.items.map(itemKey) ?? []);
  // The empty space is drawn as a target while a drag over it goes to the top of a project.
  const tailDrop =
    drag.view?.overKey === TAIL_KEY && drag.view.state !== "none" ? drag.view.state : undefined;

  /** The menu of the empty space: what a desktop offers on its background. */
  const tailMenuGroups = (): MenuGroup[] => {
    const unfiled = { projectId: UNFILED_PROJECT_ID, folderId: null };
    return [
      {
        items: [
          {
            id: "new-project",
            label: "New project…",
            icon: "new-project",
            onSelect: () => setOpen({ kind: "project" }),
          },
          {
            id: "new-folder",
            label: "New folder in Unfiled",
            icon: "new-folder",
            onSelect: () => startNew("folder", unfiled),
          },
          {
            id: "new-board",
            label: "New board in Unfiled",
            icon: "new-board",
            onSelect: () => startNew("board", unfiled),
          },
        ],
      },
      {
        items: [
          {
            id: "collapse-all",
            label: "Collapse all",
            icon: "collapse-all",
            onSelect: collapseAll,
          },
        ],
      },
    ];
  };
  const many = selection.keys.size > 1 || selectMode;
  const firstShown = shown[0]?.index ?? 0;
  const lastShown = shown[shown.length - 1]?.index ?? rows.length - 1;

  const renderRow = (view: ViewRow) => {
    if (view.kind === "new" && editing?.mode === "new") {
      const { kind, place, number } = editing;
      const where = placeName(place);
      return (
        <div
          key={view.key}
          className="tb-explorer__row tb-explorer__row--new"
          role="treeitem"
          aria-level={view.depth + 1}
          aria-selected={false}
          tabIndex={-1}
          data-key={view.key}
          data-testid="tree-new"
          data-kind={kind}
        >
          {selectMode ? <span className="tb-explorer__check" aria-hidden="true" /> : null}
          <Indent depth={view.depth} />
          <span className="tb-explorer__chevron" />
          <Icon name={kind === "folder" ? "folder" : "board"} />
          {kind === "board" && number !== null ? (
            <Chip testId="new-board-number">{number}</Chip>
          ) : null}
          <InlineEdit
            value=""
            label={
              kind === "folder"
                ? `Name of the new folder in ${where}`
                : `Title of the new board in ${where}`
            }
            testId="tree-new-field"
            validate={kind === "folder" ? folderNameProblem(place) : undefined}
            onCommit={commitNew}
            onCancel={() => {
              setEditing(null);
              focusRow(placeKeyOf(place));
            }}
          />
          {kind === "board" ? (
            <span className="tb-explorer__hint" data-testid="new-board-hint">
              {number !== null ? `${number} is the next free number · ` : ""}in {where}
            </span>
          ) : (
            <span className="tb-explorer__hint" data-testid="new-folder-hint">
              in {where}
            </span>
          )}
        </div>
      );
    }
    const row = view.row;
    if (!row) return null;
    const key = view.key;
    const selected = selection.keys.has(key);
    const focused = key === effectiveFocus;
    const renaming = editing?.mode === "rename" && editing.key === key;
    const name = view.name;
    const isBoard = row.kind === "board";
    const label = isBoard ? null : `${name}, ${plural(row.boardCount, "board")}`;
    const current = isBoard && row.board.id === currentBoardId;
    // Where dragged files go when dropped here (TREE-10), read by the app's drop listener.
    const place = rowPlace(row);
    const dropName =
      place.folderId === null
        ? (byId.projects.get(place.projectId)?.name ?? "")
        : (byId.folders.get(place.folderId)?.name ?? "");
    let chip: { text: string; tone: "neutral" | "attention" } | null = null;
    if (isBoard) {
      const revision = data.latestLabels.get(row.board.id);
      if (revision !== undefined && row.board.issuedHash !== null) {
        chip =
          row.board.draftHash === row.board.issuedHash
            ? { text: `Rev ${revision}`, tone: "neutral" }
            : { text: `Draft · since Rev ${revision}`, tone: "attention" };
      }
    }

    const nameField = renaming ? (
      <InlineEdit
        value={isBoard ? row.board.title : name}
        label={`New name for ${name}`}
        testId="tree-rename-field"
        validate={
          row.kind === "folder"
            ? folderNameProblem(rowPlaceOfParent(row.folder), row.folder.id)
            : undefined
        }
        onCommit={(value) => commitRename(key, value)}
        onCancel={() => {
          setEditing(null);
          focusRow(key);
        }}
      />
    ) : null;

    return (
      // biome-ignore lint/a11y/useKeyWithClickEvents: keys are the tree's, on its container (roving focus, WAI-ARIA tree).
      <div
        key={key}
        className={`tb-explorer__row tb-explorer__row--${row.kind}`}
        role="treeitem"
        aria-level={view.depth + 1}
        aria-expanded={isBoard || row.empty ? undefined : row.expanded}
        aria-selected={selected}
        aria-current={current ? "page" : undefined}
        aria-label={isBoard ? name : (label ?? name)}
        tabIndex={focused ? 0 : -1}
        data-key={key}
        data-testid={`tree-${row.kind}`}
        data-id={row.id}
        data-name={name}
        data-depth={row.depth}
        data-selected={selected || undefined}
        data-cut={cutKeys.has(key) || undefined}
        data-current={current || undefined}
        data-drop={key === dropKey && dropState !== "none" ? dropState : undefined}
        data-drop-zone={(dropZone.has(key) && dropState) || undefined}
        data-dragging={draggedKeys.has(key) || undefined}
        data-armed={drag.armedKey === key || undefined}
        data-flash={flashKeys.has(key) || undefined}
        data-empty={(!isBoard && row.empty) || undefined}
        data-drop-project={place.projectId}
        data-drop-folder={place.folderId ?? ""}
        data-drop-name={dropName}
        onClick={(event) => onRowClick(event, view)}
        onDoubleClick={(event) => onRowDoubleClick(event, view)}
        onContextMenu={(event) => {
          event.preventDefault();
          // A right-click opens the menu where the pointer is; the menu key, at the "…".
          openMenu(key, event.button === 2 ? { x: event.clientX, y: event.clientY } : null);
        }}
        onPointerDown={(event) => {
          onRowPointerDown(event, key);
          // The row's own buttons and a rename field are not handles to drag it by.
          const handle =
            !renaming &&
            !(
              event.target instanceof Element &&
              event.target.closest(".tb-explorer__actions, .tb-explorer__new-board, input")
            );
          drag.onRowPointerDown(event, handle ? key : null);
        }}
        onPointerMove={(event) => longPress.current?.move(event.clientX, event.clientY)}
        onPointerUp={() => longPress.current?.cancel()}
        onPointerCancel={() => longPress.current?.cancel()}
        onFocus={(event) => {
          if (event.target === event.currentTarget) setFocusKey(key);
        }}
      >
        {selectMode ? (
          <span
            className="tb-explorer__check"
            data-testid="tree-check"
            data-checked={selected}
            aria-hidden="true"
          >
            {selected ? <Icon name="check" /> : null}
          </span>
        ) : null}
        <Indent depth={view.depth} />
        {renaming ? (
          <span className="tb-explorer__main">
            <span className="tb-explorer__chevron" />
            <Icon
              name={row.kind === "project" ? "project" : row.kind === "folder" ? "folder" : "board"}
            />
            {isBoard && row.board.number ? (
              <span className="tb-explorer__number">{row.board.number}</span>
            ) : null}
            {nameField}
          </span>
        ) : isBoard ? (
          <a
            href={`/b/${row.board.id}`}
            className="tb-explorer__main"
            data-testid="tree-link"
            tabIndex={-1}
            draggable={false}
          >
            <span className="tb-explorer__chevron" />
            <Icon name="board" />
            <span className="tb-explorer__name">
              {row.board.number ? (
                <span className="tb-explorer__number">{row.board.number}</span>
              ) : null}
              {row.board.title}
            </span>
            {chip ? (
              <Chip tone={chip.tone} testId="tree-chip">
                {chip.text}
              </Chip>
            ) : null}
          </a>
        ) : (
          <button
            type="button"
            className="tb-explorer__main"
            data-testid="tree-toggle"
            aria-label={label ?? name}
            tabIndex={-1}
          >
            {row.empty ? (
              <span className="tb-explorer__chevron" />
            ) : (
              <span
                className="tb-explorer__chevron"
                data-fold
                data-testid="tree-fold"
                data-open={row.expanded}
              >
                <span className="tb-explorer__chevron-icon">
                  <Icon name="chevron" />
                </span>
              </span>
            )}
            <Icon
              name={
                row.kind === "project"
                  ? "project"
                  : row.expanded && !row.empty
                    ? "folder-open"
                    : "folder"
              }
            />
            <span className="tb-explorer__name">{name}</span>
            {row.kind === "project" && row.project.numberPrefix !== "" ? (
              <span className="tb-explorer__badge">{row.project.numberPrefix}</span>
            ) : null}
            {row.kind === "project" && row.id === UNFILED_PROJECT_ID ? (
              <span className="tb-explorer__badge">Built in</span>
            ) : null}
            <span className="tb-explorer__count">{row.boardCount}</span>
          </button>
        )}
        {row.kind === "project" ? (
          <button
            type="button"
            className="tb-explorer__new-board"
            data-testid="tree-new-board"
            aria-label={`New board in ${name}`}
            tabIndex={-1}
            onClick={(event) => {
              event.stopPropagation();
              startNew("board", rowPlace(row));
            }}
          >
            <Icon name="new-board" />
            <span className="tb-explorer__new-board-text">New board</span>
          </button>
        ) : null}
        <button
          type="button"
          className="tb-explorer__actions"
          data-testid="tree-actions"
          aria-label={`Actions for ${name}`}
          aria-haspopup="menu"
          tabIndex={-1}
          onClick={(event) => {
            event.stopPropagation();
            openMenu(key);
          }}
        >
          <Icon name="more" />
        </button>
      </div>
    );
  };

  const selected = selectedItems();
  const selectionHasProject = selected.some((item) => item.kind === "project");
  const selectionHasUnfiled = selected.some(
    (item) => item.kind === "project" && item.id === UNFILED_PROJECT_ID,
  );

  return (
    <section className="tb-explorer" aria-label="Explorer" data-testid="explorer">
      <div className="tb-explorer__toolbar" role="toolbar" aria-label="Explorer actions">
        <button
          type="button"
          className="tb-button"
          data-testid="new-project"
          onClick={() => setOpen({ kind: "project" })}
        >
          <Icon name="new-project" />
          New project
        </button>
        <span className="tb-explorer__tools">
          <Tooltip text={`New folder in ${placeName(focusedPlace)}`}>
            <button
              type="button"
              className="tb-icon-button"
              aria-label="New folder"
              data-testid="explorer-new-folder"
              onClick={() => startNew("folder", focusedPlace)}
            >
              <Icon name="new-folder" />
            </button>
          </Tooltip>
          <Tooltip text={`New board in ${placeName(focusedPlace)}`}>
            <button
              type="button"
              className="tb-icon-button"
              aria-label="New board"
              data-testid="explorer-new-board"
              onClick={() => startNew("board", focusedPlace)}
            >
              <Icon name="new-board" />
            </button>
          </Tooltip>
          <Tooltip text="Collapse all">
            <button
              type="button"
              className="tb-icon-button"
              aria-label="Collapse all"
              data-testid="explorer-collapse-all"
              onClick={collapseAll}
            >
              <Icon name="collapse-all" />
            </button>
          </Tooltip>
          <Tooltip text={`Order: ${TREE_SORTS.find((s) => s.sort === sort)?.name ?? ""}`}>
            <button
              ref={sortButton}
              type="button"
              className="tb-icon-button"
              aria-label="Order"
              aria-haspopup="menu"
              data-testid="explorer-sort"
              onClick={() => setSortMenu(true)}
            >
              <Icon name="sort" />
            </button>
          </Tooltip>
          <Tooltip text="Filter">
            <button
              type="button"
              className="tb-icon-button"
              aria-label="Filter"
              aria-pressed={filter !== null}
              data-testid="explorer-filter"
              onClick={() => setFilter((current) => (current === null ? "" : null))}
            >
              <Icon name="filter" />
            </button>
          </Tooltip>
          <Tooltip text={selectMode ? "Done selecting" : "Select several"}>
            <button
              type="button"
              className="tb-icon-button"
              aria-label="Select several"
              aria-pressed={selectMode}
              data-testid="explorer-select"
              onClick={() => {
                setSelectMode((current) => !current);
                // Leaving clears the ticks. Entering starts with none, unless several rows were
                // already chosen: the row last made or opened is not a choice to tick.
                if (selectMode || selection.keys.size <= 1) setSelection(NO_SELECTION);
              }}
            >
              <Icon name="check" />
            </button>
          </Tooltip>
        </span>
      </div>

      {filter !== null ? (
        <div className="tb-explorer__filter">
          <Icon name="filter" />
          <input
            className="tb-explorer__filter-input"
            data-testid="explorer-filter-input"
            aria-label="Show only names containing"
            placeholder="Show only names containing…"
            autoComplete="off"
            // biome-ignore lint/a11y/noAutofocus: the filter was opened to type into it.
            autoFocus
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault();
                setFilter(null);
              }
              if (event.key === "ArrowDown" && rows[0]) {
                event.preventDefault();
                focusRow(rows[0].key);
              }
            }}
          />
          <button
            type="button"
            className="tb-icon-button"
            aria-label="Close the filter"
            data-testid="explorer-filter-close"
            onClick={() => setFilter(null)}
          >
            <Icon name="close" />
          </button>
        </div>
      ) : null}

      {many ? (
        <section
          className="tb-explorer__selection"
          data-testid="selection-bar"
          aria-label="Selection"
        >
          <span className="tb-explorer__selection-count" data-testid="selection-count">
            {selected.length === 0
              ? "Tap items to select them"
              : `${plural(selected.length, "item")} selected`}
          </span>
          <button
            type="button"
            className="tb-button"
            data-testid="selection-move"
            disabled={selected.length === 0 || selectionHasProject}
            title={selectionHasProject ? "Projects cannot be moved" : undefined}
            onClick={() => setOpen({ kind: "move", items: selected })}
          >
            <Icon name="move" />
            Move to…
          </button>
          {selected.length === 1 && selected[0] ? (
            <button
              type="button"
              className="tb-button"
              data-testid="selection-export"
              onClick={() => {
                const only = selected[0];
                if (only) onExport(only, nameOf(only));
              }}
            >
              <Icon name="export" />
              Export as zip
            </button>
          ) : null}
          <button
            type="button"
            className="tb-button tb-button--danger"
            data-testid="selection-trash"
            disabled={selected.length === 0 || selectionHasUnfiled}
            onClick={() => setOpen({ kind: "trash", items: selected })}
          >
            <Icon name="trash" />
            Move to Trash
          </button>
          <button
            type="button"
            className="tb-button tb-button--quiet"
            data-testid="selection-done"
            onClick={() => {
              setSelectMode(false);
              setSelection(NO_SELECTION);
            }}
          >
            Done
          </button>
        </section>
      ) : null}

      <div
        ref={tree}
        className="tb-explorer__tree"
        role="tree"
        aria-label="Projects, folders and boards"
        aria-multiselectable="true"
        data-testid="project-tree"
        data-select-mode={selectMode || undefined}
        tabIndex={-1}
        onKeyDown={onKeyDown}
      >
        {virtual && firstShown > 0 ? (
          <div aria-hidden="true" style={{ height: firstShown * height }} />
        ) : null}
        {shown.map(({ row }) => renderRow(row))}
        {virtual && lastShown < rows.length - 1 ? (
          <div aria-hidden="true" style={{ height: (rows.length - 1 - lastShown) * height }} />
        ) : null}
        {rows.length === 0 && filter ? (
          <p className="tb-explorer__empty" data-testid="explorer-no-match">
            Nothing is called “{filter}”.
          </p>
        ) : null}
        {/* The empty space under the rows, as under a file explorer's tree: a click there
            chooses nothing, so New goes to Unfiled; a right-click offers New; a drag dropped
            there goes to the top of its project (D-048). */}
        <div
          ref={tail}
          className="tb-explorer__tail"
          aria-hidden="true"
          data-testid="tree-tail"
          data-drop-tail
          data-key={TAIL_KEY}
          data-drop={tailDrop}
          onClick={() => {
            if (drag.takeClick()) return;
            setSelection(NO_SELECTION);
            setFocusKey(null);
          }}
          onContextMenu={(event) => {
            event.preventDefault();
            setMenuKey(null);
            setSelection(NO_SELECTION);
            setFocusKey(null);
            setTailMenu({ x: event.clientX, y: event.clientY });
          }}
        />
      </div>

      {drag.ghost}
      {menuKey !== null ? (
        <Menu
          anchor={menuAnchor}
          point={menuPoint ?? undefined}
          label={`Actions for ${nameOf(parseItemKey(menuKey))}`}
          groups={menuGroups(menuKey)}
          onClose={() => setMenuKey(null)}
          align={menuPoint ? "start" : "end"}
          testId="tree-menu"
        />
      ) : null}
      {tailMenu !== null ? (
        <Menu
          anchor={tail}
          point={tailMenu}
          label="Explorer"
          groups={tailMenuGroups()}
          onClose={() => setTailMenu(null)}
          testId="tree-tail-menu"
        />
      ) : null}
      {sortMenu ? (
        <Menu
          anchor={sortButton}
          label="Order"
          groups={[
            {
              label: "Order by",
              items: TREE_SORTS.map((choice) => ({
                id: `sort-${choice.sort}`,
                label: choice.name,
                icon: choice.sort === sort ? ("check" as const) : undefined,
                onSelect: () => {
                  setSort(choice.sort);
                  storage.settings
                    .set("explorerSort", choice.sort)
                    .catch((error: unknown) => console.error("The order could not be kept", error));
                },
              })),
            },
          ]}
          onClose={() => setSortMenu(false)}
          testId="explorer-sort-menu"
        />
      ) : null}

      {open?.kind === "project" ? (
        <ProjectDialog
          project={open.project}
          onSave={(settings) => saveProject(settings, open.project)}
          onCancel={() => setOpen(null)}
        />
      ) : null}
      {open?.kind === "move" ? (
        <MoveDialog
          data={data}
          items={open.items}
          nameOf={nameOf}
          onMove={(place) => {
            const { items } = open;
            setOpen(null);
            void moveItems(items, place);
          }}
          onCreateFolder={async (place, name) => {
            const folder = await storage.folders.create({
              projectId: place.projectId,
              parentId: place.folderId,
              name,
            });
            await reload();
            return { projectId: folder.projectId, folderId: folder.id };
          }}
          onCreateProject={async (name) => {
            const project = await storage.projects.create({ name });
            await reload();
            return { projectId: project.id, folderId: null };
          }}
          onCancel={() => setOpen(null)}
        />
      ) : null}
      {open?.kind === "trash" ? (
        <TrashDialog
          data={data}
          items={open.items}
          nameOf={nameOf}
          onConfirm={() => {
            const { items } = open;
            setOpen(null);
            void trashItems(items);
          }}
          onCancel={() => setOpen(null)}
        />
      ) : null}
      {open?.kind === "details" ? (
        <BoardDetailsDialog
          heading="Title and number"
          saveLabel="Save"
          title={open.board.title}
          number={open.board.number}
          boardId={open.board.id}
          suggestedNumber={open.suggestion}
          usedNumbers={open.used}
          onSave={(details: BoardDetails) => {
            const { board } = open;
            setOpen(null);
            void change("Saving the board", async () => {
              await storage.boards.update(board.id, details);
              done(`Saved “${boardDisplayName({ ...board, ...details })}”.`, {
                label: "Title and number",
                run: () =>
                  storage.boards.update(board.id, { title: board.title, number: board.number }),
              });
            });
          }}
          onCancel={() => setOpen(null)}
        />
      ) : null}
    </section>
  );
}

/** The place a folder sits in. */
function rowPlaceOfParent(folder: FolderRecord): PlaceRef {
  return { projectId: folder.projectId, folderId: folder.parentId };
}

interface TrashDialogProps {
  readonly data: ExplorerData;
  readonly items: readonly ItemRef[];
  readonly nameOf: (item: ItemRef) => string;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
}

/** Says what goes to the Trash, and for how long it can come back (TRASH-1, TREE-5). */
function TrashDialog({ data, items, nameOf, onConfirm, onCancel }: TrashDialogProps) {
  const plan = planTrash(data, items);
  let text: string;
  if (!plan.ok) {
    text = plan.reason;
  } else {
    const top: ItemRef[] = [
      ...plan.projectIds.map((id) => ({ kind: "project" as const, id })),
      ...plan.folderIds.map((id) => ({ kind: "folder" as const, id })),
      ...plan.boardIds.map((id) => ({ kind: "board" as const, id })),
    ];
    // What goes along inside the folders and projects.
    let boards = 0;
    let folders = 0;
    for (const id of plan.folderIds) {
      const subtree = folderSubtree(data.folders, data.boards, id);
      boards += subtree.boardIds.length;
      folders += subtree.folderIds.length - 1;
    }
    for (const id of plan.projectIds) {
      boards += data.boards.filter((board) => board.projectId === id).length;
      folders += data.folders.filter((folder) => folder.projectId === id).length;
    }
    // What is inside, leaving out a kind there is none of: "with the 2 boards in it".
    const contents = [
      boards > 0 ? plural(boards, "board") : null,
      folders > 0 ? plural(folders, "folder") : null,
    ].filter((part): part is string => part !== null);
    const inside =
      contents.length > 0
        ? `, with the ${contents.join(" and ")} in ${top.length === 1 ? "it" : "them"}`
        : "";
    const only = top.length === 1 ? top[0] : undefined;
    const what = only ? `the ${only.kind} “${nameOf(only)}”` : describeItems(top);
    text = `This moves ${what} to the Trash${inside}. ${only ? "It" : "They"} can be restored from there for ${TRASH_RETENTION_DAYS} days.`;
  }
  return (
    <ConfirmDialog
      heading="Move to Trash?"
      confirmLabel="Move to Trash"
      danger
      testId="delete-dialog"
      onConfirm={plan.ok ? onConfirm : onCancel}
      onCancel={onCancel}
    >
      <p data-testid="delete-text">{text}</p>
    </ConfirmDialog>
  );
}
