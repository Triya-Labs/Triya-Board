# Phase 1 — Storage core

**Goal.** Boards persist. A user can open the app, sketch, close it, and find the sketch again.
The storage layer that everything else stands on is in place, including safe format upgrades.

**Requirements.** STO-1, STO-6, STO-7, HOME-2, HOME-3, CAN-2, DOC-1 (title only).

**Depends on.** Phase 0.

**Read first.** ARCHITECTURE §5 (all of it), §11.

## In scope

1. **Database.** Dexie schema for generation 1 with all tables in ARCHITECTURE §5.2. Tables that
   later phases fill (`revisions`, `trash`, `library`) are created now so that their arrival is not
   a format change.
2. **Repositories** in `src/storage`: projects, folders, boards, drafts, blobs, settings. UI code
   never touches Dexie.
3. **Built-in Unfiled project** with fixed id `unfiled`, created on first run, with defaults
   A-B-C and no number prefix.
4. **Blob store.** Content-addressed by SHA-256. `generateIdForFile` wired so Excalidraw file ids
   are blob keys. Files re-attached to the canvas on open.
5. **Autosave** as in ARCHITECTURE §5.3, with a small "Saved" / "Saving…" indicator.
6. **Board lifecycle.**
   - First ever launch opens a new blank board in Unfiled directly (HOME-3).
   - "Quick sketch" action with a keyboard shortcut creates a blank board in Unfiled and opens it
     immediately (HOME-2).
   - Editable board title (DOC-1). A new board is titled "Untitled sketch" until renamed.
   - Route `/b/<boardId>`. A minimal home at `/` listing boards by last opened, enough to get back
     to a board. The real home is Phase 2.
7. **Default style** (CAN-2): new boards start with roughness 0 and the clean font. A one-click
   toggle switches to hand-drawn. The last-used style is saved and applied to the next new board.
8. **Single editor per board** (STO-6): Web Lock, read-only second window, "Take over editing
   here", as in ARCHITECTURE §5.4.
9. **Format upgrade framework** (STO-7): generation pointer in `triya-meta`, copy-verify-switch
   migration runner, deferred deletion of the old generation, failure path that stays on the old
   data. Proven with a synthetic generation-1-to-test migration in unit tests.
10. `navigator.storage.persist()` requested on start-up.

## Out of scope

Projects and folders UI, trash UI, search, document numbers, import of files, storage meter.

## Done when

- [x] E2E: draw, reload, the drawing is there. Same with an image pasted in.
      `tests/e2e/sto-1-persistence.spec.ts`
- [x] E2E: first launch lands on a blank canvas, not an empty home.
      `tests/e2e/home-launch.spec.ts`
- [x] E2E: Quick sketch from the home screen and by shortcut opens a blank board that appears under
      Unfiled. `tests/e2e/home-launch.spec.ts`
- [x] E2E: two pages on the same board — the second is read-only, "Take over" swaps the roles, and
      no edit is lost. Two pages on different boards can both edit.
      `tests/e2e/sto-6-one-editor.spec.ts`
- [x] E2E: style toggle changes new shapes; a new board starts with the last-used style.
      `tests/e2e/can-2-style.spec.ts`
- [x] Unit: the same image stored from two boards occupies one `blobs` row.
      `src/storage/storageRuntime.test.ts`
- [x] Unit: autosave writes draft, blobs and board row in one transaction (a forced failure leaves
      none of them changed). `src/storage/storageRuntime.test.ts`
- [x] Unit: migration runner — success switches generation and keeps the old one until the next
      start; a failed verification leaves the pointer and old data untouched; an interrupted copy
      can be retried. `src/storage/migrate.test.ts`
- [x] Unit: `draftHash` is stable across reloads and ignores element order-insensitive noise such
      as `versionNonce`. `src/storage/storageRuntime.test.ts`, `src/core/draftContent.test.ts`
- [x] Performance check from Phase 0 still passes with persistence on. `tests/e2e/perf.spec.ts`
      (see DECISIONS D-020)

## Pitfalls

- Flush on `pagehide`/`visibilitychange`; iPad Safari often never fires `beforeunload`.
- Do not store Excalidraw's whole `appState`. Persist a small allow-list (view background, grid,
  current item style, zoom/scroll if wanted).
- Store files as blobs, not data URLs, in IndexedDB. Convert at the adapter boundary.
- Web Locks are released when a tab crashes, which is what we want. Do not add a heartbeat scheme.
