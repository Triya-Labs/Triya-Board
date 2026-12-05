import { useEffect, useRef, useState } from "react";
import { TREE_MAX_INDENT_LEVELS } from "@/core/limits";
import type { Destination } from "@/core/tree";
import type { Place } from "@/storage";
import { Dialog } from "@/ui/Dialog";
import { FolderIcon, ProjectIcon } from "@/ui/icons";

export interface MoveDialogProps {
  /** What is being moved, by name. */
  readonly name: string;
  /** Every place on offer, top to bottom, from `moveDestinations`. */
  readonly destinations: readonly Destination[];
  /**
   * Looks at a place before the move and returns a warning to show, or null. Used for a document
   * number that is already taken there (ORG-3): the warning informs, the move stays possible.
   */
  readonly warningFor: (place: Place) => Promise<string | null>;
  readonly onMove: (place: Place) => void;
  readonly onCancel: () => void;
}

const samePlace = (a: Place | null, b: Place) =>
  a !== null && a.projectId === b.projectId && a.folderId === b.folderId;

/**
 * "Move to…" (ORG-2): pick a project or a folder from a list, then confirm. Made for a finger:
 * no dragging, every place a full-size target.
 */
export function MoveDialog({ name, destinations, warningFor, onMove, onCancel }: MoveDialogProps) {
  const [chosen, setChosen] = useState<Place | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  // Read through a ref: the caller may pass a new function on every render, and only a new
  // choice is a reason to look again.
  const check = useRef(warningFor);
  check.current = warningFor;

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

  return (
    <Dialog
      heading={`Move “${name}” to…`}
      testId="move-dialog"
      onSubmit={() => {
        if (chosen !== null) onMove(chosen);
      }}
      onCancel={onCancel}
    >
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
              {place.folderId === null ? <ProjectIcon /> : <FolderIcon />}
              <span className="tb-move__name">{place.name}</span>
              {place.unavailable === "current" ? (
                <span className="tb-move__note">It is here now</span>
              ) : null}
            </label>
          );
        })}
      </fieldset>
      {warning !== null ? (
        <p className="tb-dialog__warning" role="status" data-testid="move-warning">
          {warning}
        </p>
      ) : null}
      <div className="tb-dialog__actions">
        <button type="button" className="tb-button" onClick={onCancel}>
          Cancel
        </button>
        <button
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
