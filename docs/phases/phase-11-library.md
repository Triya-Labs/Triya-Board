# Phase 11 — Library

**Goal.** A small bundled starter library of generic engineering symbols, and a personal library
the user can grow, import and export, which travels with backups.

**Requirements.** LIB-1, LIB-2, STO-4.

**Depends on.** Phase 10.

**Read first.** ARCHITECTURE §4.3, §5.2 (`library`), §10.1.

## In scope

1. **Library panel:** the app's own panel in a tab of Excalidraw's sidebar, which replaces
   Excalidraw's library tab; the online browser and publish controls are never shown (PRV-1).
   Two sections: "Starter" and "My library". *(Corrected in Phase 11: the stock panel has no item
   names or rename, selects only by hover or Shift-click, and cannot protect starter items, see
   DECISIONS D-040.)*
2. **Starter library** (LIB-1), bundled with the app as an `.excalidrawlib` file in the repo:
   north arrow, section marker, detail marker, centerline, break line, flow arrow, scale bar, HOLD
   stamp, PRELIMINARY stamp. Drawn for this project from ordinary shapes, clean style, generic (no
   discipline-specific symbols). Starter items cannot be deleted; they can be copied into the
   personal library.
3. **Personal library** (LIB-2): "Add to library" from a selection; rename; delete. Stored in the
   `library` table through `onLibraryChange` and loaded with `updateLibrary`. It is one library per
   device, shared by all boards. There are no project-level libraries (PRD non-goal).
4. **Library deletion and the Trash:** TRASH-1 does not list library items, but PRD principle 3
   says nothing is destroyed without passing through the Trash. So a deleted personal library item
   goes to the Trash as kind `libraryItem`, restorable for 30 days like everything else.
5. **Import and export** (LIB-2): export the personal library as a standard `.excalidrawlib` file;
   import `.excalidrawlib` files, including ones made in Excalidraw, merging by item id and
   skipping duplicates. Import is by file only; there is no link-based install.
6. **Backups and mirror** (STO-4): the personal library is written as `library.excalidrawlib` at
   the root of every full export and of the mirror, and is restored by a full import (merged into
   the existing personal library, duplicates skipped). A change to the library counts as a change
   for the backup status and triggers a mirror write.
7. **Blob references:** library items that contain images keep those blobs alive in garbage
   collection.
8. **Scale bar honesty:** the scale bar symbol is a graphic with editable text. It does not measure
   anything (PRD principle 5). Its default label reads "NTS".

## Out of scope

The online library browser, discipline symbol libraries, project-level libraries (PRD non-goals).

## Done when

- [x] The bundled starter file loads with `loadLibraryFromBlob` and contains the nine items, each
      named.
- [x] E2E: open the library → Starter shows nine items → insert the north arrow onto the canvas.
- [x] E2E: select shapes → Add to library → the item appears under My library, survives reload, and
      is available on another board.
- [x] E2E: delete a personal library item → it is in the Trash → restore brings it back.
- [x] E2E: export the personal library → import the file into a fresh profile → same items.
- [x] E2E: importing an Excalidraw-made `.excalidrawlib` fixture adds its items; importing it again
      adds nothing.
- [x] E2E: no "Browse libraries" or publish control is present; the egress test passes with the
      library open.
- [x] Unit: full export contains `library.excalidrawlib`; a full import restores it; DATA-FORMAT.md
      is updated.
- [x] E2E (OPFS mirror): adding a library item updates `library.excalidrawlib` in the mirror and
      flips the backup status.
- [x] Unit: a blob referenced only by a library item survives garbage collection.
- [x] Starter items placed on a sheet pass the golden suite (add one scene).
- [x] All E2E flows pass on `webkit-ipad` by touch.

## Pitfalls

- The starter library must be original work. Do not copy items from published Excalidraw
  libraries.
- Keep starter items simple enough to pass the vector fidelity table; avoid fills or effects that
  force raster output.
- Hiding the browse link with CSS alone is fragile across library versions. Assert its absence in a
  test so an upgrade cannot bring it back unnoticed.
