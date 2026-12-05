# Phase 2 — Projects, home, trash, search

**Goal.** The organisational shell: projects with nested folders, a real home screen, document
numbers, a Trash that everything passes through, search, and opening plain Excalidraw files.

**Requirements.** HOME-1, HOME-4, ORG-1, ORG-2, ORG-3, ORG-4, DOC-1, DOC-2, DOC-3, TRASH-1,
TRASH-2 (for boards, folders, projects), SRCH-1, EXP-5, EXP-6.

**Depends on.** Phase 1.

**Read first.** ARCHITECTURE §5.2, §7.1, §7.5, §10.2, §11.

## In scope

1. **Home** (HOME-1): recent boards, the project tree, a prominent "Quick sketch" action with its
   shortcut. The home is the start screen from the second launch onward.
2. **Project tree** (ORG-1): create, rename, delete projects; folders nested to any depth; boards
   inside. Unfiled shown as a built-in project that cannot be renamed or deleted (ORG-4).
3. **Move** (ORG-2, ORG-3): a "Move to…" dialog that works by touch, for boards and folders,
   between folders, projects and Unfiled. Title, number and (later) revision history travel with
   the board. A number clash in the destination shows a warning and still allows the move.
4. **Project settings:** name, number prefix, revision scheme (A-B-C, 0-1-2, P1-P2, custom). The
   scheme is stored now and used in Phase 5. Put scheme logic in `core/revisions.ts` with tests.
5. **Document identity** (DOC-1…3): title and optional number per board. On a new board in a
   project with a prefix, suggest the next free number, editable. A duplicate number within a
   project warns and does not block.
6. **Trash** (TRASH-1, TRASH-2): deleting a board, folder or project moves it to the Trash. Trash
   screen with restore and "Empty Trash". 30-day expiry checked at start-up and daily. Restore goes
   to the original place, or to Unfiled if the parent no longer exists. Blob garbage collection
   after permanent deletion. The `trash` kinds `draft` and `revision` are used in Phase 5; the
   screen must already render unknown kinds generically.
7. **Search** (SRCH-1): one search box on the home. Matches board titles, document numbers and
   on-canvas text of current drafts, across all projects. Trashed boards are excluded.
8. **Open plain Excalidraw files** (EXP-5): drag-and-drop onto the app and a file picker. The file
   becomes a new board in Unfiled, titled from the file name, with no sheets, number or revisions.
   Invalid files show a clear error and create nothing.
9. **Clipboard** (EXP-6): confirm that elements copied in excalidraw.com paste into the canvas,
   with a test that feeds Excalidraw clipboard JSON through a paste event.
10. **Manifest shortcut** (HOME-4): "New quick sketch" → `/?action=quick-sketch`.

## Out of scope

Revisions, sheets, export of zips, storage meter, drag-and-drop reordering of the tree (the Move
dialog is the required path; drag-and-drop may be added only if it costs nothing in touch
usability).

## Done when

- [ ] E2E: create project → nested folders three deep → board; reload; the tree is intact.
- [ ] E2E: move a board between project, folder and Unfiled; title and number are unchanged.
- [ ] E2E: moving a board into a project where its number exists shows the warning and completes.
- [ ] E2E: a new board in a project with prefix `SK-` suggests the next free number.
- [ ] E2E: delete a folder with boards inside → all appear in Trash → restore brings back the whole
      subtree → "Empty Trash" removes them and their unshared blobs.
- [ ] Unit: expiry removes only items older than 30 days; blob GC never removes a blob still
      referenced by any draft, revision, trashed item or library item.
- [ ] E2E: search finds a board by title, by number, and by a word typed on its canvas.
- [ ] E2E: dropping a `.excalidraw` fixture creates a new board in Unfiled with its content.
- [ ] E2E: Excalidraw clipboard JSON pastes as elements.
- [ ] Unit: scheme functions produce A, B, … Z, AA; 0, 1, 2; P1, P2; and custom lists.
- [ ] The manifest contains the shortcut, and `/?action=quick-sketch` opens a new blank board.
- [ ] All of the above also pass on the `webkit-ipad` project using touch only.

## Gate

This phase ends at **M1**. Open the gate issue (see AUTODRIVE §3) and stop.

## Pitfalls

- Deleting a project must trash its folders and boards as one unit and restore them as one unit.
- "Next free number" looks at live and trashed boards, so a restore cannot create a silent clash.
- Folder depth is unbounded; do not render the tree recursively without virtualisation limits in
  mind, but do not over-engineer either. Hundreds of boards is the realistic size.
