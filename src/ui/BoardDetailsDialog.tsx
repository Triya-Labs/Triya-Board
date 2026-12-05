import { useState } from "react";
import { NAME_MAX_LENGTH, NUMBER_MAX_LENGTH } from "@/core/limits";
import type { UsedNumber } from "@/core/numbering";
import { normaliseNumber, numberClashes, sameNumber } from "@/core/numbering";
import { Dialog } from "./Dialog";

export interface BoardDetails {
  readonly title: string;
  /** Null when the board has no number. */
  readonly number: string | null;
}

export interface BoardDetailsDialogProps {
  readonly heading: string;
  readonly saveLabel: string;
  readonly title: string;
  readonly number: string | null;
  /**
   * The next free number in the board's project, or null when the project has no prefix
   * (DOC-2). A new board starts with it filled in; an existing board is offered it.
   */
  readonly suggestedNumber: string | null;
  /** True for a board that is about to be created. */
  readonly isNew?: boolean;
  /** The numbers in use in the board's project, to warn about a duplicate (DOC-3). */
  readonly usedNumbers: readonly UsedNumber[];
  /** The board being edited, which does not clash with itself. */
  readonly boardId?: string;
  readonly onSave: (details: BoardDetails) => void;
  readonly onCancel: () => void;
}

/**
 * Asks for a board's title and its optional document number (DOC-1). A number that another
 * board of the project already has gets a warning and is accepted all the same (DOC-3).
 */
export function BoardDetailsDialog({
  heading,
  saveLabel,
  title,
  number,
  suggestedNumber,
  isNew = false,
  usedNumbers,
  boardId,
  onSave,
  onCancel,
}: BoardDetailsDialogProps) {
  const [titleValue, setTitleValue] = useState(title);
  // Null until the user touches the field, so a suggestion that arrives late can still fill it.
  const [typedNumber, setTypedNumber] = useState<string | null>(null);
  const numberValue = typedNumber ?? number ?? (isNew ? (suggestedNumber ?? "") : "");

  const current = normaliseNumber(numberValue);
  const clashes = numberClashes(current, usedNumbers, boardId);
  const offerSuggestion = suggestedNumber !== null && current === null;

  return (
    <Dialog
      heading={heading}
      testId="rename-dialog"
      onSubmit={() => onSave({ title: titleValue, number: current })}
      onCancel={onCancel}
    >
      <label className="tb-field">
        Title
        <input
          className="tb-dialog__input"
          data-testid="rename-input"
          data-autofocus
          aria-label="Board title"
          value={titleValue}
          maxLength={NAME_MAX_LENGTH}
          autoComplete="off"
          onChange={(event) => setTitleValue(event.target.value)}
        />
      </label>
      <label className="tb-field">
        Document number (optional)
        <input
          className="tb-dialog__input"
          data-testid="number-input"
          aria-label="Document number"
          value={numberValue}
          maxLength={NUMBER_MAX_LENGTH}
          autoComplete="off"
          autoCapitalize="characters"
          onChange={(event) => setTypedNumber(event.target.value)}
        />
      </label>
      {isNew && suggestedNumber !== null && sameNumber(suggestedNumber, current) ? (
        <p className="tb-dialog__hint" data-testid="number-hint">
          {suggestedNumber} is the next free number in this project. You can change it.
        </p>
      ) : null}
      {offerSuggestion ? (
        <button
          type="button"
          className="tb-button"
          data-testid="number-suggest"
          onClick={() => setTypedNumber(suggestedNumber)}
        >
          Use the next free number, {suggestedNumber}
        </button>
      ) : null}
      {clashes.length > 0 ? (
        <p className="tb-dialog__warning" role="status" data-testid="number-warning">
          {current} is already the number of “{clashes[0]?.title}”
          {clashes[0]?.trashed ? ", which is in the Trash" : ""}
          {clashes.length > 1 ? ` and of ${clashes.length - 1} more` : ""}. You can keep it anyway.
        </p>
      ) : null}
      <div className="tb-dialog__actions">
        <button type="button" className="tb-button" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="tb-button tb-button--primary" data-testid="rename-save">
          {saveLabel}
        </button>
      </div>
    </Dialog>
  );
}
