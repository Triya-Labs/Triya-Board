import { lazy } from "react";

/**
 * A board's picture (`./BoardThumbnail`), fetched with the screen that first shows one rather
 * than with the app shell. Render it inside a `<Suspense>`.
 */
export const BoardThumbnail = /* @__PURE__ */ lazy(() =>
  import("./BoardThumbnail").then((module) => ({ default: module.BoardThumbnail })),
);
