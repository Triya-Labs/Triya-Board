# Phase 18 — Board thumbnails

**Goal.** A small picture of each board for Home's cards and the Explorer's hover/preview, made
on the device after saves, kept as a cache that is never exported, mirrored or counted as work.

**Requirements.** UI-19 (if Q6 is yes; if no, this phase is dropped and Phase 19 uses an icon).
See [REDESIGN.md](../REDESIGN.md) §4.4.

**Depends on.** Phase 13. Runs in parallel with Phases 14 and 16.

**Read first.** ARCHITECTURE §5.2, §5.3, §5.5, §12. DECISIONS D-020, D-022, D-027, D-043.
`src/features/board/draftSaver.ts`, `src/storage/storageRuntime.ts`, `src/excalidraw/` export
helpers.

**Owns.** New `src/features/thumbnails/`, a `thumbnails` table in `src/storage/`, one call in
`src/features/board/tools.tsx` (coordinate with Phase 14, which owns the folder: a one-line
hook only). Planned in `draftSaver.ts`, which is in the app shell; moved to the tools chunk to
keep the shell's budget (D-075).

## In scope

1. **Storage**: table `thumbnails` keyed by `boardId`: a WebP picture (PNG where the browser
   cannot write WebP; chosen over SVG in D-075), the `draftHash` it was made from, width, height,
   `madeAt`. Added with a Dexie version step inside
   the current generation (an additive table, like `library` in Phase 11); old code ignores it.
   Not in `planExport`, the mirror, `changeTracking`, search or the backup status. Removed with its
   board when the Trash is emptied or expires; a board restored from the Trash keeps its picture.
2. **Making them**: after a save whose `draftHash` differs from the thumbnail's, on idle and never
   while a pointer is down, the editor renders the scene with Excalidraw's public export
   (`exportToCanvas` through the adapter, D-075), light theme, sheets and scratch both, fit to 480 × 270,
   images downscaled. At most one per 10 s per board; skipped on boards over a size limit
   (`limits.ts`).
3. **Missing pictures** (boards never opened since): Home shows a placeholder with the board's
   icon, and a blank board a paper outline with "No drawing yet"; a background job after Home is idle loads the canvas chunk (precached) and makes up to 10
   missing pictures per visit. Never on a start that goes straight to a board.
4. **Dark mode**: shown with Excalidraw's own dark filter (invert and hue-rotate), so one picture
   serves both themes.
5. **Safety**: pictures are shown in `<img>` from a `blob:` URL (no inline SVG in the DOM), and
   the CSP allows it already or is changed in this phase with a test (`img-src 'self' blob:`).

## Out of scope

Where thumbnails appear (Phase 19). Thumbnails of revisions.

## Done when

- [ ] Unit: the table is created by a version step; data written by the current build opens and
      is unchanged (`sto-7` style test with a captured database).
- [ ] Unit: thumbnails are excluded from export plans, mirror targets, backup report and search.
- [ ] E2E: draw, wait for the save; a thumbnail exists for the board and matches its draft hash;
      it is not remade when nothing changed.
- [ ] E2E: the drawing check (PERF-1) passes with thumbnails on; no thumbnail work runs while a
      pointer is down (instrumented).
- [ ] E2E: emptying the Trash removes the trashed board's thumbnail.
- [ ] Unit: the backfill job makes at most 10 per visit and never runs on a board start.
- [ ] Storage meter counts the table (STO-5 numbers stay honest).

## Pitfalls

- Excalidraw's `exportToSvg` embeds fonts unless told not to; that bloats the picture. Skip fonts
  and keep text as paths or accept the fallback font in thumbnails.
- `requestIdleCallback` does not exist in Safari: use a timeout fallback.
- The thumbnail of a huge board can cost more than the drawing itself: cap element count.
