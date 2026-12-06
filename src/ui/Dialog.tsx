import "./dialog.css";
import type { FormEvent, ReactNode } from "react";
import { useEffect, useId, useRef } from "react";

export interface DialogProps {
  readonly heading: string;
  /** Test id of the dialog. */
  readonly testId: string;
  /** Called when the form is submitted: the primary button, or Enter in a field. */
  readonly onSubmit: () => void;
  /** Called on Escape. */
  readonly onCancel: () => void;
  /** The fields, the text, and the buttons (in a `tb-dialog__actions` row). */
  readonly children: ReactNode;
  /** Takes the width of the window, for a dialog that shows a document. */
  readonly wide?: boolean;
}

/**
 * A modal dialog for Triya Board's own screens. It works by touch, pencil and keyboard: every
 * control is a full-size target, nothing depends on hover, and Enter and Escape do what they do
 * everywhere.
 *
 * The element marked `data-autofocus` gets the keyboard when the dialog opens; a text field is
 * selected, ready to be typed over.
 */
export function Dialog({ heading, testId, onSubmit, onCancel, children, wide }: DialogProps) {
  const headingId = useId();
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    const target =
      form.current?.querySelector<HTMLElement>("[data-autofocus]") ??
      form.current?.querySelector<HTMLElement>("button[type=submit]");
    target?.focus();
    if (target instanceof HTMLInputElement) target.select();
  }, []);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit();
  };

  return (
    <div className="tb-dialog-backdrop">
      <form
        ref={form}
        className={wide ? "tb-dialog tb-dialog--wide" : "tb-dialog"}
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        data-testid={testId}
        onSubmit={submit}
        onKeyDown={(event) => {
          // Keep keys away from the canvas underneath, which listens on the whole page.
          event.stopPropagation();
          if (event.key === "Escape") onCancel();
        }}
      >
        <h2 id={headingId}>{heading}</h2>
        {children}
      </form>
    </div>
  );
}
