import "./RenameDialog.css";
import type { FormEvent } from "react";
import { useEffect, useRef, useState } from "react";

export interface RenameDialogProps {
  readonly title: string;
  readonly onRename: (title: string) => void;
  readonly onCancel: () => void;
}

/** Asks for a board's title (DOC-1). Works by touch, pencil and keyboard. */
export function RenameDialog({ title, onRename, onCancel }: RenameDialogProps) {
  const [value, setValue] = useState(title);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, []);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    onRename(value);
  };

  return (
    <div className="tb-dialog-backdrop">
      <form
        className="tb-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="tb-rename-heading"
        data-testid="rename-dialog"
        onSubmit={submit}
        onKeyDown={(event) => {
          // Keep keys away from the canvas underneath, which listens on the whole page.
          event.stopPropagation();
          if (event.key === "Escape") onCancel();
        }}
      >
        <h2 id="tb-rename-heading">Rename board</h2>
        <input
          ref={input}
          className="tb-dialog__input"
          data-testid="rename-input"
          aria-label="Board title"
          value={value}
          maxLength={120}
          autoComplete="off"
          onChange={(event) => setValue(event.target.value)}
        />
        <div className="tb-dialog__actions">
          <button type="button" className="tb-button" onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" className="tb-button tb-button--primary" data-testid="rename-save">
            Rename
          </button>
        </div>
      </form>
    </div>
  );
}
