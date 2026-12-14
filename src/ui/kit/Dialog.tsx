import "./dialog.css";
import type { FormEvent, ReactNode } from "react";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { CloseIcon } from "@/ui/icons";
import { focusables, initialFocusTarget, wrapTarget } from "./focus";
import { openerFor, pushLayer, restoreFocus } from "./layers";

export interface DialogProps {
  /** The title: shown in the header and the dialog's accessible name. */
  readonly heading: string;
  /** Test id of the dialog. */
  readonly testId: string;
  /** Called when the form is submitted: the primary button, or Enter in a field. */
  readonly onSubmit: () => void;
  /** Called on Escape and on the × in the header. */
  readonly onCancel: () => void;
  /** The fields, the text, and the buttons (in a `tb-dialog__actions` row, the footer). */
  readonly children: ReactNode;
  /** Takes the width of the window, for a dialog that shows a document. */
  readonly wide?: boolean;
}

/**
 * The one dialog layout (UI-14, REDESIGN.md §5.4): a header with the title and a × button, a
 * body that scrolls, and a footer row (`tb-dialog__actions`) with secondary actions on the left
 * and the primary action on the right. The dialog is as wide as its footer needs, so the
 * footer stays on one row wherever the window allows it.
 *
 * Focus moves in when it opens (the `data-autofocus` element, else the primary button, else the
 * first control, else the title), Tab stays inside, and focus goes back to the control that
 * opened it. Escape closes it wherever the keyboard is (layers.ts). Every control is a
 * full-size target and nothing depends on hover.
 */
export function Dialog({ heading, testId, onSubmit, onCancel, children, wide }: DialogProps) {
  const headingId = useId();
  const form = useRef<HTMLFormElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  // Read once, while rendering for the first time: by the time effects run, focus may be gone.
  const [opener] = useState(() => openerFor(document.activeElement));
  const cancel = useRef(onCancel);
  cancel.current = onCancel;

  useLayoutEffect(() => {
    const root = form.current;
    if (!root) return;
    const target = initialFocusTarget(root, { heading: title.current, skip: close.current });
    target?.focus({ preventScroll: true });
    if (target instanceof HTMLInputElement) target.select();
  }, []);

  // A layout effect, so Escape works from the first frame the dialog is on screen.
  useLayoutEffect(
    () =>
      pushLayer({
        element: () => form.current,
        onEscape: () => cancel.current(),
        opener: opener.opener,
      }),
    [opener],
  );
  // The keyboard goes back once the dialog has left the page (a passive effect's clean-up).
  useEffect(() => () => restoreFocus(opener), [opener]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit();
  };

  return (
    // Excalidraw closes its sidebar (the dock) on a tap outside it; a dialog opened from the dock
    // belongs to it, so a tap in a dialog does not count (UI-11).
    <div className="tb-dialog-backdrop" data-prevent-outside-click>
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
          if (event.key === "Tab" && form.current) {
            const next = wrapTarget(
              focusables(form.current),
              document.activeElement,
              event.shiftKey,
            );
            if (next) {
              event.preventDefault();
              next.focus();
            }
          }
        }}
      >
        <div className="tb-dialog__header">
          <h2 id={headingId} ref={title} tabIndex={-1} className="tb-dialog__title">
            {heading}
          </h2>
          <button
            ref={close}
            type="button"
            className="tb-icon-button tb-dialog__close"
            aria-label="Close dialog"
            data-testid="dialog-close"
            onClick={() => onCancel()}
          >
            <CloseIcon />
          </button>
        </div>
        {children}
      </form>
    </div>
  );
}
