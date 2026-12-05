/**
 * Where the app serves Excalidraw's font files from. `scripts/copy-excalidraw-assets.ts` copies
 * them out of the package into `public/excalidraw-assets/` before every dev start and build.
 */
export const EXCALIDRAW_ASSET_DIR = "excalidraw-assets";

declare global {
  interface Window {
    EXCALIDRAW_ASSET_PATH?: string | string[];
  }
}

/**
 * Points Excalidraw at the app's own copy of its fonts. Without this the library downloads fonts
 * from esm.sh, which PRV-1 forbids. Must run before the library loads.
 */
export function configureExcalidrawAssetPath(): void {
  window.EXCALIDRAW_ASSET_PATH = new URL(
    `${import.meta.env.BASE_URL}${EXCALIDRAW_ASSET_DIR}/`,
    window.location.origin,
  ).toString();
}
