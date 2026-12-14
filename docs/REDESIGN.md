# Triya Board 1.1 — UI redesign and Explorer plan

Status: **proposed, waiting for Shubham's approval** (plan PR). Written 2026-12-14.

Shubham's ask, 2026-12-14: the app's own UI feels basic and inconsistent next to Excalidraw; make
it "10/10". And make the folder structure robust and future-proof, like an IDE's file tree (VS Code
as the reference): easy nested folders, moving boards between folders, drag and drop.

Inputs: Shubham's hands-on testing, a third-party UI/UX audit he commissioned (Gemini, run against
staging on 2026-12-14; weighed below, not followed blindly), the PRD, this repository and the
screenshots of phases 6 to 12.

This plan is a second development cycle on top of the finished Phase 0–12 product. It runs in
**autodrive** like the first (AUTODRIVE.md), with two differences: phases run **in parallel
threads** where they do not touch the same code, and the first gate (U1) **pauses** for
Shubham's eye if he agrees (question Q2).

---

## 1. What "10/10" means here

A person should not be able to tell where Excalidraw ends and Triya Board begins, on a desktop or
an iPad, in light or dark. Measurable:

1. **One visual language.** Every Triya Board control takes its size, radius, colour, shadow and
   font from one token file that is bound to Excalidraw's own CSS variables (§4.1). No colour or
   size is written anywhere else (lint rule).
2. **No collisions.** At six viewports, with every panel open or closed, no Triya Board surface
   overlaps another one or one of Excalidraw's (automated test, §4.3).
3. **Light and dark are equal.** Every screen is checked in both.
4. **Every action is one obvious step** and gives feedback: a toast with Undo for anything that
   changes the tree, a status chip that says where the board stands.
5. **The tree behaves like a file explorer** people already know: inline rename, drag and drop,
   multi-select, keyboard, context menu, undo.
6. **Nothing gets slower.** PERF-1 checks stay green; the app shell stays within 85 kB.

## 2. Rules that do not change

From CLAUDE.md and the PRD. The redesign works inside them.

- **The PRD wins.** Anything here that adds to it is an addition, never a change. In particular
  HOME-3 stays: the very first launch opens a blank canvas, not the home screen.
- **Excalidraw stays unmodified.** All styling is from outside, through its public props, its CSS
  variables and selectors on its stable class names (as `src/excalidraw/lockdown.css` already
  does). A redesign item that would need a patch is dropped, not forced.
- **Touch.** Every Triya Board screen works by finger and pencil with no keyboard. Keyboard
  shortcuts and right-click are extras on top, never the only way. Nothing is hover-only.
- **Privacy.** No new network destinations. Fonts and icons are bundled. Icons are drawn for this
  repo.
- **Stored data.** New stored things are additive (a new optional field or table), follow
  ARCHITECTURE §5.5, and are listed in DECISIONS.md. Every tree change is one transaction.
- **Nothing is destroyed outside the Trash**, including through new tree actions.
- **Tests.** Changed screens need changed selectors in the test helpers (`tests/e2e/*.ts`); that
  is allowed. Removing, skipping or weakening an assertion is not. Each PR lists every spec whose
  helper changed.
- **Performance.** The app shell (85 kB gz JS, 4 kB gz CSS) has about 1.3 kB free. New code on
  the editor's first paint must pay for itself; everything else is lazy.

## 3. The audit, weighed

The audit's diagnosis is right: the features are strong, the presentation is not. Its four root
causes are confirmed in the code: own tokens (`src/ui/tokens.css`: 10 px radius, 44 px controls,
system font, `#121212` dark, `#2f6fed` blue) differ from Excalidraw's (8 px, 36 px, Assistant,
`#232329`, indigo `#6965db` / lavender `#e0dfff`); panels and toasts are placed one by one with
`position: fixed/absolute` and no shared layout; menu items have no icons; Home is a single text
column.

| Audit item | Verdict | How it is used |
| --- | --- | --- |
| Token parity (radius, font, surfaces, shadow, active colour) | **Adopt, adapted** | Bind to Excalidraw's CSS variables (`--island-bg-color`, `--shadow-island`, `--color-primary`, `--color-surface-*`, `--ui-font`, `--default-button-size`, …) instead of copying hex values, so an Excalidraw upgrade carries the look along. Phase 13 |
| 36 px controls everywhere | **Adapt** | Conflicts with the 44 px touch rule. Proposal: 36 px with a mouse or trackpad, 44 px on touch (`pointer: coarse`), same look. Needs Shubham (Q1) |
| Collisions: panels over the annotation rail, toast over the toolbar, Draft badge over the hint, library over backup pill | **Adopt** | A zone layout (§4.3) and a collision test that fails on any overlap. Phases 13–15 |
| Split identity from actions: top-left board island, slimmer bottom bar | **Adopt** | Phase 14 |
| Docked right inspector with tabs | **Adopt, extended** | Use Excalidraw's own docked sidebar, with tabs Sheets, Revisions, Library (library is already a tab there). Phase 15 |
| Annotation rail: native surface, lavender active, one active tool, groups | **Adopt** | Phase 14 |
| Menu icons and section groups | **Adopt** | Phase 14 |
| Truncation: "Paper…", "PRELIMINARY s…", strip labels | **Adopt** | Phase 15 (sheets), Phase 14 (library captions) |
| Backup dialog footer, × in dialog header | **Adopt, generalised** | One dialog layout for every dialog. Phase 13 |
| Home: brand mark, single-row header, compact backup pill, theme toggle | **Adopt** | Phase 19 |
| Home: thumbnails on boards | **Adopt** | Stored on the device as a cache, never exported (Q6). Phase 18 |
| Home: two panes, left navigation | **Adopt, merged with the Explorer** | The left pane *is* the Explorer tree (§5), not a separate list of projects. Phase 19 |
| Anchored menus instead of centred dialogs for row actions | **Adopt** | Phase 16 (tree), 19 (cards) |
| Search with Ctrl+K hint, quick filters | **Adopt** | Phase 19 |
| Land first-time users on Home with a sample template | **Reject** | HOME-3 requires the blank canvas; templates are PRD future scope. The flash itself is fixed instead (start-up skeleton, theme before first paint). Phase 13 |
| "Remember Drawn by" | **Already done** | TTL-3: the author is asked once and kept on the device. Check it still reads well after Phase 15 |
| Inline rename of the board title | **Adopt** | Phase 14 (canvas), 16 (tree) |
| Toast after issue with "Export PDF" | **Adopt** | Phase 13 (toasts), 15 (issue flow) |
| Shortcut cheat sheet in Excalidraw's `?` help | **Adapt** | Excalidraw's help dialog cannot be extended from outside; a "Keyboard shortcuts" panel of our own, reachable from the menu and About. Phase 21 |
| CSS drop-in spec with hard-coded hex values | **Reject as written** | Values come from Excalidraw's variables (see first row) |

## 4. Suggestions beyond the audit

UI and feel:

1. **Bind to Excalidraw, don't copy it.** One bridge file maps Triya Board tokens to Excalidraw's
   variables inside the editor and to the same values on Home, Trash and About, which do not load
   Excalidraw's CSS.
2. **A small component kit** (`src/ui/kit/`) that every screen uses: Button (primary, secondary,
   quiet, danger), IconButton, Island, Menu (anchored, with icons, groups and shortcuts), Toast
   (with action and Undo), Tabs and Segmented control, Chip, Tooltip that also works on long-press
   and focus, Dialog (header with ×, footer with secondary left and primary right), InlineEdit,
   EmptyState, Skeleton.
3. **A zone layout for the canvas** (§4.3) instead of each panel picking its own corner.
4. **A board status chip** that always says the truth in one word: *Saved*, *Saving…*, *Draft ·
   since Rev A*, *Issued · Rev A*, *Read-only*. Tapping it opens what explains it.
5. **Remove "Reset the canvas" from the canvas menu.** It wipes the live draft outside the Trash;
   undo is the only way back and is lost on reload. Clearing stays possible by selecting all and
   deleting (Q7).
6. **Motion with restraint**: 120–180 ms for panels, menus and toasts, none when the system asks
   for reduced motion.
7. **One word list.** Board, sheet, revision, issue, draft, Trash; sentence case; "…" only on items
   that open a dialog. Written once in this file's §8 and checked in review.
8. **Theme before first paint.** Fixes the Phase 1 known issue (a remembered dark theme flashes
   light at start-up) by keeping a copy of the theme where the entry script can read it at once.
9. **Accessibility pass**: AA contrast in both themes, visible focus everywhere, correct ARIA roles
   (tree, menu, tablist, dialog).

Flow:

10. **Explorer inside the editor** (VS Code's side bar): open the tree beside the canvas, switch
    boards, make a new board next to this one, without going Home (Q5).
11. **Quick open** (Ctrl+P, and a button for touch): jump to any board by number or title.
12. **Breadcrumb** in the board island: *Project › Folder › SP-001 Site plan*. Tapping a part
    reveals it in the Explorer.
13. **Drawing register view** on Home: a table of the selected project or folder with number,
    title, latest revision, its date and draft state, sortable. This is how engineers look at a set
    of drawings.
14. **Undo for every tree change**, from the toast or Ctrl+Z while the tree has focus.
15. **Duplicate board** (Q4): a copy with a fresh history and the next free number, handy as a
    starting point until templates exist.
16. **Drop a `.excalidraw` file on a folder** to import it there (today it always lands in
    Unfiled; dropping it anywhere else keeps doing that, EXP-5).
17. **Live tree in every window**: a second window's tree updates while in view (fixes the Phase 2
    known issue), using the existing `triya-changes` channel.

Later, not in this plan (candidates for a 1.2): a transmittal ("issue set") that zips the latest
issued PDF of every board in a folder with a register sheet; board templates; pinned boards.

### 4.1 Tokens

`src/ui/tokens.css` becomes the only place that defines look values, in three layers:

- **Base**: font (`Assistant` from Excalidraw's bundled fonts, served from our origin, then
  `system-ui`), type scale (12/14/16/20/24), spacing (4-px grid), radius (`sm` 8, `md` 12 for
  dialogs and drawers), control height (36 fine / 44 coarse, Q1), z-index scale.
- **Semantic**: `--tb-surface`, `--tb-island-bg`, `--tb-island-shadow`, `--tb-text`,
  `--tb-text-muted`, `--tb-border`, `--tb-accent` (indigo), `--tb-active-bg` / `--tb-active-fg`
  (lavender), `--tb-warn` (amber, Draft), `--tb-danger`, `--tb-ok`. Inside `.excalidraw` each is
  `var(--excalidraw-variable, fallback)`; outside, the fallback values equal Excalidraw's.
- **Layout**: `--tb-inspector-w`, `--tb-bar-h`, `--tb-safe-top`, `--tb-safe-bottom` (§4.3).

A lint check (in `scripts/`) fails when a `.css` file outside `tokens.css` contains a hex colour,
`rgb(`, a `px` radius or a font family.

### 4.2 Icons

One set drawn for this repo in `src/ui/icons.tsx`: 20 px grid, 1.5 px stroke, round caps, like
Excalidraw's. Phase 13 delivers every icon this plan needs, so parallel phases do not edit the
file at the same time: home, folder, folder-open, project, board, sheet, sheets, revision, issue,
draft, PDF, export, import, insert-PDF, backup, mirror, storage, trash, restore, rename, move,
duplicate, new-folder, new-board, new-project, search, filter, sort, grid-view, list-view,
collapse-all, reveal, quick-open, explorer, settings, theme-light, theme-dark, theme-system,
about, feedback, keyboard, close, more, check, chevron, undo, warning, lock, style-clean,
style-hand-drawn.

### 4.3 Canvas zones

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ [≡] [⌂ Project › Folder › SP-001 Site plan · Draft]   [Excalidraw tools]  [▣] │ top row
│                                                                     ┌──────┐ │
│                                                          annotation │Insp- │ │
│                     canvas                                  rail ▕  │ector │ │
│                                                                     │Sheets│ │
│                         toasts (bottom-centre, above bar)           │Revs  │ │
│ [zoom][undo]   [Style][+ Sheet][Issue…]                  [● Backup] │Lib   │ │ bottom row
└──────────────────────────────────────────────────────────────────────┴──────┘
```

- **Top-left, after the menu**: the board island (home, breadcrumb and title, status chip).
- **Top-centre**: Excalidraw's toolbar, untouched. The board island shortens its breadcrumb
  before it would reach it.
- **Top-right**: one panel button (Excalidraw's sidebar trigger) opens the inspector.
- **Right edge**: the annotation rail, left of the inspector when it is open
  (`right: calc(var(--tb-inspector-w) + 16px)`), driven by the sidebar's open and docked state.
- **Right**: the inspector, docked on wide screens (the canvas shrinks), floating over the canvas
  on narrow ones.
- **Bottom row**: Excalidraw's zoom and undo, then the board actions, then the backup status.
  Toasts sit centred above it. Banners (reminder, read-only) sit under the top row.
- **Upright iPad** keeps the row of its own above Excalidraw's bottom tools (D-041), restyled.

The collision test (`tests/e2e/ui-zones.spec.ts`) measures every Triya Board surface and
Excalidraw's toolbar, menu, zoom, undo, help and sidebar, and fails on any overlap, at
1920×1080, 1440×900, 1280×800, 1024×768 and 1180×820 (iPad landscape), and 820×1180 (iPad
upright), with the inspector closed, open on each tab, and with a toast and a banner showing.

## 5. The Explorer (folder tree)

The data model already does what an IDE tree needs: projects hold folders nested to any depth,
which hold boards (ORG-1); moves of boards and of whole folders are single transactions (ORG-2);
deletes go to the Trash with their contents. What is missing is the way it is used: today every
action is a "…" button, a bottom action sheet and a centred dialog.

### 5.1 What it shows

- Projects as roots (Unfiled first), folders, boards. Folders before boards.
- Board rows: number, title, and a small chip for the latest revision (`A`) or draft state.
- Counts on collapsed folders. The board open in the editor is highlighted.
- Order: **automatic, like VS Code** (natural name order; boards by number then title), with a
  sort switch per Explorer: name, number, last changed (Q3). No manual order, so no format change.
- Folding is remembered (exists: `settings.collapsedTreeNodes`).

### 5.2 How it is used

| Action | Mouse and keyboard | Touch and pencil |
| --- | --- | --- |
| Open a board | Click, Enter | Tap |
| Fold/unfold | Click chevron, ←/→ | Tap chevron |
| Select several | Ctrl/Cmd-click, Shift-click, Shift+↑/↓, Ctrl+A in folder | "Select" button → check boxes |
| New folder / board / project | Toolbar buttons, context menu, Ctrl+Alt+N (folder) | Toolbar buttons, row menu |
| Name a new item | Inline field in place; Enter keeps, Esc cancels | Inline field; on-screen keyboard; ✓ and × buttons |
| Rename | F2, context menu | Row menu → Rename (inline field) |
| Move | Drag and drop; Ctrl+X then Ctrl+V; "Move to…" | Long-press then drag; "Move to…" (kept, works for many) |
| Delete (to Trash) | Delete key, context menu | Row menu, selection bar |
| Row menu | Right-click, Shift+F10, "…" button | "…" button (always visible), long-press |
| Undo the last tree change | Ctrl+Z in the tree, toast "Undo" | Toast "Undo" |
| Find in tree | Type-ahead; filter box (Ctrl+F in tree) | Filter box |
| Collapse all / reveal current board | Toolbar buttons | Toolbar buttons |

Keyboard follows the WAI-ARIA tree pattern (roving focus, `aria-expanded`, `aria-selected`,
`aria-level`).

Drag and drop is built on pointer events, not the HTML drag API, so mouse, finger and pencil work
the same, including on iPad Safari. A drag starts after 6 px with a mouse, after a 400 ms
long-press with touch. While dragging: a ghost shows the item or "3 items", the target row is
highlighted (into) or a line shows where it lands, a hovered folder opens after 600 ms, the list
scrolls near its edges, and an invalid target (a folder into itself, a board onto a board) shows
"not allowed". Esc or dropping outside cancels.

### 5.3 Rules that keep it robust

- **One transaction per user action**, however many items: new `boards.moveMany`,
  `folders.moveMany` (or one `organise.move(items, to)`), `trash.trashMany`. Either everything
  moves or nothing does.
- **Checked twice**: the pure planner (`core/tree.ts`) refuses invalid moves before anything is
  written, and storage checks again inside the transaction against fresh data (another window may
  have changed the tree). A refused move says why and changes nothing.
- **Number clashes warn, never block** (ORG-3, DOC-3): one toast lists the clashing numbers.
- **Revision history and labels travel** with boards (ORG-3, REV-10): nothing about revisions
  changes on a move.
- **Undo is a real inverse**: a move is undone by moving back (one transaction); a delete by
  restoring its Trash entry. Undo history lives for the session, last 20 actions.
- **Names**: trimmed, never empty, at most 120 characters, no control characters. Two folders with
  the same name in one place are refused (as a file system would; the zip and mirror rename
  clashes with ` (2)` but people should not need that). Existing duplicates are left as they are.
- **Every change goes through `trackChanges`**, so the backup status and the folder mirror follow
  (the mirror moves the files on its next run).
- **Scale**: rows are virtualised. Target: 5 000 boards in 1 000 folders, 20 deep, opens in
  under 200 ms and every key or drag step stays under one frame on the development machine
  (unit-timed against generated data).
- **Broken data** (a folder whose parent is gone, a cycle) still shows at the project's root, as
  today, and can be moved to repair it.

### 5.4 Where it lives

- `src/features/explorer/`: the component, its controller and its keyboard and drag logic. It
  replaces `ProjectTree` and the action sheet on Home and is used again in the editor (Phase 20).
- `src/core/tree.ts`: pure planners (rows, selection, drop validity, move plans, sort, filter).
- `src/storage`: the many-item operations and their tests.
- Loaded on demand: Home is a lazy chunk already; in the editor the Explorer is a lazy panel.

## 6. Phases and parallel threads

Numbering continues after Phase 12. Each phase is one PR in one thread, through auto-merge.

| # | Phase | Track | Depends on | Size |
| --- | --- | --- | --- | --- |
| 13 | [Design foundation](phases/phase-13-design-foundation.md) | — | — | M |
| 14 | [Canvas chrome](phases/phase-14-canvas-chrome.md) | Canvas | 13 | L |
| 15 | [Docked inspector and dialogs](phases/phase-15-inspector.md) | Canvas | 14 | L |
| 16 | [Explorer core](phases/phase-16-explorer-core.md) | Explorer | 13 | L |
| 17 | [Explorer drag and drop](phases/phase-17-explorer-drag-drop.md) | Explorer | 16 | M |
| 18 | [Board thumbnails](phases/phase-18-thumbnails.md) | Data | 13 | M |
| 19 | [Home workspace](phases/phase-19-home-workspace.md) | Home | 16, 18 | L |
| 20 | [Explorer in the editor, quick open](phases/phase-20-explorer-in-editor.md) | Explorer | 15, 16 | M |
| 21 | [Consistency pass and 1.1 readiness](phases/phase-21-polish.md) | — | all | M |

```
            ┌─ 14 Canvas chrome ── 15 Inspector ──────────┐
13 ──U1──── ┼─ 16 Explorer core ─┬─ 17 Drag and drop ─────┼── 20 Explorer in editor ── 21 ──U3
            │                    └─ 19 Home ──┐           │
            └─ 18 Thumbnails ─────────────────┘           │
                                         U2 after 15 and 17
```

Waves (what can run at the same time):

| Wave | Threads in parallel | Starts when |
| --- | --- | --- |
| 0 | 13 | Plan approved |
| 1 | 14, 16, 18 | 13 merged (and U1 passed, if Q2 is yes) |
| 2 | 15, 17, 19 | 15 after 14; 17 after 16; 19 after 16 and 18 |
| 3 | 20 | 15 and 16 merged |
| 4 | 21 | everything merged |

### 6.1 Rules for parallel threads

These add to AUTODRIVE.md for this cycle.

- **Who starts threads.** The project coordinator starts each phase thread when its dependencies
  have merged. A thread never starts another phase.
- **File ownership.** Each phase lists the folders it owns. Touching another phase's folders is
  limited to what the phase file names (usually one import or one selector).
- **Shared files.** `src/ui/tokens.css`, `src/ui/icons.tsx` and `src/ui/kit/` are finished in
  Phase 13; later phases add to them only in a separate, small commit (a new token or icon), never
  reshape them. `STATUS.md`: a phase edits only its own row and its own known-issue lines.
  `REQUIREMENTS.md`: only its own rows.
- **Decision numbers are reserved** so parallel PRs do not collide: D-044 to D-049 this plan and
  fixes between phases; Phase 13 D-050–D-054; 14 D-055–D-059; 15 D-060–D-064; 16 D-065–D-069;
  17 D-070–D-074; 18 D-075–D-079; 19 D-080–D-084; 20 D-085–D-089; 21 D-090–D-094.
- **Before the last push**: merge the latest `main` into the branch, run `npm run check` and the
  e2e specs of the files touched, then push and enable auto-merge. If `main` moves again while CI
  runs and GitHub reports a conflict, merge again (never force-push).
- **Size budget** is shared: a phase that adds to the shell names its cost in the PR, and the
  shell may not pass 85 kB. If two parallel phases together would, the later one moves code out.
- **Screenshots**: every UI phase saves screenshots of what it changed (desktop light and dark,
  iPad landscape and upright) in `/mnt/project-files/redesign-screenshots/phase-NN/` and shares
  them in the thread (Shubham's standing wish since Phase 6).

### 6.2 Gates

| Gate | After | What Shubham checks | Pauses? |
| --- | --- | --- | --- |
| U1 | 13 | The look: a gallery page of every kit component and the restyled dialogs, light and dark, desktop and iPad | **Yes, if Q2 is yes**: wave 1 waits for "looks right" |
| U2 | 15 and 17 | The canvas without collisions; the Explorer by mouse, keyboard and iPad finger | No |
| U3 | 21 | Whole product walk-through, then Shubham tags v1.1.0 when he wants it in production | No (release is Shubham's click) |

Checklists are in MILESTONES.md. Staging always shows `main`, so every merged phase can be looked
at on https://triya-board-staging.openengtools.com. Production does not change until Shubham
releases a `v*` tag.

## 7. New requirement IDs

The PRD is not edited. Work beyond it gets IDs of its own, listed in REQUIREMENTS.md under
"Beyond the PRD: 1.1".

| ID | Summary | Phase |
| --- | --- | --- |
| UI-1 | One token set bound to Excalidraw's variables; no look values outside it | 13 |
| UI-2 | Shared component kit used by every Triya Board screen | 13 |
| UI-3 | Control size matches Excalidraw with a mouse and stays 44 px by touch (Q1) | 13 |
| UI-4 | No overlap between surfaces at the six viewports, any panel state | 13 (test), 14, 15 |
| UI-5 | Board island: home, breadcrumb, inline title, status chip | 14 |
| UI-6 | Bottom bar holds board actions only; backup status compact | 14 |
| UI-7 | Annotation rail matches Excalidraw; one tool active at a time | 14 |
| UI-8 | Canvas menu with icons and groups; "Reset the canvas" removed (Q7) | 14 |
| UI-9 | Toasts bottom-centre, with action and Undo | 13, 14 |
| UI-10 | Docked inspector: Sheets, Revisions, Library tabs | 15 |
| UI-11 | One dialog layout; nothing truncated at the six viewports | 13, 15 |
| UI-12 | Home: single-row header, two panes, cards with thumbnails, register view, filters, theme switch | 19 |
| UI-13 | Board thumbnails, stored on the device only | 18 |
| UI-14 | No blank flash and no theme flash at start-up | 13 |
| UI-15 | Light and dark parity; AA contrast; reduced motion respected | 13, 21 |
| UI-16 | Keyboard shortcuts panel | 21 |
| TREE-1 | Explorer rows, chips, counts, highlight, sort switch | 16 |
| TREE-2 | Inline create and rename of projects, folders, boards | 16 |
| TREE-3 | Multi-select by mouse, keyboard and touch | 16 |
| TREE-4 | Move many in one transaction, with clash warning and Undo | 16 |
| TREE-5 | Delete many to the Trash in one transaction, with Undo | 16 |
| TREE-6 | Keyboard: ARIA tree pattern, shortcuts, cut and paste | 16 |
| TREE-7 | Context menu by right-click, "…" and long-press | 16 |
| TREE-8 | Filter and type-ahead | 16 |
| TREE-9 | Drag and drop by mouse, finger and pencil | 17 |
| TREE-10 | Drop a `.excalidraw` file on a folder to import it there | 17 |
| TREE-11 | Live tree across windows | 16 |
| TREE-12 | 5 000 boards stay responsive | 16 |
| TREE-13 | Duplicate board (Q4) | 16 |
| TREE-14 | Explorer panel in the editor, breadcrumb reveal, quick open | 20 |

## 8. Word list

Board (not sketch or drawing, except "Quick sketch"). Sheet. Revision, "Rev A". Issue (verb, for
revisions). Draft ("Draft · since Rev A"). Project, folder. Trash ("Move to Trash", "Restore",
"Empty Trash"). Backup, mirror. Sentence case everywhere. "…" only on items that open a dialog or
ask for more.

## 9. Questions for Shubham, with the default used if there is no answer

| # | Question | Default (recommended) |
| --- | --- | --- |
| Q1 | Control size: Excalidraw's 36 px with a mouse and 44 px by touch, or 44 px everywhere? | 36 px with mouse or trackpad, 44 px by touch. Changes the "44 px everywhere" line in CLAUDE.md and the touch audit to run where touch is the input |
| Q2 | Should autodrive pause after Phase 13 until you have looked at the new look (gate U1)? | Yes, only there |
| Q3 | Tree order: automatic (name, number or last changed) like VS Code, or manual drag-to-reorder? | Automatic. Manual order needs a stored order on boards and can come later |
| Q4 | Add "Duplicate board" (a copy with a fresh history and the next free number)? | Yes |
| Q5 | Explorer inside the editor and Ctrl+P quick open? | Yes |
| Q6 | Keep a small picture of each board on the device for Home (about 10–30 kB each, not in backups or the mirror)? | Yes |
| Q7 | Remove Excalidraw's "Reset the canvas" from the canvas menu? | Yes |
