import { useRef, useState } from "react";
import type { OutputReadiness } from "@/core/readiness";
import { Icon } from "@/ui/icons";
import type { MenuGroup } from "@/ui/kit/Menu";
import { Menu } from "@/ui/kit/Menu";

export interface PdfMenuProps {
  readonly readOnly: boolean;
  /** What the board is ready for (UI-15). Undefined until the board has been measured. */
  readonly readiness: OutputReadiness | undefined;
  /** The latest revision's label, said beside "Download issued PDF". */
  readonly latestLabel: string | null;
  /** Called as the menu opens: the board is measured then, never while drawing. */
  readonly onOpen: (() => void) | undefined;
  /** Undefined until the revision tools are loaded. */
  readonly onDownloadDraft: (() => void) | undefined;
  readonly onIssue: (() => void) | undefined;
  /** The remedies the readiness check offers. */
  readonly onInsertPdf: (() => void) | undefined;
  readonly onEmptyTrash: (() => void) | undefined;
  /** Open the dock's Sheets and Revisions tabs (UI-11). */
  readonly onSheets: (() => void) | undefined;
  /** "Sheets (2)": the Sheets tab's name with the board's count (UI-12). */
  readonly sheetsLabel?: string;
  readonly onRevisions: (() => void) | undefined;
}

/**
 * The output menu (UI-6, UI-15), at the top right before Excalidraw's sidebar button:
 * everything that makes a PDF of the board. One readiness check decides what it offers: on an
 * empty board both actions are off with the reason and Insert PDF; at critical storage issuing
 * is paused with Empty Trash; with nothing changed since the latest revision the download is
 * that revision's PDF.
 */
export function PdfMenu({
  readOnly,
  readiness,
  latestLabel,
  onOpen,
  onDownloadDraft,
  onIssue,
  onInsertPdf,
  onEmptyTrash,
  onSheets,
  sheetsLabel = "Sheets",
  onRevisions,
}: PdfMenuProps) {
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const ready = onDownloadDraft !== undefined && onSheets !== undefined;

  const download = readiness?.download;
  const issue = readiness?.issue;
  const groups: MenuGroup[] = [
    {
      items: [
        {
          id: "pdf-download",
          label:
            download?.kind === "issued" && latestLabel !== null
              ? `${download.label} (Rev ${latestLabel})`
              : (download?.label ?? "Download draft PDF"),
          icon: "download",
          disabled: !onDownloadDraft || download?.enabled === false,
          reason: download?.reason ?? undefined,
          onSelect: () => onDownloadDraft?.(),
        },
        {
          id: "pdf-issue",
          label: "Issue revision…",
          icon: "issue",
          disabled: readOnly || !onIssue || issue?.enabled === false,
          reason: readOnly ? "This window is read-only" : (issue?.reason ?? undefined),
          onSelect: () => onIssue?.(),
        },
      ],
    },
  ];
  if (readiness?.remedy === "insert-pdf" && onInsertPdf) {
    groups.push({
      items: [
        { id: "pdf-insert-pdf", label: "Insert PDF…", icon: "insert-pdf", onSelect: onInsertPdf },
      ],
    });
  }
  if (readiness?.remedy === "empty-trash" && onEmptyTrash) {
    groups.push({
      items: [
        { id: "pdf-empty-trash", label: "Empty Trash…", icon: "trash", onSelect: onEmptyTrash },
      ],
    });
  }
  groups.push({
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
  });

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
        onClick={() => {
          if (!open) onOpen?.();
          setOpen((shown) => !shown);
        }}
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
          groups={groups}
        />
      ) : null}
    </>
  );
}
