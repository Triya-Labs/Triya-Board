import { useState } from "react";
import { NAME_MAX_LENGTH } from "@/core/limits";
import { Dialog } from "@/ui/Dialog";

export interface NameDialogProps {
  readonly heading: string;
  readonly label: string;
  readonly name: string;
  readonly saveLabel: string;
  readonly onSave: (name: string) => void;
  readonly onCancel: () => void;
}

/** Asks for one name: a new folder's, or a folder's new one. */
export function NameDialog({ heading, label, name, saveLabel, onSave, onCancel }: NameDialogProps) {
  const [value, setValue] = useState(name);
  return (
    <Dialog
      heading={heading}
      testId="name-dialog"
      onSubmit={() => onSave(value)}
      onCancel={onCancel}
    >
      <label className="tb-field">
        {label}
        <input
          className="tb-dialog__input"
          data-testid="name-input"
          data-autofocus
          value={value}
          maxLength={NAME_MAX_LENGTH}
          autoComplete="off"
          onChange={(event) => setValue(event.target.value)}
        />
      </label>
      <div className="tb-dialog__actions">
        <button type="button" className="tb-button" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="tb-button tb-button--primary" data-testid="name-save">
          {saveLabel}
        </button>
      </div>
    </Dialog>
  );
}
