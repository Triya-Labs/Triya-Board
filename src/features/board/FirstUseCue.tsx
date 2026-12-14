import { useEffect, useState } from "react";
import type { CanvasApi } from "@/excalidraw";
import { Icon } from "@/ui/icons";

export interface FirstUseCueProps {
  readonly canvas: CanvasApi;
  /** Whether the cue was dismissed on this device. Undefined while that is being read. */
  readonly dismissed: boolean | undefined;
  readonly onDismiss: () => void;
  /** Undefined until the sheet tools are loaded. */
  readonly onAddSheet: (() => void) | undefined;
  readonly onInsertPdf: (() => void) | undefined;
}

/**
 * Whether the cue has a place now: a blank board, the selection tool, and no dock over the
 * canvas. Beside the canvas, the dock leaves the cue room (it is centred in what is left).
 */
function wanted(canvas: CanvasApi): boolean {
  if (canvas.getElements().length > 0) return false;
  const appState = canvas.getAppState();
  // Any other tool shows Excalidraw's own hint in the same place.
  return appState.activeTool.type === "selection" && canvas.dockMode() !== "overlay";
}

/**
 * The first-use cue (UI-10): on a blank board, a line under the toolbar that says how to start,
 * with the two ways to bring a PDF into it. It goes for good on this board with its first
 * element, and on every board once it is dismissed (remembered on the device). It watches the
 * canvas only while it could be shown, which is while the board is blank.
 */
export function FirstUseCue({
  canvas,
  dismissed,
  onDismiss,
  onAddSheet,
  onInsertPdf,
}: FirstUseCueProps) {
  const [shown, setShown] = useState(false);
  const [drawnOn, setDrawnOn] = useState(false);

  useEffect(() => {
    if (dismissed !== false || drawnOn) {
      setShown(false);
      return;
    }
    const check = () => {
      if (canvas.getElements().length > 0) {
        setDrawnOn(true);
        return;
      }
      setShown(wanted(canvas));
    };
    check();
    return canvas.onChange(check);
  }, [canvas, dismissed, drawnOn]);

  if (!shown) return null;
  return (
    <div className="tb-first-use" role="note" data-testid="first-use-cue">
      <span className="tb-first-use__text">
        Start drawing anywhere. Add a sheet when you want a PDF.
      </span>
      <button
        type="button"
        className="tb-button"
        data-testid="cue-add-sheet"
        disabled={!onAddSheet}
        onClick={onAddSheet}
      >
        <Icon name="sheet" />
        Add sheet
      </button>
      <button
        type="button"
        className="tb-button"
        data-testid="cue-insert-pdf"
        disabled={!onInsertPdf}
        onClick={onInsertPdf}
      >
        <Icon name="insert-pdf" />
        Insert PDF
      </button>
      <button
        type="button"
        className="tb-icon-button"
        aria-label="Dismiss"
        title="Dismiss"
        data-testid="cue-dismiss"
        onClick={onDismiss}
      >
        <Icon name="close" />
      </button>
    </div>
  );
}
