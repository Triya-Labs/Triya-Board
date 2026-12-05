/**
 * The Excalidraw types the rest of the app may use. Types are erased at build time, so importing
 * them does not pull in the Excalidraw runtime (ARCHITECTURE §3, rule 2).
 */
export type {
  ExcalidrawElement,
  NonDeletedExcalidrawElement,
} from "@excalidraw/excalidraw/element/types";
export type { AppState, BinaryFiles } from "@excalidraw/excalidraw/types";
