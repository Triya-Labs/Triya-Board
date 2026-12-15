import { useEffect, useRef, useState } from "react";
import type { ThemeChoice } from "@/core/theme";
import { openAbout } from "@/ui/appEvents";
import { feedbackHref, openFeedback } from "@/ui/feedback";
import { openHelp } from "@/ui/help";
import type { IconName } from "@/ui/icons";
import { Icon } from "@/ui/icons";
import { install } from "@/ui/install";
import type { MenuItem } from "@/ui/kit/Menu";
import { Menu } from "@/ui/kit/Menu";
import { Tooltip } from "@/ui/kit/Tooltip";

export interface HomeHeaderProps {
  readonly query: string;
  readonly onQuery: (query: string) => void;
  readonly onOpenFile: () => void;
  readonly onQuickSketch: () => void;
  readonly canInstall: boolean;
  readonly themeChoice: ThemeChoice;
  readonly onChooseTheme: (choice: ThemeChoice) => void;
  /** Below the drawer width (an upright iPad) the left pane opens from here. */
  readonly drawerOpen: boolean;
  readonly onToggleDrawer: () => void;
}

const THEMES: readonly {
  readonly choice: ThemeChoice;
  readonly name: string;
  readonly icon: IconName;
}[] = [
  { choice: "light", name: "Light", icon: "theme-light" },
  { choice: "dark", name: "Dark", icon: "theme-dark" },
  { choice: "system", name: "System", icon: "theme-system" },
];

const isMac = () => /Mac|iPhone|iPad/.test(navigator.platform);

/**
 * Home's header, one row from 1024 px (UI-18): the brand, one search over every board, Open
 * file, and the primary Quick sketch. The theme, help (HELP-2), About, Install and Report bugs
 * are in the "…" menu; the Trash and the backup status live in the left pane.
 */
export function HomeHeader({
  query,
  onQuery,
  onOpenFile,
  onQuickSketch,
  canInstall,
  themeChoice: choice,
  onChooseTheme: choose,
  drawerOpen,
  onToggleDrawer,
}: HomeHeaderProps) {
  const search = useRef<HTMLInputElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const feedback = feedbackHref();
  const searchKey = isMac() ? "⌘K" : "Ctrl+K";

  // Ctrl+K (⌘K on a Mac) puts the keyboard in the search box, wherever it is on Home.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "k" || !(event.ctrlKey || event.metaKey)) return;
      if (event.altKey || event.shiftKey) return;
      event.preventDefault();
      search.current?.focus();
      search.current?.select();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const searching = query !== "";

  const menuGroups = () => {
    const more: MenuItem[] = [
      { id: "help", label: "Triya Board help", icon: "help", onSelect: () => openHelp() },
      { id: "about", label: "About Triya Board", icon: "about", onSelect: openAbout },
    ];
    if (canInstall) {
      more.push({
        id: "install",
        label: "Install app",
        icon: "download",
        onSelect: () => void install(),
      });
    }
    if (feedback !== null) {
      more.push({
        id: "feedback",
        label: "Report bugs",
        icon: "feedback",
        onSelect: () => openFeedback(feedback),
      });
    }
    return [
      {
        label: "Theme",
        items: THEMES.map((theme) => ({
          id: `theme-${theme.choice}`,
          label: theme.name,
          // The choice in use is ticked, as the order in the Explorer's sort menu is.
          icon: theme.choice === choice ? ("check" as const) : theme.icon,
          onSelect: () => choose(theme.choice),
        })),
      },
      { items: more },
    ];
  };

  return (
    <header className="tb-home__header" data-testid="home-header">
      <span className="tb-home__drawer-toggle">
        <Tooltip text={drawerOpen ? "Hide projects" : "Show projects"}>
          <button
            type="button"
            className="tb-icon-button"
            data-testid="home-nav-toggle"
            aria-label="Projects and folders"
            aria-expanded={drawerOpen}
            aria-controls="tb-home-nav"
            onClick={onToggleDrawer}
          >
            <Icon name="explorer" />
          </button>
        </Tooltip>
      </span>
      <h1 className="tb-home__brand">
        <img className="tb-home__mark" src="/icons/icon.svg" alt="" width="28" height="28" />
        <span>Triya Board</span>
      </h1>

      <search className="tb-home__search">
        <Icon name="search" />
        <input
          ref={search}
          type="search"
          className="tb-home__search-input"
          data-testid="search-input"
          aria-label="Search boards"
          aria-keyshortcuts="Control+K Meta+K"
          placeholder="Search boards, numbers or drawing text"
          autoComplete="off"
          value={query}
          onChange={(event) => onQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape" && query !== "") {
              event.preventDefault();
              event.stopPropagation();
              onQuery("");
            }
          }}
        />
        {searching ? (
          <button
            type="button"
            className="tb-button tb-button--quiet tb-home__search-clear"
            data-testid="search-clear"
            onClick={() => {
              onQuery("");
              search.current?.focus();
            }}
          >
            Clear
          </button>
        ) : (
          <kbd className="tb-home__shortcut tb-home__search-key">{searchKey}</kbd>
        )}
      </search>

      <span className="tb-home__actions">
        <button type="button" className="tb-button" data-testid="open-file" onClick={onOpenFile}>
          <Icon name="import" />
          <span className="tb-home__open-text">Open file…</span>
        </button>
        <button
          type="button"
          className="tb-button tb-button--primary tb-home__quick"
          data-testid="quick-sketch"
          aria-keyshortcuts="Alt+N"
          onClick={onQuickSketch}
        >
          <Icon name="new-board" />
          Quick sketch
          <kbd className="tb-home__shortcut">Alt+N</kbd>
        </button>
        <Tooltip text="Theme, help and more">
          <button
            ref={menuButton}
            type="button"
            className="tb-icon-button"
            data-testid="home-menu"
            aria-label="More"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen(true)}
          >
            <Icon name="more" />
          </button>
        </Tooltip>
      </span>

      {menuOpen ? (
        <Menu
          anchor={menuButton}
          label="More"
          align="end"
          testId="home-menu-list"
          groups={menuGroups()}
          onClose={() => setMenuOpen(false)}
        />
      ) : null}
    </header>
  );
}
