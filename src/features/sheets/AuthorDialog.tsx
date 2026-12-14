import { useState } from "react";
import { AUTHOR_MAX_LENGTH } from "@/core/limits";
import { normaliseAuthor } from "@/core/strip";
import { Button } from "@/ui/kit/Button";
import { Dialog } from "@/ui/kit/Dialog";
import { authorLine } from "./labels";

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
 * it, and can be left out; later it is changed from the Sheets tab. The line is previewed as the
 * strip prints it (UI-12). The name is kept on this device only.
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
      </label>
      <p className="tb-author__preview" data-testid="author-preview">
        <span className="tb-author__preview-label">On every sheet</span>
        <span className="tb-author__preview-line">{authorLine(normaliseAuthor(value))}</span>
      </p>
      <p className="tb-dialog__hint">
        {first
          ? "Kept on this device only, for every board you draw here. You can skip this and add a name later from the Sheets tab."
          : "Kept on this device only, for every board you draw here. Leave it empty for no name."}
      </p>
      <div className="tb-dialog__actions">
        <Button data-testid="author-skip" onClick={onCancel}>
          {first ? "Skip" : "Cancel"}
        </Button>
        <Button type="submit" variant="primary" data-testid="author-save">
          Save
        </Button>
      </div>
    </Dialog>
  );
}
