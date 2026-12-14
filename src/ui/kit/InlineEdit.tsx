import "./kit.css";
import { useEffect, useId, useRef, useState } from "react";
import { Icon } from "@/ui/icons";
import { pushLayer } from "./layers";
import { checkName } from "./names";

/**
 * A name typed in place: a new folder, a renamed board (REDESIGN.md §6.2). Enter or ✓ keeps it,
 * Escape or × cancels; a finger has the two buttons. What is kept is trimmed, never empty, at
 * most 120 characters, without control characters (names.ts); otherwise the field says why.
 */
export function InlineEdit({
  value,
  label,
  onCommit,
  onCancel,
  validate,
  testId,
}: {
  /** The name to start from. */
  readonly value: string;
  /** What the field is for, for screen readers: "Folder name". */
  readonly label: string;
  readonly onCommit: (name: string) => void;
  readonly onCancel: () => void;
  /** A further check of the caller's, after the name rules: why the name cannot be kept, or null. */
  readonly validate?: (name: string) => string | null;
  readonly testId?: string;
}) {
  const [text, setText] = useState(value);
  const [problem, setProblem] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const problemId = useId();
  const cancel = useRef(onCancel);
  cancel.current = onCancel;

  useEffect(() => {
    input.current?.focus();
    input.current?.select();
    // While editing, Escape cancels the edit and nothing else (not the dialog around it).
    return pushLayer({
      element: () => input.current,
      onEscape: () => cancel.current(),
      opener: null,
    });
  }, []);

  const commit = () => {
    const checked = checkName(text);
    if (!checked.ok) {
      setProblem(checked.reason);
      return;
    }
    const refused = validate?.(checked.name) ?? null;
    if (refused !== null) setProblem(refused);
    else onCommit(checked.name);
  };

  return (
    <span className="tb-inline-edit" data-testid={testId}>
      <input
        ref={input}
        className="tb-inline-edit__input"
        aria-label={label}
        aria-invalid={problem !== null}
        aria-describedby={problem ? problemId : undefined}
        data-testid="inline-edit-input"
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          setProblem(null);
        }}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === "Enter") {
            event.preventDefault();
            commit();
          }
        }}
      />
      <button
        type="button"
        className="tb-icon-button"
        aria-label="Keep"
        data-testid="inline-edit-keep"
        onClick={commit}
      >
        <Icon name="check" />
      </button>
      <button
        type="button"
        className="tb-icon-button"
        aria-label="Cancel"
        data-testid="inline-edit-cancel"
        onClick={onCancel}
      >
        <Icon name="close" />
      </button>
      {problem ? (
        <span
          id={problemId}
          className="tb-inline-edit__problem"
          role="alert"
          data-testid="inline-edit-problem"
        >
          {problem}
        </span>
      ) : null}
    </span>
  );
}
