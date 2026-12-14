import "./dialogs.css";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ItemRef, PlaceRef } from "@/core/explorer/items";
import { describeItems } from "@/core/explorer/items";
import { folderNameTaken } from "@/core/explorer/plan";
import { TREE_MAX_INDENT_LEVELS } from "@/core/limits";
import { numberClashes } from "@/core/numbering";
import type { Moving } from "@/core/tree";
import { folderSubtree, locationPath, moveDestinations } from "@/core/tree";
import { Dialog } from "@/ui/Dialog";
import { Icon } from "@/ui/icons";
import { InlineEdit } from "@/ui/kit/InlineEdit";
import type { ExplorerData } from "./Explorer";

export interface MoveDialogProps {
  readonly data: ExplorerData;
  /** Folders and boards to move; never a project. */
  readonly items: readonly ItemRef[];
  readonly nameOf: (item: ItemRef) => string;
  readonly onMove: (place: PlaceRef) => void;
  /** Makes a folder in a place and returns it as a place, read again. */
  readonly onCreateFolder: (place: PlaceRef, name: string) => Promise<PlaceRef>;
  /** Makes a project and returns its root, read again. */
  readonly onCreateProject: (name: string) => Promise<PlaceRef>;
  readonly onCancel: () => void;
}

const samePlace = (a: PlaceRef | null, b: PlaceRef) =>
  a !== null && a.projectId === b.projectId && a.folderId === b.folderId;

const NOTE: Record<string, string> = {
  current: "It is here now",
  "inside-itself": "Inside what is moved",
  "name-taken": "Has a folder of that name",
};

/**
 * "Move to…" (ORG-2, TREE-4, TREE-15): pick a project or a folder from a list, then confirm.
 * Made for a finger: no dragging, every place a full-size target. It moves one item or many.
 * Where there is nowhere else to go it says so and offers a new folder or project, and the
 * keyboard lands on that offer, so Escape and Enter always have something to act on.
 */
export function MoveDialog({
  data,
  items,
  nameOf,
  onMove,
  onCreateFolder,
  onCreateProject,
  onCancel,
}: MoveDialogProps) {
  const [chosen, setChosen] = useState<PlaceRef | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [naming, setNaming] = useState<"folder" | "project" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const confirm = useRef<HTMLButtonElement>(null);

  const moving = useMemo((): Moving[] => {
    const folders = new Map(data.folders.map((folder) => [folder.id, folder]));
    const boards = new Map(data.boards.map((board) => [board.id, board]));
    return items.flatMap((item): Moving[] => {
      if (item.kind === "folder") {
        const folder = folders.get(item.id);
        return folder
          ? [
              {
                kind: "folder",
                id: folder.id,
                projectId: folder.projectId,
                parentId: folder.parentId,
                name: folder.name,
              },
            ]
          : [];
      }
      const board = item.kind === "board" ? boards.get(item.id) : undefined;
      return board ? [{ kind: "board", projectId: board.projectId, folderId: board.folderId }] : [];
    });
  }, [data, items]);
  const destinations = useMemo(() => moveDestinations(data, moving), [data, moving]);
  const nowhere = destinations.every((place) => place.unavailable !== null);
  const only = items.length === 1 ? items[0] : undefined;
  const heading = only ? `Move “${nameOf(only)}” to…` : `Move ${describeItems(items)} to…`;
  /** Where a new folder goes: the place chosen, or the root of the first item's project. */
  const home: PlaceRef = chosen ?? {
    projectId: moving[0]?.projectId ?? destinations[0]?.projectId ?? "",
    folderId: null,
  };

  // Boards whose numbers travel with the move, the ones inside moved folders included (ORG-3).
  const check = useRef(async (_place: PlaceRef): Promise<string | null> => null);
  check.current = async (place) => {
    const inside = new Set<string>();
    for (const item of items) {
      if (item.kind === "board") inside.add(item.id);
      if (item.kind === "folder") {
        for (const id of folderSubtree(data.folders, data.boards, item.id).boardIds) inside.add(id);
      }
    }
    const travelling = data.boards.filter(
      (board) => inside.has(board.id) && board.projectId !== place.projectId,
    );
    if (travelling.length === 0) return null;
    const used = (await data.storage.boards.numbersInProject(place.projectId)).filter(
      (entry) => !inside.has(entry.boardId),
    );
    const clashing = travelling.filter((board) => numberClashes(board.number, used).length > 0);
    if (clashing.length === 0) return null;
    const project = locationPath(data.projects, data.folders, place.projectId, null);
    const numbers = clashing.map((board) => board.number).join(", ");
    return clashing.length === 1
      ? `${numbers} is already used in ${project}. The board is moved all the same and keeps its number.`
      : `${numbers} are already used in ${project}. The boards are moved all the same and keep their numbers.`;
  };

  useEffect(() => {
    setWarning(null);
    if (chosen === null) return;
    let cancelled = false;
    check.current(chosen).then(
      (text) => {
        if (!cancelled) setWarning(text);
      },
      (error: unknown) => console.error("The destination could not be checked", error),
    );
    return () => {
      cancelled = true;
    };
  }, [chosen]);

  const create = async (name: string) => {
    const kind = naming;
    setNaming(null);
    try {
      const place =
        kind === "project" ? await onCreateProject(name) : await onCreateFolder(home, name);
      setChosen(place);
      // The new place is chosen: the keyboard goes to "Move here".
      requestAnimationFrame(() => confirm.current?.focus());
    } catch (error) {
      console.error("The new place could not be made", error);
      setProblem(error instanceof Error ? error.message : "The new place could not be made.");
    }
  };

  return (
    <Dialog
      heading={heading}
      testId="move-dialog"
      onSubmit={() => {
        if (chosen !== null) onMove(chosen);
      }}
      onCancel={onCancel}
    >
      {nowhere ? (
        <p className="tb-dialog__hint" data-testid="move-nowhere">
          There is nowhere else to move {only ? "it" : "them"} yet. Make a folder or a project for{" "}
          {only ? "it" : "them"} here.
        </p>
      ) : null}
      <fieldset className="tb-move__list">
        <legend className="tb-visually-hidden">Destination</legend>
        {destinations.map((place) => {
          const selected = samePlace(chosen, place);
          return (
            <label
              key={`${place.projectId}/${place.folderId ?? ""}`}
              className="tb-move__place"
              style={{ paddingLeft: 12 + Math.min(place.depth, TREE_MAX_INDENT_LEVELS) * 22 }}
              data-testid="move-destination"
              data-name={place.name}
              data-checked={selected}
              data-unavailable={place.unavailable ?? undefined}
            >
              <input
                type="radio"
                name="move-destination"
                className="tb-visually-hidden"
                checked={selected}
                disabled={place.unavailable !== null}
                onChange={() => setChosen({ projectId: place.projectId, folderId: place.folderId })}
              />
              <Icon name={place.folderId === null ? "project" : "folder"} />
              <span className="tb-move__name">{place.name}</span>
              {place.unavailable !== null ? (
                <span className="tb-move__note">{NOTE[place.unavailable]}</span>
              ) : null}
            </label>
          );
        })}
      </fieldset>
      {naming !== null ? (
        <div className="tb-move__new">
          <InlineEdit
            value=""
            label={
              naming === "project"
                ? "Name of the new project"
                : `Name of the new folder in ${locationPath(data.projects, data.folders, home.projectId, home.folderId)}`
            }
            testId="move-new-name"
            validate={
              naming === "folder"
                ? (name) =>
                    folderNameTaken(data, home, name)
                      ? `There is already a folder called “${name}” here.`
                      : null
                : undefined
            }
            onCommit={(name) => void create(name)}
            onCancel={() => setNaming(null)}
          />
        </div>
      ) : null}
      {warning !== null ? (
        <p className="tb-dialog__warning" role="status" data-testid="move-warning">
          {warning}
        </p>
      ) : null}
      {problem !== null ? (
        <p className="tb-dialog__warning" role="alert" data-testid="move-problem">
          {problem}
        </p>
      ) : null}
      <div className="tb-dialog__actions">
        <button
          type="button"
          className="tb-button tb-button--quiet"
          data-testid="move-new-folder"
          data-autofocus={nowhere ? true : undefined}
          onClick={() => {
            setProblem(null);
            setNaming("folder");
          }}
        >
          <Icon name="new-folder" />
          New folder
        </button>
        {nowhere ? (
          <button
            type="button"
            className="tb-button tb-button--quiet"
            data-testid="move-new-project"
            onClick={() => {
              setProblem(null);
              setNaming("project");
            }}
          >
            <Icon name="new-project" />
            New project
          </button>
        ) : null}
        <button type="button" className="tb-button" onClick={onCancel}>
          Cancel
        </button>
        <button
          ref={confirm}
          type="submit"
          className="tb-button tb-button--primary"
          data-testid="move-confirm"
          disabled={chosen === null}
        >
          Move here
        </button>
      </div>
    </Dialog>
  );
}
