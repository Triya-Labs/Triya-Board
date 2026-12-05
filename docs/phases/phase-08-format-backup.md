# Phase 8 — Open format, backup, storage status

**Goal.** Records outlive the tool. Everything can be exported to an open folder format as a zip
and imported back as a copy. The app shows, at all times, whether work is backed up and how full
storage is.

**Requirements.** EXP-1, EXP-2, EXP-3, EXP-4, STO-3, STO-5.

**Depends on.** Phase 7.

**Read first.** ARCHITECTURE §5.6, §10 (all). DATA-FORMAT.md (this phase finalises it).

## In scope

1. **Format writer** (`src/format`): one tree walker with a writer interface
   (`mkdir`, `writeFile`) and a zip back end. Phase 9 adds the directory back end. Layout as in
   DATA-FORMAT.md: real folders, a standard self-contained `.excalidraw` per draft, a frozen
   `.excalidraw` plus the stored PDF per revision, one `project.json` per project, `triya.json` at
   the root, and a slot for `library.excalidrawlib` (written empty-or-absent until Phase 11).
2. **Naming:** folder and file names from titles and numbers, made safe for Windows, macOS and
   Linux, de-duplicated with a numeric suffix. `project.json` maps names back to ids and holds the
   authoritative metadata, so names are for people and never parsed for meaning.
3. **Export** (EXP-2): at every level — everything, a project, a folder, a board — from the tree's
   context menu and from the backup status control. Streamed with fflate so memory stays bounded.
   Saved through the File System Access save picker where available and a download otherwise.
   Trashed items are not exported.
4. **Import** (EXP-3): pick a Triya Board zip. Show what it contains, then import. Always creates
   copies with new ids; never merges. Imported projects get a suffix when a project of the same
   name exists. Revisions, their PDFs (byte-identical), labels, dates and descriptions come through
   intact. A partial or foreign zip gives a clear error and imports nothing.
5. **Plain Excalidraw compatibility** (EXP-4): every exported `.excalidraw` opens in plain
   Excalidraw with sheets as frames and strips, stamps and annotations as ordinary shapes.
6. **Format versioning:** `triya.json` carries `formatVersion`. The importer rejects newer major
   versions with a message and accepts older ones.
7. **Finalise DATA-FORMAT.md** to match what was built, field by field, with an example tree.
8. **Backup status** (STO-3): a control that is always visible on the home and in the editor,
   showing one of: backed up, changes not backed up (with the age of the oldest unsaved change),
   never backed up. A full export counts as a backup; a partial export does not. After about seven
   days with changes and no backup, a reminder appears and returns daily until a backup is made.
   On iPad the reminder is a blocking-style dialog (dismissible) and includes how to install the
   app to the home screen when it is not installed.
9. **Storage meter** (STO-5): next to the backup status. Warning at 70 % of quota, critical at
   90 %. At critical, `storageGate()` refuses new PDF inserts and new revisions with a message
   whose first action is "Empty Trash", followed by export. Draft edits, exports and backups are
   never blocked. When the browser gives no estimate, the meter shows usage only and never blocks.

## Out of scope

Folder mirror (Phase 9). Personal library content (Phase 11 fills the library file). Merging
imports, two-way sync (PRD non-goals). "Archive project" (future scope).

## Done when

- [ ] Unit: writer output for a fixture tree matches DATA-FORMAT.md exactly (snapshot of the file
      list and of each JSON file).
- [ ] Unit: name sanitising — reserved Windows names, trailing dots and spaces, slashes, emoji,
      200-character titles, duplicates.
- [ ] Unit: round trip — export everything, import into an empty database, compare: same tree,
      same titles and numbers, same revision records, byte-identical PDFs, same scene content;
      all ids are new.
- [ ] Unit: importing the same zip twice yields two independent copies.
- [ ] Unit: a zip with a newer major `formatVersion` is rejected and nothing is written.
- [ ] E2E: export a single board, a folder, a project and everything; each zip contains exactly
      the expected subtree.
- [ ] E2E: every `.excalidraw` in an export loads in the bare Excalidraw bench page without errors
      and shows its images.
- [ ] E2E: backup status moves from "never" → "changes not backed up" after an edit → "backed up"
      after a full export → "changes not backed up" after another edit.
- [ ] E2E (with a mocked clock): the reminder appears after seven days of unsaved changes; on the
      iPad project it includes the install guidance.
- [ ] E2E (with a mocked storage estimate): warning at 70 %; at 90 % PDF insert and issue are
      refused with "Empty Trash" first, while drawing, export and backup still work.
- [ ] Unit: a 300 MB synthetic export stays under a fixed memory ceiling (streaming is real).
- [ ] All E2E flows pass on `webkit-ipad` by touch.

## Pitfalls

- A standard `.excalidraw` embeds its images as data URLs. That is what makes each file stand on
  its own. Accept the size.
- iPad Safari has no save picker; use a download and tell the user where it went.
- "Installed" detection: `display-mode: standalone` media query, plus `navigator.standalone` on
  iOS.
- The quota Safari reports can change over time. Read it each time; do not cache it.
