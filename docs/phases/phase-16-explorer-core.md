# Phase 16 — Explorer core

**Goal.** Replace the project tree and its action sheets with an IDE-style Explorer: inline
create and rename, multi-select, keyboard, context menus, many-item moves and deletes in one
transaction, and Undo. Everything works by touch without a keyboard. Drag and drop follows in
Phase 17.

**Requirements.** TREE-1 to TREE-8, TREE-11, TREE-12, TREE-13 (if Q4 is yes), TREE-15; keeps
ORG-1 to ORG-4, DOC-2, DOC-3, TRASH-1, REV-10. See [REDESIGN.md](../REDESIGN.md) §4.4, §6.

**Depends on.** Phase 13. Runs in parallel with Phases 14 and 18.

**Read first.** REDESIGN.md §4.4, §6. ARCHITECTURE §5.1, §5.2, §7.1, §7.5, §10.3, §10.4.
DECISIONS D-024, D-025, D-037. `src/core/tree.ts`, `src/features/projects/`, `src/features/home/`,
`src/storage/` (organise, trash, changeTracking), `tests/e2e/home.ts`.

**Owns.** New `src/features/explorer/`; `src/core/tree.ts` and new pure modules beside it;
`src/storage/` organise and trash operations; `src/features/projects/` (retired into the
Explorer). On Home it replaces `ProjectTree` and the action sheet in place; Home's layout is
Phase 19's.

## In scope

1. **Pure core** (`src/core/tree.ts` and `src/core/explorer/*.ts`): rows with depth and chips;
   sort by name (natural), number or last change, folders first; filter that keeps ancestors;
   selection model (single, toggle, range, select-all-in-folder, survives refresh by id); keyboard
   reducer for the WAI-ARIA tree pattern; drop and paste validity; move plans for many items
   (a folder and its own child selected together moves once); name rules (REDESIGN §6.3).
2. **Storage**: `organise.move(items, to)` and `trash.trashMany(items)`, each one transaction,
   re-checking against fresh data inside it (refuses with a typed error and changes nothing);
   undo inverses (move back; restore the Trash entries made). Through `trackChanges`. No stored
   format change: if one turns out to be needed, stop and follow ARCHITECTURE §5.5.
3. **Explorer component** (`src/features/explorer/`): virtualised rows; toolbar (new project,
   new folder, new board, collapse all, sort, filter, select mode on touch); inline name fields
   for new items and rename (new board: title inline, number = suggested next free number,
   editable later in "Title and number…", DOC-2); row menu by right-click, Shift+F10, the "…"
   button and long-press, built on the kit Menu, with the same actions as today plus Rename,
   Duplicate (Q4), Cut, Paste; selection bar for many items (Move to…, Move to Trash, Export as
   zip when one item); "Move to…" dialog kept, now for many items.
4. **Feedback**: every change shows a toast with Undo; Ctrl+Z in the tree undoes; number clashes
   after a move are listed in the toast (ORG-3); a refused change says why. Deleting says "Move
   to Trash" and repeats the 30-day period in its confirmation and toast.
5. **Projects and boards where they belong** (TREE-15): the project dialog asks for the name
   first and groups prefix, revision scheme and title strip under "Drawing defaults" with a
   one-line summary and a live sample of the first number, the next revision label and the strip
   (it already shows `SK-001` as the prefix is typed); custom labels are checked beside the
   field. Each project has a visible "New board" that shows where the board goes and its
   suggested number. The "Move to…" dialog offers "New folder" (and "New project") when there is
   nowhere else to go, and focuses an enabled control.
6. **Live across windows** (TREE-11): the Explorer reloads on `triya-changes` while visible,
   keeping folds, focus and selection.
7. **Duplicate board** (TREE-13, if Q4): copies the current draft and its pictures into a new
   board in the same place with " (copy)" and the next free number, no revisions; one
   transaction; through `trackChanges`.
8. **Scale** (TREE-12): unit timing with generated data (5 000 boards, 1 000 folders, depth 20).
9. **Home** uses the Explorer where the project tree was. Search results stay as they are.

## Out of scope

Drag and drop and external file drops (Phase 17). Home's two-pane layout (Phase 19). The
Explorer in the editor (Phase 21). Manual ordering (Q3).

## Done when

- [ ] Unit: sort, filter, selection, keyboard reducer, drop validity and move plans, including a
      folder into itself or its child, a cycle in stored data, and items from two projects.
- [ ] Unit (storage): moving 3 boards and 2 folders across projects is one transaction; a failure
      half-way leaves everything where it was; a stale target (trashed in another window) is
      refused; undo restores the exact previous places; numbers and revisions are unchanged.
- [ ] E2E: create project → folder → sub-folder → board inline, by keyboard only and by touch
      only; reload; intact (`tree-2-inline.spec.ts`).
- [ ] E2E: rename by F2 and by row menu; Esc cancels; duplicate sibling folder name is refused.
- [ ] E2E: select three boards (Ctrl-click; touch select mode), move them with "Move to…", Undo
      puts them back; with cut and paste too.
- [ ] E2E: delete two folders at once → one toast naming the 30 days → Undo restores both; the
      Trash shows them before Undo.
- [ ] E2E: a new project needs only a name; its drawing defaults show a live sample; "New board"
      inside it shows the destination and number; "Move to…" with no other place offers "New
      folder" and works by keyboard and Escape.
- [ ] E2E: the keyboard walk: arrows, Home/End, type-ahead, Enter opens, Delete trashes.
- [ ] E2E: a change in a second window shows in the first while it is visible.
- [ ] Every ORG, DOC, TRASH and SRCH spec still passes (helpers updated, listed in the PR).
- [ ] Touch audit of the Explorer passes on `webkit-ipad`; mirror spec shows a moved board's
      files moved on the next run.
- [ ] Screenshots: Explorer with selection, inline rename, row menu, select mode on iPad.

## Pitfalls

- Keep `data-testid`s of rows (`tree-board`, `tree-folder`, `tree-project`, `data-id`) where they
  still mean the same thing; many specs use them.
- A long-press on iPad Safari also starts text selection and the callout: suppress them on rows
  (`-webkit-touch-callout: none`, `user-select: none`) but not in inline fields.
- Virtualised rows unmount: focus must be kept by id, not by element.
- Unfiled cannot be renamed, moved or deleted (ORG-4); it can receive and hold folders.
