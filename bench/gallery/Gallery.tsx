import "./gallery.css";
import type { ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import { ICON_NAMES, Icon } from "@/ui/icons";
import {
  Button,
  Chip,
  Dialog,
  EmptyState,
  IconButton,
  InlineEdit,
  Island,
  Menu,
  Popover,
  RadioGroup,
  Segmented,
  Skeleton,
  Switch,
  showNotice,
  Tabs,
  Tooltip,
  tabPanelProps,
} from "@/ui/kit";
import { Notices } from "@/ui/Notices";
import { BoardPictures } from "./BoardPictures";

type Theme = "light" | "dark";

function initialTheme(): Theme {
  const asked = new URLSearchParams(window.location.search).get("theme");
  if (asked === "dark" || asked === "light") return asked;
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

function Section({
  title,
  id,
  children,
}: {
  readonly title: string;
  readonly id: string;
  readonly children: ReactNode;
}) {
  return (
    <section
      className="gallery__section"
      aria-labelledby={`${id}-title`}
      data-testid={`gallery-${id}`}
    >
      <h2 id={`${id}-title`}>{title}</h2>
      <div className="gallery__row">{children}</div>
    </section>
  );
}

const SWATCHES = [
  "bg",
  "surface",
  "island-bg",
  "text",
  "text-muted",
  "border",
  "border-strong",
  "accent",
  "selected-bg",
  "selected-fg",
  "ok",
  "attention",
  "danger",
];

export function Gallery() {
  const [theme, setTheme] = useState<Theme>(initialTheme);
  const [style, setStyle] = useState<"clean" | "hand">("clean");
  const [paper, setPaper] = useState<"A4" | "A3" | "A2" | "A1">("A3");
  const [orientation, setOrientation] = useState<"landscape" | "portrait">("landscape");
  const [grid, setGrid] = useState(true);
  const [snap, setSnap] = useState(false);
  const [tab, setTab] = useState<"library" | "sheets" | "revisions">("sheets");
  const [rail, setRail] = useState<string | null>("dimension");
  const [menuOpen, setMenuOpen] = useState(false);
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [dialog, setDialog] = useState<"details" | "move" | null>(null);
  const [editing, setEditing] = useState(false);
  const [folderName, setFolderName] = useState("Drawings");
  const menuButton = useRef<HTMLButtonElement>(null);
  const statusButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  return (
    <main className="gallery" data-testid="gallery">
      <header className="gallery__header">
        <h1>Triya Board components</h1>
        <Segmented
          label="Theme"
          hideLabel
          testId="gallery-theme"
          value={theme}
          onChange={setTheme}
          options={[
            { value: "light", label: "Light", icon: "theme-light" },
            { value: "dark", label: "Dark", icon: "theme-dark" },
          ]}
        />
      </header>

      <Section title="Buttons" id="buttons">
        <Button variant="primary" icon="pdf">
          Download draft PDF
        </Button>
        <Button icon="sheet">Add sheet</Button>
        <Button variant="quiet">Cancel</Button>
        <Button variant="danger" icon="trash">
          Move to Trash
        </Button>
        <Button variant="primary" disabled>
          Issue revision…
        </Button>
      </Section>

      <Section title="Icon buttons, tooltips and an island" id="islands">
        <Island aria-label="Annotation tools" orientation="vertical">
          {(
            [
              ["dimension", "Dimension", "renumber", "Shift+D"],
              ["leader", "Leader", "rename", "Shift+L"],
              ["cloud", "Revision cloud", "style-hand-drawn", "Shift+C"],
              ["balloon", "Balloon", "info", "Shift+B"],
            ] as const
          ).map(([id, label, icon, shortcut]) => (
            <Tooltip key={id} text={label} shortcut={shortcut}>
              <IconButton
                icon={icon}
                label={label}
                pressed={rail === id}
                onClick={() => setRail(rail === id ? null : id)}
              />
            </Tooltip>
          ))}
        </Island>
        <Island aria-label="View">
          <Tooltip text="Grid">
            <IconButton icon="grid" label="Grid" pressed={grid} onClick={() => setGrid(!grid)} />
          </Tooltip>
          <Tooltip text="Snap to objects">
            <IconButton
              icon="snap"
              label="Snap to objects"
              pressed={snap}
              onClick={() => setSnap(!snap)}
            />
          </Tooltip>
          <Tooltip text="Help" shortcut="?">
            <IconButton icon="help" label="Help" />
          </Tooltip>
        </Island>
        <Island aria-label="Document">
          <IconButton icon="home" label="Home" />
          <span className="gallery__doc">
            <strong>SP-001</strong> Site plan
          </span>
          <Chip tone="attention">Draft · since Rev A</Chip>
        </Island>
      </Section>

      <Section title="Chips" id="chips">
        <Chip>A3 · L</Chip>
        <Chip tone="accent">Rev B</Chip>
        <Chip tone="ok">Saved</Chip>
        <Chip tone="attention">Draft</Chip>
        <Chip tone="danger">Could not save</Chip>
      </Section>

      <Section title="Choices: segmented, radio list, switches" id="choices">
        <Segmented
          label="Style"
          value={style}
          onChange={setStyle}
          options={[
            { value: "clean", label: "Clean", icon: "style-clean" },
            { value: "hand", label: "Hand-drawn", icon: "style-hand-drawn" },
          ]}
        />
        <Segmented
          label="Orientation"
          value={orientation}
          onChange={setOrientation}
          options={[
            { value: "landscape", label: "Landscape" },
            { value: "portrait", label: "Portrait" },
          ]}
        />
        <RadioGroup
          label="Paper"
          look="list"
          value={paper}
          onChange={setPaper}
          options={[
            { value: "A4", label: "A4", detail: "297 × 210 mm" },
            { value: "A3", label: "A3", detail: "420 × 297 mm" },
            { value: "A2", label: "A2", detail: "594 × 420 mm" },
            { value: "A1", label: "A1", detail: "841 × 594 mm", disabled: true },
          ]}
        />
        <div className="gallery__stack">
          <Switch label="Grid" checked={grid} onChange={setGrid} />
          <Switch label="Snap to objects" checked={snap} onChange={setSnap} />
          <Switch label="Mirror paused" checked={false} onChange={() => undefined} disabled />
        </div>
      </Section>

      <Section title="Tabs" id="tabs">
        <div className="gallery__dock">
          <Tabs
            label="Panels"
            idPrefix="gallery-dock"
            value={tab}
            onChange={setTab}
            tabs={[
              { id: "library", label: "Library", icon: "board" },
              { id: "sheets", label: "Sheets", icon: "sheets", count: 2 },
              { id: "revisions", label: "Revisions", icon: "revision" },
            ]}
          />
          <div {...tabPanelProps("gallery-dock", tab)} className="gallery__panel">
            {tab === "sheets" ? (
              <Skeleton variant="lines" lines={3} />
            ) : (
              <EmptyState
                icon={tab === "library" ? "board" : "revision"}
                title={tab === "library" ? "My library is empty" : "No revisions yet"}
              >
                {tab === "library"
                  ? "Select shapes on the canvas, then add them here."
                  : "Issue a revision to freeze this board as Rev A."}
              </EmptyState>
            )}
          </div>
        </div>
      </Section>

      <Section title="Menu and popover" id="menus">
        <button
          ref={menuButton}
          type="button"
          className="tb-icon-button"
          aria-label="Main menu"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          data-testid="gallery-menu-button"
          onClick={() => setMenuOpen(!menuOpen)}
        >
          <Icon name="list-view" />
        </button>
        {menuOpen ? (
          <Menu
            anchor={menuButton}
            label="Main menu"
            testId="gallery-menu"
            onClose={() => setMenuOpen(false)}
            groups={[
              {
                label: "Board",
                items: [
                  {
                    id: "details",
                    label: "Title and number…",
                    icon: "rename",
                    onSelect: () => setDialog("details"),
                  },
                  {
                    id: "duplicate",
                    label: "Duplicate board",
                    icon: "duplicate",
                    onSelect: () => undefined,
                  },
                  {
                    id: "move",
                    label: "Move to…",
                    icon: "move",
                    onSelect: () => setDialog("move"),
                  },
                ],
              },
              {
                label: "Insert",
                items: [
                  {
                    id: "insert",
                    label: "Insert PDF…",
                    icon: "insert-pdf",
                    shortcut: "Ctrl+Shift+I",
                    onSelect: () => undefined,
                  },
                ],
              },
              {
                label: "Output",
                items: [
                  {
                    id: "draft",
                    label: "Download draft PDF",
                    icon: "download",
                    onSelect: () => undefined,
                  },
                  {
                    id: "issue",
                    label: "Issue revision…",
                    icon: "issue",
                    disabled: true,
                    reason: "Draw something or insert a PDF first.",
                    onSelect: () => undefined,
                  },
                ],
              },
              {
                items: [
                  {
                    id: "trash",
                    label: "Move to Trash",
                    icon: "trash",
                    danger: true,
                    onSelect: () => undefined,
                  },
                ],
              },
            ]}
          />
        ) : null}
        <button
          ref={statusButton}
          type="button"
          className="tb-button tb-button--quiet"
          aria-expanded={popoverOpen}
          data-testid="gallery-status-button"
          onClick={() => setPopoverOpen(!popoverOpen)}
        >
          <Chip tone="ok">Saved</Chip>
        </button>
        {popoverOpen ? (
          <Popover
            anchor={statusButton}
            label="Save and backup"
            testId="gallery-popover"
            onClose={() => setPopoverOpen(false)}
          >
            <div className="gallery__popover">
              <p>
                <strong>Saved in this browser</strong>
              </p>
              <p className="gallery__muted">
                Last backup 3 days ago. The folder mirror is up to date.
              </p>
              <Button icon="backup">Backup and storage…</Button>
            </div>
          </Popover>
        ) : null}
      </Section>

      <Section title="Toasts" id="toasts">
        <Button
          data-testid="gallery-toast-info"
          onClick={() =>
            showNotice("info", "“Site plan” was moved to Drawings.", {
              action: { label: "Undo", run: () => undefined },
            })
          }
        >
          Show a toast with Undo
        </Button>
        <Button
          data-testid="gallery-toast-error"
          onClick={() =>
            showNotice("error", "The export did not finish. Nothing was written. Try again.")
          }
        >
          Show an error toast
        </Button>
      </Section>

      <Section title="Dialogs" id="dialogs">
        <Button data-testid="gallery-open-details" onClick={() => setDialog("details")}>
          Title and number…
        </Button>
        <Button data-testid="gallery-open-move" onClick={() => setDialog("move")}>
          Move with nowhere to go…
        </Button>
      </Section>

      <Section title="Inline edit and empty state" id="inline">
        {editing ? (
          <InlineEdit
            value={folderName}
            label="Folder name"
            onCommit={(name) => {
              setFolderName(name);
              setEditing(false);
            }}
            onCancel={() => setEditing(false)}
          />
        ) : (
          <Button icon="folder" onClick={() => setEditing(true)}>
            {folderName}
          </Button>
        )}
        <EmptyState
          icon="board"
          title="No boards here yet"
          actions={
            <>
              <Button variant="primary" icon="new-board">
                New board
              </Button>
              <Button icon="insert-pdf">Insert PDF…</Button>
            </>
          }
        >
          Start drawing anywhere. Add a sheet when you want a PDF.
        </EmptyState>
      </Section>

      <Section title="Board pictures" id="pictures">
        <BoardPictures />
      </Section>

      <Section title="Type scale" id="type">
        <div className="gallery__stack">
          <span className="gallery__type-xl">Home title 24/32</span>
          <span className="gallery__type-lg">Dialog title 18/24</span>
          <span className="gallery__type-sm">Controls and body 14/20</span>
          <span className="gallery__type-xs">Metadata 12/16 · Rev A · 14 Dec 2026</span>
        </div>
      </Section>

      <Section title="Colours" id="colours">
        {SWATCHES.map((name) => (
          <span key={name} className="gallery__swatch">
            <span className="gallery__swatch-color" style={{ background: `var(--tb-${name})` }} />
            <code>--tb-{name}</code>
          </span>
        ))}
      </Section>

      <Section title={`Icons (${ICON_NAMES.length})`} id="icons">
        <div className="gallery__icons">
          {ICON_NAMES.map((name) => (
            <span key={name} className="gallery__icon" data-icon-name={name}>
              <Icon name={name} />
              <span>{name}</span>
            </span>
          ))}
        </div>
      </Section>

      {dialog === "details" ? (
        <Dialog
          heading="Title and number"
          testId="gallery-dialog"
          onSubmit={() => setDialog(null)}
          onCancel={() => setDialog(null)}
        >
          <label className="tb-field">
            Number
            <input className="tb-dialog__input" defaultValue="SP-001" data-autofocus />
          </label>
          <label className="tb-field">
            Title
            <input className="tb-dialog__input" defaultValue="Site plan, north wing" />
          </label>
          <p className="tb-dialog__hint">The number is printed on every sheet's title strip.</p>
          <div className="tb-dialog__actions">
            <button
              type="button"
              className="tb-button tb-button--quiet"
              onClick={() => setDialog(null)}
            >
              Cancel
            </button>
            <button type="submit" className="tb-button tb-button--primary">
              Save
            </button>
          </div>
        </Dialog>
      ) : null}
      {dialog === "move" ? (
        <Dialog
          heading="Move “Site plan” to…"
          testId="gallery-move-dialog"
          onSubmit={() => undefined}
          onCancel={() => setDialog(null)}
        >
          <p className="tb-dialog__warning">
            There is nowhere else to move it. Make a folder or a project first.
          </p>
          <div className="tb-dialog__actions">
            <button type="submit" className="tb-button tb-button--primary" disabled>
              Move here
            </button>
          </div>
        </Dialog>
      ) : null}
      <Notices />
    </main>
  );
}
