/**
 * Board thumbnails (UI-19, Phase 18, D-075): small pictures of boards, made on this device and
 * kept as a cache that no export, mirror or backup holds.
 *
 * The editor imports `noteDraftSaved` into the app shell; everything else is fetched when it is
 * first needed, so each export lives in a module of its own.
 */
export { noteDraftSaved } from "./afterSave";
export { BoardThumbnail } from "./lazyThumbnail";
export { onThumbnailChange } from "./signal";
export { ThumbnailBackfill } from "./ThumbnailBackfill";
