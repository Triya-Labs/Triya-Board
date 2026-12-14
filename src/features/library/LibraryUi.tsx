import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { LIBRARY_FILE_EXTENSION, LibraryFileError } from "@/core/library";
import { NAME_MAX_LENGTH } from "@/core/limits";
import type { CanvasApi } from "@/excalidraw";
import { ActionSheet } from "@/ui/ActionSheet";
import { Dialog } from "@/ui/Dialog";
import { showNotice } from "@/ui/noticeStore";
import { useThemeStore } from "@/ui/themeStore";
import type { LibraryController, LibraryPanelItem, LibraryState, LibraryStore } from "./controller";
import { createLibraryController } from "./controller";
import starterText from "./starter.excalidrawlib?raw";

/**
 * The library panel (LIB-1, LIB-2): "My library" and "Starter" in the canvas's sidebar. A tap
 * on an item places it in the middle of the view; its "…" button offers what can be done with
 * it. Everything works by touch: there is nothing to hover and nothing to shift-click.
 *
 * The panel lives while the sidebar shows it, and reads the library afresh each time it opens.
 * When Excalidraw adds to its library by itself (its "Add to library", or a library file dropped
 * on the canvas) the canvas opens the sidebar, so the panel is there to keep the new items.
 */

export interface LibraryPanelProps {
  readonly canvas: CanvasApi;
  readonly store: LibraryStore;
  readonly readOnly: boolean;
}

/** The item whose actions, or whose rename dialog, are open. */
interface OpenItem {
  readonly item: LibraryPanelItem;
  readonly renaming: boolean;
}

const IDLE: LibraryState = { status: "idle", mine: [], starter: [] };

function useLibraryState(controller: LibraryController | undefined): LibraryState {
  return useSyncExternalStore(
    (listener) => controller?.subscribe(listener) ?? (() => undefined),
    () => controller?.getState() ?? IDLE,
  );
}

/** The actions of one item, or its rename dialog, over the whole screen. */
function ItemDialog({
  open,
  controller,
  onChange,
}: {
  readonly open: OpenItem;
  readonly controller: LibraryController;
  readonly onChange: (open: OpenItem | undefined) => void;
}) {
  const close = () => onChange(undefined);
  const { item } = open;
  if (open.renaming) {
    return (
      <RenameDialog
        name={item.name}
        onSave={(name) => {
          close();
          void controller.rename(item.id, name);
        }}
        onCancel={close}
      />
    );
  }
  return (
    <ActionSheet
      heading={item.name}
      onClose={close}
      actions={
        item.starter
          ? [
              {
                id: "library-copy",
                label: "Copy to My library",
                onSelect: () => {
                  close();
                  void controller.copyToMine(item.id);
                },
              },
            ]
          : [
              {
                id: "library-rename",
                label: "Rename…",
                onSelect: () => onChange({ item, renaming: true }),
              },
              {
                id: "library-delete",
                label: "Delete",
                danger: true,
                onSelect: () => {
                  close();
                  void controller.remove(item.id);
                },
              },
            ]
      }
    />
  );
}

function RenameDialog({
  name,
  onSave,
  onCancel,
}: {
  readonly name: string;
  readonly onSave: (name: string) => void;
  readonly onCancel: () => void;
}) {
  const [value, setValue] = useState(name);
  return (
    <Dialog
      heading="Rename library item"
      testId="library-rename-dialog"
      onSubmit={() => onSave(value)}
      onCancel={onCancel}
    >
      <label className="tb-field">
        Name
        <input
          className="tb-dialog__input"
          data-testid="library-rename-input"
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
        <button
          type="submit"
          className="tb-button tb-button--primary"
          data-testid="library-rename-save"
        >
          Save
        </button>
      </div>
    </Dialog>
  );
}

/** Today as `YYYY-MM-DD` on this device, for the exported file's name. */
function today(): string {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

/** Hands a file to the browser as a download. Nothing leaves the device (PRV-1). */
function download(text: string, fileName: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

const plural = (count: number, one: string) => `${count} ${one}${count === 1 ? "" : "s"}`;

/**
 * Whether shapes are selected on the canvas: "Add selection" needs some (UI-13). One read of
 * the selection per canvas change, while the library is in the dock.
 */
function useHasSelection(canvas: CanvasApi): boolean {
  const subscribe = useCallback((listener: () => void) => canvas.onChange(listener), [canvas]);
  return useSyncExternalStore(subscribe, () => canvas.getSelectedElementIds().length > 0);
}

/** The library panel: the dock's Library tab (UI-13). */
export function LibraryPanel({ canvas, store, readOnly }: LibraryPanelProps) {
  const [controller, setController] = useState<LibraryController>();
  const state = useLibraryState(controller);
  const hasSelection = useHasSelection(canvas);
  const addHintId = useId();
  const picker = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<OpenItem>();

  useEffect(() => {
    const created = createLibraryController({ canvas, store, starterText, notify: showNotice });
    setController(created);
    void created.load();
    return () => created.dispose();
  }, [canvas, store]);

  if (!controller || state.status === "idle" || state.status === "loading") {
    return (
      <div className="tb-library" data-testid="library-panel" aria-busy="true">
        <p className="tb-library__note">Loading the library…</p>
      </div>
    );
  }
  if (state.status === "failed") {
    return (
      <div className="tb-library" data-testid="library-panel">
        <p className="tb-library__note" role="alert">
          The library could not be read.
        </p>
      </div>
    );
  }

  const run = (work: () => Promise<void>) => {
    setBusy(true);
    void work().finally(() => setBusy(false));
  };

  const exportLibrary = () =>
    run(async () => {
      try {
        const text = await controller.exportText();
        const fileName = `My library ${today()}${LIBRARY_FILE_EXTENSION}`;
        download(text, fileName);
        showNotice("info", `My library was exported as “${fileName}”.`);
      } catch (error) {
        console.error("The library could not be exported", error);
        showNotice("error", "The library could not be exported.");
      }
    });

  const importFile = (file: File) =>
    run(async () => {
      try {
        const { added, skipped } = await controller.importText(await file.text());
        showNotice(
          "info",
          added === 0
            ? `Nothing was added: My library has every item in “${file.name}”.`
            : `Added ${plural(added, "item")} to My library${skipped > 0 ? `; ${skipped} it had already were skipped` : ""}.`,
        );
      } catch (error) {
        if (error instanceof LibraryFileError) {
          showNotice("error", `“${file.name}” could not be imported. ${error.message}`);
        } else {
          console.error("The library file could not be imported", error);
          showNotice("error", `“${file.name}” could not be imported.`);
        }
      }
    });

  const mineEmpty = state.mine.length === 0;
  const mine = (
    <section className="tb-library__section" aria-label="My library" key="mine">
      <h3 className="tb-library__heading">My library</h3>
      {mineEmpty ? (
        <p className="tb-library__note" data-testid="library-mine-empty">
          Nothing here yet. Select shapes on the board and choose “Add selection” to keep them for
          every board.
        </p>
      ) : (
        <ItemGrid
          items={state.mine}
          section="mine"
          readOnly={readOnly}
          canvas={canvas}
          controller={controller}
          onMore={(item) => setOpen({ item, renaming: false })}
        />
      )}
    </section>
  );
  const starter = (
    <section className="tb-library__section" aria-label="Starter" key="starter">
      <h3 className="tb-library__heading">Starter</h3>
      <ItemGrid
        items={state.starter}
        section="starter"
        readOnly={readOnly}
        canvas={canvas}
        controller={controller}
        onMore={(item) => setOpen({ item, renaming: false })}
      />
    </section>
  );

  return (
    <div className="tb-library" data-testid="library-panel">
      <h2 className="tb-dock-heading" tabIndex={-1} data-dock-focus="">
        Library
      </h2>
      <div className="tb-library__actions">
        {readOnly ? null : (
          <button
            type="button"
            className={hasSelection ? "tb-button tb-button--primary" : "tb-button"}
            data-testid="library-add-selection"
            disabled={busy || !hasSelection}
            aria-describedby={hasSelection ? undefined : addHintId}
            onClick={() => run(() => controller.addSelection())}
          >
            Add selection
          </button>
        )}
        <button
          type="button"
          className="tb-button"
          data-testid="library-import"
          disabled={busy}
          onClick={() => picker.current?.click()}
        >
          Import…
        </button>
        <button
          type="button"
          className="tb-button"
          data-testid="library-export"
          disabled={busy || mineEmpty}
          onClick={exportLibrary}
        >
          Export…
        </button>
        <input
          ref={picker}
          type="file"
          accept={`${LIBRARY_FILE_EXTENSION},application/json,.json`}
          hidden
          data-testid="library-file-input"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) importFile(file);
          }}
        />
      </div>
      {readOnly || hasSelection ? null : (
        <p id={addHintId} className="tb-library__note" data-testid="library-add-hint">
          Select shapes on the board to add them to My library.
        </p>
      )}

      {/* Until something is kept, the starter items lead: they are what can be used now. */}
      {mineEmpty ? [starter, mine] : [mine, starter]}
      {open
        ? // Over the whole screen: the sidebar is too narrow, and may be moved by its animation.
          // Excalidraw closes its sidebar on a tap outside it, unless the tap lands in an element
          // marked `data-prevent-outside-click`; the dialog belongs to the panel.
          createPortal(
            <div data-prevent-outside-click>
              <ItemDialog open={open} controller={controller} onChange={setOpen} />
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}

function ItemGrid({
  items,
  section,
  readOnly,
  canvas,
  controller,
  onMore,
}: {
  readonly items: readonly LibraryPanelItem[];
  readonly section: "mine" | "starter";
  readonly readOnly: boolean;
  readonly canvas: CanvasApi;
  readonly controller: LibraryController;
  readonly onMore: (item: LibraryPanelItem) => void;
}) {
  return (
    <ul className="tb-library__grid" data-testid={`library-${section}`}>
      {items.map((item) => (
        <li
          key={item.id}
          className="tb-library__item"
          data-testid="library-item"
          data-name={item.name}
        >
          <button
            type="button"
            className="tb-library__place"
            data-testid="library-place"
            aria-label={`Place ${item.name} on the board`}
            disabled={readOnly}
            onClick={() => controller.place(item.id)}
          >
            <Preview item={item} canvas={canvas} />
            <span className="tb-library__name" title={item.name}>
              {item.name}
            </span>
          </button>
          {readOnly ? null : (
            <button
              type="button"
              className="tb-button tb-button--quiet tb-library__more"
              data-testid="library-more"
              aria-label={`More for ${item.name}`}
              onClick={() => onMore(item)}
            >
              …
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

/**
 * Pictures already drawn, by item, shapes and theme, so the panel opens again without drawing
 * them all again.
 */
const previews = new Map<string, string>();

function Preview({
  item,
  canvas,
}: {
  readonly item: LibraryPanelItem;
  readonly canvas: CanvasApi;
}) {
  const dark = useThemeStore((state) => state.theme) === "dark";
  const key = `${item.id}:${dark ? "dark" : "light"}:${JSON.stringify(item.elements).length}`;
  const [markup, setMarkup] = useState(() => previews.get(key) ?? "");

  useEffect(() => {
    const known = previews.get(key);
    if (known !== undefined) {
      setMarkup(known);
      return;
    }
    let cancelled = false;
    canvas.previewElements(item.elements).then(
      (svg) => {
        previews.set(key, svg);
        if (!cancelled) setMarkup(svg);
      },
      (error: unknown) => console.error("A library item could not be drawn", error),
    );
    return () => {
      cancelled = true;
    };
  }, [canvas, item.elements, key]);

  return (
    <span
      className="tb-library__preview"
      aria-hidden="true"
      // Excalidraw's own SVG of the item's shapes, made on this device from this library.
      // biome-ignore lint/security/noDangerouslySetInnerHtml: markup made by exportToSvg
      dangerouslySetInnerHTML={{ __html: markup }}
    />
  );
}
