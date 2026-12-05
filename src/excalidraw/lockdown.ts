import type { ExcalidrawProps } from "@excalidraw/excalidraw/types";

/**
 * The privacy lockdown (PRV-1, ARCHITECTURE §4.3). Every path by which the stock library could
 * reach the network, or offer a feature the PRD removes, is closed here or in `lockdown.css`.
 * `tests/e2e/lockdown.spec.ts` proves each closure from the UI.
 *
 * This is a plain object of props, kept apart from the component so a unit test can pin it.
 */
export const LOCKDOWN_PROPS = {
  /** No AI: hides text-to-diagram and wireframe-to-code. `TTDDialog` is never rendered either. */
  aiEnabled: false,
  /** No web embeds: links are never turned into iframes. The tool is hidden in lockdown.css. */
  validateEmbeddable: false,
  /** No live rooms. `LiveCollaborationTrigger` is never rendered either. */
  isCollaborating: false,
  UIOptions: {
    canvasActions: {
      /** The stock "Open" action. Triya Board has its own import flow (Phase 2). */
      loadScene: false,
      /** The stock "Save to current file" action. Storage is the app's job (Phase 1). */
      saveToActiveFile: false,
      /**
       * The stock export dialog, which is where "Export to link" would live. With `false` there
       * is no dialog and no `onExportToBackend`. Triya Board's own export arrives in Phase 8.
       */
      export: false,
      /** Saving a picture is local and stays. */
      saveAsImage: true,
      /** The theme belongs to the app shell, which passes it down as a prop. */
      toggleTheme: false,
      clearCanvas: true,
      changeViewBackgroundColor: true,
    },
    tools: { image: true },
  },
} as const satisfies Pick<
  ExcalidrawProps,
  "aiEnabled" | "validateEmbeddable" | "isCollaborating" | "UIOptions"
>;
