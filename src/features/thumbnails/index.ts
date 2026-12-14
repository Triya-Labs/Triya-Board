/**
 * Board thumbnails (UI-19, Phase 18, D-075): small pictures of boards, made on this device and
 * kept as a cache that no export, mirror or backup holds.
 *
 * The editor's tools use `useBoardThumbnail`, Home `ThumbnailBackfill` and, from Phase 19,
 * `BoardThumbnail`. Each export lives in a module of its own and the heavy parts are fetched when
 * first needed, so nothing of this is in the app shell.
 */
export { noteDraftSaved } from "./afterSave";
export { BoardThumbnail } from "./lazyThumbnail";
export { onThumbnailChange } from "./signal";
export { ThumbnailBackfill } from "./ThumbnailBackfill";
export { useBoardThumbnail } from "./useBoardThumbnail";
