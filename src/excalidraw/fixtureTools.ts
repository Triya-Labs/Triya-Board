import { convertToExcalidrawElements, FONT_FAMILY } from "@excalidraw/excalidraw";

/**
 * Excalidraw's own tools for making elements, for the scripts that make test fixtures
 * (tests/golden/makeCorpus.ts): a fixture is made by Excalidraw itself, so that it is what a
 * user's drawing is. Nothing in the app imports this file, so it is in no build.
 */
export { convertToExcalidrawElements, FONT_FAMILY };
