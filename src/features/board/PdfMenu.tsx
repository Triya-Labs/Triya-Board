import { useRef, useState } from "react";
import { Icon } from "@/ui/icons";
import { Menu } from "@/ui/kit/Menu";

export interface PdfMenuProps {
  readonly readOnly: boolean;
  /** Undefined until the revision tools are loaded. */
  readonly onDownloadDraft: (() => void) | undefined;
  readonly onIssue: (() => void) | undefined;
  /** Open the dock's Sheets and Revisions tabs (UI-11). */
  readonly onSheets: (() => void) | undefined;
  /** "Sheets (2)": the Sheets tab's name with the board's count (UI-12). */
  readonly sheetsLabel?: string;
  readonly onRevisions: (() => void) | undefined;
}

/**
 * The output menu (UI-6), at the top right before Excalidraw's sidebar button: everything that
 * makes a PDF of the board. Phase 20 adds the readiness rules; today each item does what the
 * canvas menu's item of the same name does.
 */
export function PdfMenu({
  readOnly,
  onDownloadDraft,
  onIssue,
  onSheets,
  sheetsLabel = "Sheets",
  onRevisions,
}: PdfMenuProps) {
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const ready = onDownloadDraft !== undefined && onSheets !== undefined;
  return (
    <>
      <button
        ref={button}
        type="button"
        className="tb-pdf-button"
        data-testid="pdf-menu"
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={!ready}
        onClick={() => setOpen((shown) => !shown)}
      >
        <Icon name="pdf" />
        <span>PDF</span>
      </button>
      {open ? (
        <Menu
          anchor={button}
          label="PDF"
          align="end"
          testId="pdf-menu-list"
          onClose={() => setOpen(false)}
          groups={[
            {
              items: [
                {
                  id: "pdf-download",
                  label: "Download draft PDF",
                  icon: "download",
                  disabled: !onDownloadDraft,
                  onSelect: () => onDownloadDraft?.(),
                },
                {
                  id: "pdf-issue",
                  label: "Issue revision…",
                  icon: "issue",
                  disabled: readOnly || !onIssue,
                  reason: readOnly ? "This window is read-only" : undefined,
                  onSelect: () => onIssue?.(),
                },
              ],
            },
            {
              items: [
                {
                  id: "pdf-sheets",
                  label: sheetsLabel,
                  icon: "sheets",
                  disabled: !onSheets,
                  onSelect: () => onSheets?.(),
                },
                {
                  id: "pdf-revisions",
                  label: "Revisions",
                  icon: "revision",
                  disabled: !onRevisions,
                  onSelect: () => onRevisions?.(),
                },
              ],
            },
          ]}
        />
      ) : null}
    </>
  );
}
