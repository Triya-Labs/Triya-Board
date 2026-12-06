# Phase 9 — Folder mirror

**Goal.** On Chrome and Edge, the user links a folder once and the app keeps an up-to-date copy of
everything there, automatically, in the open format.

**Requirements.** STO-2 (and the mirror parts of STO-3).

**Depends on.** Phase 8.

**Read first.** ARCHITECTURE §10.1, §10.3, §10.4. DATA-FORMAT.md.

## In scope

1. **Availability:** offered only where `showDirectoryPicker` exists. Elsewhere the option is not
   shown, and the backup status relies on zip exports. Work laptops that block folder access simply
   fail the picker; the app carries on without a mirror.
2. **Link a folder:** from the backup status control. The directory handle is stored in
   `settings`. The app writes into a `Triya Board/` sub-folder of the chosen folder and never
   touches anything outside it.
3. **Directory back end** for the Phase 8 writer.
4. **Mirror job:** one-way, automatic.
   - A first full write after linking, with progress.
   - After that, a debounced incremental write after saves: changed drafts, new revisions, changed
     `project.json` files, renames and moves.
   - Revisions are written once and never rewritten.
   - Deleting a board in the app moves its mirror folder into `Triya Board/_Trash/` rather than
     deleting it; emptying the app's Trash removes it from `_Trash`. Nothing outside
     `Triya Board/` is ever deleted.
   - A manifest file (`.triya-mirror.json`) records what was written and each file's content hash,
     so the job can tell what changed without reading the whole folder.
5. **One writer:** only one tab runs the mirror job at a time (Web Lock `triya-mirror`).
6. **Permission handling:** on start-up, query permission on the stored handle. If it needs a user
   gesture, the backup status shows "Mirror paused — click to resume". If the folder is gone, offer
   to re-link. Mirror problems never block drawing or saving.
7. **Backup status integration:** "backed up" when the mirror is current; shows the time of the
   last successful mirror write; shows errors.
8. **Unlink:** stops mirroring and leaves the folder as it is.
9. **Never read back:** the app does not import from, or reconcile with, the mirror. To restore from
   a mirror the user zips it or uses import (documented in the README).
10. **Import from a folder:** the Phase 8 importer accepts a mirror folder picked with the directory
    picker, as well as a zip, since the layout is the same.

## Out of scope

Two-way sync (PRD non-goal). Any cloud destination. Mirror on Safari or Firefox.

## Done when

Directory handles cannot be picked in automated tests, so tests run the directory back end against
the Origin Private File System (`navigator.storage.getDirectory()`), which implements the same
handle interface. The real picker is checked by hand at gate M3.

- [ ] Unit/E2E (OPFS): a first full mirror equals the zip export of the same data, file for file.
- [ ] E2E (OPFS): edit a board → only that board's draft file, its project's `project.json`
      (which records the board's `updatedAt`, D-038) and the manifest change.
- [ ] E2E (OPFS): issue a revision → its two files appear; a later edit does not touch them.
- [ ] E2E (OPFS): rename and move a board → the mirror reflects it with no orphaned copies.
- [ ] E2E (OPFS): delete a board → its folder is under `_Trash`; empty the app's Trash → it is gone.
- [ ] Unit: a write failure mid-job leaves the manifest consistent and the next run repairs the
      mirror.
- [ ] E2E: permission "prompt" state shows "Mirror paused" and editing still works; permission
      "denied" shows an error and editing still works.
- [ ] E2E: two tabs open → exactly one runs the mirror job.
- [ ] E2E: on the `webkit-ipad` project the mirror option is absent and the backup status still
      works through zip export.
- [ ] Mirror writes do not run on the pointer path: the performance check still passes with a
      mirror linked.

## Gate

This phase ends at **M3**. Open the gate issue and stop.

## Pitfalls

- Chrome may ask the user to re-grant permission after a restart unless persistent permission was
  granted. Always handle the "prompt" state; never assume "granted".
- Write to a temporary name and rename, or use the handle's atomic `createWritable`, so a crash
  never leaves a half-written draft file where a good one was.
- File and folder names are case-insensitive on Windows and macOS. De-duplicate names
  case-insensitively.
