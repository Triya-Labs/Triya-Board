import "./dock.css";
import { DefaultSidebar, Sidebar } from "@excalidraw/excalidraw";
import type { HTMLAttributes, ReactNode } from "react";
import type { IconName } from "@/ui/icons";
import { Icon } from "@/ui/icons";
import { pushLayer } from "@/ui/kit/layers";
import type { CanvasApi } from "./canvasApi";
import type { DockMode, DockTab, OpenSidebar } from "./dock";
import { DOCK_SIDEBAR, dockTabLabel, dockTabOf, sidebarTab } from "./dock";

/** What the editor puts in the dock (BoardCanvas `dock`). */
export interface DockContent {
  readonly library?: ReactNode;
  readonly sheets?: ReactNode;
  readonly revisions?: ReactNode;
  /** Shown under every tab: the backup status, which the dock covers on a tablet (STO-3). */
  readonly footer?: ReactNode;
  /** How many sheets the board has, for the tab's label: "Sheets (2)". */
  readonly sheetCount?: number;
  /** Kept open beside the canvas when the window is wide enough. */
  readonly pinned: boolean;
  readonly onPin: (pinned: boolean) => void;
  /** The tab the launcher opens: the one shown last. */
  readonly lastTab: DockTab;
  /** Called when the dock opens on a tab or changes tab. */
  readonly onTab: (tab: DockTab) => void;
}

const TAB_ICONS: Readonly<Record<DockTab, IconName>> = {
  library: "library",
  sheets: "sheets",
  revisions: "revision",
  search: "search",
};

const ORDER: readonly DockTab[] = ["library", "sheets", "revisions", "search"];

/**
 * Radix's tab panels unmount while hidden unless told to stay. Kept mounted, a tab keeps its
 * scroll, its filter and its selection when another is shown (UI-11); Excalidraw's own style
 * takes a hidden panel out of view and out of the tab order. Excalidraw's types leave the prop
 * out, hence the cast; `Sidebar.Tab` passes it on to Radix.
 */
const KEEP_MOUNTED = { forceMount: true } as unknown as HTMLAttributes<HTMLDivElement>;

function Waiting() {
  return <p className="triya-dock__waiting">Loading…</p>;
}

/**
 * The dock (UI-11): Excalidraw's own sidebar with Triya Board's tabs and Excalidraw's Find. Its
 * header, pin and close button are Excalidraw's; the tabs and their panels are the app's.
 */
export function Dock({ content }: { readonly content: DockContent | undefined }) {
  const panel = (tab: DockTab, body: ReactNode) => (
    <Sidebar.Tab
      tab={sidebarTab(tab)}
      className="triya-dock__panel"
      data-dock-panel={tab}
      {...KEEP_MOUNTED}
    >
      {body ?? <Waiting />}
    </Sidebar.Tab>
  );
  return (
    <>
      <DefaultSidebar
        className="triya-dock"
        docked={content?.pinned ?? false}
        onDock={(pinned) => content?.onPin(pinned)}
      >
        <DefaultSidebar.TabTriggers>
          {ORDER.map((tab) => (
            <Sidebar.TabTrigger
              key={tab}
              tab={sidebarTab(tab)}
              className="triya-dock__tab"
              data-testid={`dock-tab-${tab}`}
            >
              <Icon name={TAB_ICONS[tab]} />
              <span className="triya-dock__tab-label">
                {dockTabLabel(tab, tab === "sheets" ? content?.sheetCount : undefined)}
              </span>
            </Sidebar.TabTrigger>
          ))}
        </DefaultSidebar.TabTriggers>
        {panel("library", content?.library)}
        {panel("sheets", content?.sheets)}
        {panel("revisions", content?.revisions)}
        {content?.footer ? <div className="triya-dock__footer">{content.footer}</div> : null}
      </DefaultSidebar>
      <DefaultSidebar.Trigger
        tab={sidebarTab(content?.lastTab ?? "library")}
        icon={<Icon name={TAB_ICONS[content?.lastTab ?? "library"]} />}
        title={`Open ${dockTabLabel(content?.lastTab ?? "library")}`}
      >
        {dockTabLabel(content?.lastTab ?? "library")}
      </DefaultSidebar.Trigger>
    </>
  );
}

/** The element of the open dock, if any. */
const dockElement = (): HTMLElement | null =>
  document.querySelector<HTMLElement>(".excalidraw .sidebar.triya-dock");

/**
 * Moves the keyboard into a tab that was opened from outside the dock: to the element the tab
 * marks with `data-dock-focus` (its heading or first useful control), or the panel itself.
 */
function focusTab(tab: DockTab): void {
  const dock = dockElement();
  if (!dock) return;
  const panel = dock.querySelector<HTMLElement>(`[data-dock-panel="${tab}"]`);
  const target =
    panel?.querySelector<HTMLElement>("[data-dock-focus]") ??
    (tab === "search" ? dock.querySelector<HTMLElement>("input") : null) ??
    panel;
  target?.focus({ preventScroll: true });
}

export interface DockWatch {
  /**
   * Called on every canvas change. Two comparisons, unless the dock opened, closed or changed
   * tab, or the canvas changed width (which decides whether the dock fits beside it).
   */
  readonly changed: () => void;
  /** Looks again after the pin changed. */
  readonly refresh: () => void;
  readonly stop: () => void;
}

/**
 * Keeps the rest of the screen in step with the dock (UI-11, REDESIGN.md §5.4):
 *
 * - `--tb-dock-w` on the page follows the dock's real width while it is docked, so the
 *   annotation rail and the cue stay clear of it; 0 otherwise (D-060).
 * - Over the canvas, the dock is an overlay: Escape closes it, after any menu or dialog opened
 *   on top of it and before an annotation tool (the kit's layer stack). Docked, it stays.
 * - Opened from outside, the keyboard goes into the tab; closed, it returns to the control that
 *   opened it.
 * - The tab shown is reported, to be remembered.
 */
export function watchDock(
  canvas: CanvasApi,
  onTab: (tab: DockTab) => void,
  redirect: (open: OpenSidebar) => void,
): DockWatch {
  let lastOpen: OpenSidebar | null = null;
  let lastWidth = -1;
  let lastMode: DockMode = "closed";
  let opener: HTMLElement | null = null;
  let dropLayer: (() => void) | undefined;
  let frame = 0;
  let stopped = false;

  const setWidth = (mode: DockMode) => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      if (stopped) return;
      const width = mode === "docked" ? (dockElement()?.offsetWidth ?? 0) : 0;
      document.documentElement.style.setProperty("--tb-dock-w", `${width}px`);
    });
  };

  const sync = (open: OpenSidebar | null) => {
    if (open === lastOpen && canvas.dockMode() === lastMode) return;
    const mode = canvas.dockMode();
    const wasOpen = lastOpen?.name === DOCK_SIDEBAR;
    const isOpen = open?.name === DOCK_SIDEBAR;
    const tab = isOpen ? dockTabOf(open.tab) : undefined;
    if (isOpen && open && tab === undefined) {
      // Excalidraw's own library tab offers the online library (PRV-1): the dock's instead.
      redirect(open);
      return;
    }
    const tabChanged = tab !== undefined && tab !== dockTabOf(lastOpen?.tab);

    if (isOpen && !wasOpen) {
      const active = document.activeElement;
      opener =
        active instanceof HTMLElement &&
        active !== document.body &&
        !dockElement()?.contains(active)
          ? active
          : null;
    }
    if (tab && (tabChanged || !wasOpen)) {
      onTab(tab);
      // A tab opened from outside the dock takes the keyboard; a tab chosen in the dock's own
      // tab list keeps it there.
      requestAnimationFrame(() => {
        if (stopped || canvas.dockTab() !== tab) return;
        const active = document.activeElement;
        if (dockElement()?.contains(active)) return;
        // By now a menu that opened the dock has closed and given focus back to its button:
        // that is where focus returns when the dock closes.
        if (active instanceof HTMLElement && active !== document.body) opener = active;
        focusTab(tab);
      });
    }
    if (!isOpen && wasOpen) {
      const back = opener;
      opener = null;
      requestAnimationFrame(() => {
        const active = document.activeElement;
        const lost = !active || active === document.body || !active.isConnected;
        if (lost && back?.isConnected) back.focus({ preventScroll: true });
      });
    }

    if (mode !== lastMode) {
      dropLayer?.();
      dropLayer = undefined;
      if (mode === "overlay") {
        dropLayer = pushLayer({
          element: dockElement,
          onEscape: () => canvas.closeDock(),
          opener,
        });
      }
      setWidth(mode);
    }
    lastOpen = open;
    lastMode = mode;
  };

  return {
    changed() {
      if (stopped) return;
      const appState = canvas.getAppState();
      const open = appState.openSidebar ?? null;
      if (open !== lastOpen) sync(open);
      if (appState.width !== lastWidth) {
        lastWidth = appState.width;
        sync(open);
        if (lastMode === "docked") setWidth(lastMode);
      }
    },
    refresh() {
      if (!stopped) sync(canvas.getAppState().openSidebar ?? null);
    },
    stop() {
      stopped = true;
      cancelAnimationFrame(frame);
      dropLayer?.();
      document.documentElement.style.removeProperty("--tb-dock-w");
    },
  };
}
