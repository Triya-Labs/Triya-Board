import "./EditorScreen.css";
import { useMemo } from "react";
import type { CanvasMenuItem } from "@/excalidraw";
import { BoardCanvas } from "@/excalidraw";
import { startup } from "@/ui/startupSignal";
import { useThemeStore } from "@/ui/themeStore";

/** The board editor: the canvas, full screen. The drawing lives in memory only until Phase 1. */
export function EditorScreen() {
  const theme = useThemeStore((state) => state.theme);
  const toggleTheme = useThemeStore((state) => state.toggle);

  const menuItems = useMemo<CanvasMenuItem[]>(
    () => [
      {
        id: "toggle-theme",
        label: theme === "dark" ? "Light mode" : "Dark mode",
        onSelect: toggleTheme,
      },
    ],
    [theme, toggleTheme],
  );

  return (
    <main className="tb-editor" data-testid="editor">
      <BoardCanvas
        theme={theme}
        menuItems={menuItems}
        onReady={startup.markSettled}
        loadingFallback={<div className="tb-editor__message">Loading canvas…</div>}
        errorFallback={
          <div className="tb-editor__message" role="alert">
            <p>The canvas could not be loaded. Check your connection, then reload.</p>
            <button
              type="button"
              className="tb-button tb-button--primary"
              onClick={() => window.location.reload()}
            >
              Reload
            </button>
          </div>
        }
      />
    </main>
  );
}
