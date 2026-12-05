import { useState } from "react";
import { AUTHOR_MAX_LENGTH } from "@/core/limits";
import { Dialog } from "@/ui/Dialog";

export interface AuthorDialogProps {
  /** The name on record, for changing it. */
  readonly name: string | null;
  /** True the one time the app asks by itself: leaving the dialog then means "no name". */
  readonly first: boolean;
  /** Called with the typed name; a blank one means "no author on the strip". */
  readonly onSave: (name: string | null) => void;
  /** Called on Escape and by the button that leaves things as they are. */
  readonly onCancel: () => void;
}

/**
 * Asks for the author's name (TTL-3). It is asked once, the first time a title strip would show
 * it, and can be left out; later it is changed from the sheet list. The name is kept on this
 * device only.
 */
export function AuthorDialog({ name, first, onSave, onCancel }: AuthorDialogProps) {
  const [value, setValue] = useState(name ?? "");
  return (
    <Dialog
      heading={first ? "Your name for the title strip" : "Name on the title strip"}
      testId="author-dialog"
      onSubmit={() => onSave(value)}
      onCancel={onCancel}
    >
      <label className="tb-field">
        Drawn by (optional)
        <input
          className="tb-dialog__input"
          data-testid="author-name"
          data-autofocus
          value={value}
          maxLength={AUTHOR_MAX_LENGTH}
          autoComplete="off"
          autoCapitalize="words"
          onChange={(event) => setValue(event.target.value)}
        />
        <span className="tb-dialog__hint">
          {first
            ? "Shown as “Drawn by” on the title strip of every sheet. It stays on this device. You can skip this and add a name later from the sheet list."
            : "Shown as “Drawn by” on the title strip of every sheet. It stays on this device. Leave it empty for no name."}
        </span>
      </label>
      <div className="tb-dialog__actions">
        <button type="button" className="tb-button" data-testid="author-skip" onClick={onCancel}>
          {first ? "Skip" : "Cancel"}
        </button>
        <button type="submit" className="tb-button tb-button--primary" data-testid="author-save">
          Save
        </button>
      </div>
    </Dialog>
  );
}
