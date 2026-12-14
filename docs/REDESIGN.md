# Triya Board 1.1: UI redesign and Explorer plan

Status: **approved by Shubham on 2026-12-14, with every default in §10.** Written 2026-12-14,
rewritten the same day to take in a second audit.

Shubham's ask, 2026-12-14: the app's own UI feels basic and inconsistent next to Excalidraw; make
it "10/10". Make the folder structure robust and future-proof, like an IDE's file tree (VS Code
as the reference): easy nested folders, moving boards between folders, drag and drop. Then: "take
suggestions from both audits, select the best of both and your suggestions".

Inputs:

- **Audit A**: Gemini, "UI/UX Audit and Redesign Report", staging, 2026-12-14. Strongest on
  visual tokens, spatial collisions and the Home layout.
- **Audit B**: ChatGPT, "UI and workflow audit", staging (PR 25 preview), 2026-12-14. Strongest
  on workflow: empty states, output readiness, backup wording, accessibility semantics, and bugs
  reproduced step by step.
- **Claude's review**: the code, the PRD, the Phase 6–12 screenshots, and the constraints of the
  library.

Both audits are treated as suggestions. Each item below says what was taken, from where, and why.

This is a second development cycle on top of the finished Phase 0–12 product. It runs in
**autodrive** like the first (AUTODRIVE.md), with two differences: phases run **in parallel
threads** where they do not touch the same code, and the first gate (U1) **pauses** for
Shubham's eye (Q2).

---

## 1. What "10/10" means here

A person should not be able to tell where Excalidraw ends and Triya Board begins, on a desktop or
an iPad, in light or dark. They should always know what the next step is. Measurable:

1. **One visual language.** Every Triya Board control takes its size, radius, colour, shadow and
   font from one token file bound to Excalidraw's own CSS variables (§5.1). A lint rule fails on
   look values written anywhere else.
2. **Each part of the screen has one job, and nothing collides.** Identity and output at the top,
   drawing tools in the middle, view controls at the bottom, one dock on the right (§5.3). At six
   viewports, with any panel open, no surface overlaps another (automated).
3. **The next step is always clear.** Empty boards say how to start; actions whose prerequisites
   are missing are disabled with the reason; a draft download and an issued record are never
   confused (§4, B).
4. **Every change can be undone or recovered**: a toast with Undo for tree changes, the Trash
   period repeated where things are deleted.
5. **The tree behaves like a file explorer** people already know (§6).
6. **Accessible**: real roles (radio groups, dialogs, tree), focus that goes where expected and
   comes back, Escape in a fixed order, AA contrast in both themes, usable at 200 % zoom.
7. **Nothing gets slower.** PERF-1 checks stay green; the app shell stays within 85 kB.

## 2. Rules that do not change

From CLAUDE.md and the PRD. The redesign works inside them.

- **The PRD wins.** This plan only adds to it. HOME-3 stays: the very first launch opens a blank
  canvas. Both audits agree with keeping that fast start (B says so outright).
- **Excalidraw stays unmodified.** All styling is from outside, through its public props, its CSS
  variables, and selectors on its stable class names (as `src/excalidraw/lockdown.css` does). An
  item that would need a patch is dropped, not forced.
- **Touch.** Every Triya Board screen works by finger and pencil with no keyboard. Shortcuts and
  right-click are extras, never the only way. Nothing is hover-only.
- **Privacy.** No new network destinations. Fonts and icons are bundled; icons are drawn for this
  repo.
- **Stored data.** New stored things are additive (an optional field or a new table), follow
  ARCHITECTURE §5.5, and are listed in DECISIONS.md. Every tree change is one transaction.
- **Nothing is destroyed outside the Trash.**
- **Tests.** Changed screens need changed selectors in the test helpers (`tests/e2e/*.ts`); that
  is allowed. Removing, skipping or weakening an assertion is not. Each PR lists every spec whose
  helper changed.
- **Performance.** The app shell (85 kB gz JS, 4 kB gz CSS) has about 1.3 kB free. New code on
  the editor's first paint must pay for itself; everything else is lazy.

## 3. What the audits found, confirmed in the code

| Finding | Source | Confirmed |
| --- | --- | --- |
| Own tokens differ from Excalidraw's: 10 px radius vs 8, 44 px controls vs 36, system font vs Assistant, `#121212` dark vs `#232329`, blue `#2f6fed` vs indigo `#6965db` | A | `src/ui/tokens.css` |
| Sheets or Revisions panel covers the Library and the annotation rail | A, B | Each panel is placed by its own `position: absolute` |
| A toast covers the drawing toolbar; the empty-selection message covers it too | A, B | `src/ui/notices.css` places notices top-centre |
| The bottom row mixes zoom, history, home, title, style, sheets, revisions and backup; past 1 000 px with a short title | A, B | `BoardBar` |
| 14 text-only menu items above Excalidraw's icon items | A, B | `MainMenu.Item` without `icon` |
| Recent card repeats the board listed below, with no picture | A, B | `HomeScreen` |
| Move dialog with no destination: everything disabled, Escape does nothing | B | `Dialog` handles Escape only while focus is inside it, and focus lands on nothing |
| Issue revision and Export PDF are offered on an empty board and lead to two different explanations | B | Revisions panel |
| "Add selection" is primary with nothing selected, then warns | B | Library panel |
| Custom tool shortcuts (Shift+D/L/C/B) are missing from Help | B | Excalidraw's Help cannot be extended from outside |
| Exclusive choices (paper, orientation, strip) are not radio groups | B | Toggle buttons |
| Backup dialog footer wraps to two rows | A, B | `backup.css` |
| "Saved" and "Never backed up" read as a contradiction | B | Two separate labels |
| "Reset the canvas" can wipe a draft outside the Trash | Claude | Excalidraw's default menu item |
| A remembered dark theme flashes light at start-up | Claude | STATUS known issue (Phase 1) |

## 4. The best of both, item by item

**A** = Gemini, **B** = ChatGPT, **C** = Claude. "Taken" means it is in a phase below.

### 4.1 Visual system

| Item | From | Decision |
| --- | --- | --- |
| Bind tokens to Excalidraw's own CSS variables, not copied hex values | C (A gave hex values) | **Taken.** An Excalidraw upgrade carries the look along. Verified in 0.18.1: `--island-bg-color`, `--shadow-island`, `--color-primary` (#6965db, 4.7:1 on white, passes AA), `--color-primary-light`, `--color-surface-low/mid/high`, `--ui-font`, `--default-button-size` |
| B's own palette (#4142BC primary and others) | B | **Partly.** Excalidraw's indigo already passes AA, so the accent stays Excalidraw's. B's "saved" green and "attention" amber are taken for states Excalidraw has no colour for, at AA contrast |
| Assistant (Excalidraw's UI font) everywhere | A, B | **Taken**, served from our origin |
| Type scale 24/32 Home title, 18/24 dialog title, 14/20 controls, 12/16 metadata | B | **Taken** |
| Spacing 4/8/12/16/24; 8 px controls, 12 px panels and dialogs; shadows only on overlays | A, B | **Taken** |
| 36 px tools on desktop, 40 px form fields, 44 px by touch | B (A said 36 everywhere) | **Taken, pending Q1.** 36 everywhere would break the touch rule |
| Selected = pale lavender tile with dark indigo icon; solid fill only for primary actions; one active tool at a time | A, B | **Taken** |
| 2 px focus ring with separation | B | **Taken** |
| One component kit for every screen | C | **Taken** |
| Icons on a fixed grid, drawn for this repo | A (16 px), B (18 px) | **Taken at 20 px with 1.5 px stroke**, which is what Excalidraw's own menus and toolbar use; Phase 13 checks the size side by side and adjusts if the audits are right |

### 4.2 Editor layout

| Item | From | Decision |
| --- | --- | --- |
| One job per screen area: identity and output at the top, drawing tools top-centre, view controls at the bottom, one dock right | B (A put actions at the bottom) | **Taken**: B's split is clearer, and it frees the bottom row (§5.3) |
| Document island top-left: Home, number and title (number never shortened, title shortened, full name on focus), status | A, B | **Taken.** Tapping the name opens "Title and number…" (B); double-click edits the title in place (A) |
| Status in one calm word, with a popover: "Saved in this browser", "Saving…", "Could not save" with a recovery action, backup and mirror state inside the popover | B (A: amber Draft pill) | **Taken, merged**: the status shows saving and draft state (*Draft · since Rev A*, amber, from A); the popover explains save, backup, mirror and storage (B) |
| Output button top-right (PDF) | B | **Taken.** One menu: Download draft PDF, Issue revision… |
| One right-hand dock with one active view (Library, Sheets, Revisions, and Excalidraw's own Find), state kept per tab, pin to keep it open | A, B | **Taken**, built on Excalidraw's own docked sidebar |
| Dock 320–360 px; the rail anchored 12 px to its left; overlay at narrow widths; the drawing never moves under the pointer mid-gesture | B | **Taken** |
| Escape order: dialog, then dock, then tool; focus returns to the launcher | B | **Taken** |
| Bottom-right view group: Style (Clean / Hand-drawn), Grid, Snap, Help | B | **Taken**; Grid and Snap leave the annotation rail |
| Annotation rail: four tools only, Excalidraw's island look, tooltips with name, shortcut and first step; an instruction line while a tool is active ("Pick the first point… Esc to cancel"); "Not to scale" reminder beside dimension entry | A, B | **Taken** |
| Renumber balloons next to balloon options, with a preview | B | **Taken** |
| Menu: icons on every item, groups Board, Insert, Output, View, Help; same row height and shortcut column as Excalidraw's; button named "Main menu" | A, B | **Taken**; "Reset the canvas" removed (Q7) |
| Toasts bottom-centre above the bottom row, never over the toolbar or the next action, with an action ("Undo", "Export PDF") | A, B | **Taken** |
| First-use cue on a blank board: "Start drawing anywhere. Add a sheet when you want a PDF." with Add sheet and Insert PDF; gone after the first mark or when dismissed | B | **Taken**; keeps HOME-3 |
| Insert PDF visible (menu Insert group, the cue, the dock's Sheets tab) | B | **Taken** |
| Explorer beside the canvas and quick open (Ctrl+P) | C | **Taken, pending Q5** |
| Breadcrumb in the document island reveals the folder in the Explorer | C | **Taken** |

### 4.3 Sheets, output and backup

| Item | From | Decision |
| --- | --- | --- |
| One "Sheets (n)" entry replacing "+ Sheet" and "Sheets", with Add sheet and Fit to drawing inside; Fit explains why it is unavailable on an empty board | B | **Taken** |
| Paper as compact chips (A3 · L) with live dimensions and a small paper picture | A, B | **Taken** |
| Title strip shows where it comes from: "Project default · Minimal", Override, Reset to project default; Drawn by previewed on the strip | B | **Taken** (TTL-3 already asks the author once) |
| One readiness check for issue and export: empty → "Draw something or insert a PDF"; no sheet → Fit to drawing or Place sheet; ready → preview | B | **Taken** |
| Name the artifact before committing: "Download draft PDF" vs "Issue revision…"; issue review shows number, revision, pages, file name, change note | B | **Taken** (REV-2's preview stays the core of it) |
| Revisions history rows: label, date, sheet count, "Download issued PDF"; current work shown as "Working draft" | B | **Taken** |
| "Print preview" that shows what outside the sheet is left out | B | **Taken** inside the issue and draft preview (SHT-3, SHT-6 already flag crossings) |
| Toast after issue with "Export PDF" | A | **Taken** |
| Backup dialog: one primary "Download backup ZIP", a Folder mirror section, one "Import backup" menu (ZIP or folder), × in the header | A, B | **Taken** |
| Revoked folder permission offers Reconnect or Download ZIP | B | **Taken** (today: "click to resume") |
| Import summarises what will be created before writing | B | **Already done** (D-035 preview); its wording is checked |
| "Move to Trash" everywhere, with the 30-day period in the confirmation and the Undo toast | B | **Taken** |

### 4.4 Home and organising

| Item | From | Decision |
| --- | --- | --- |
| Two panes: navigation left (Recent, All boards, projects, Trash, Backup and storage), boards right | A, B | **Taken.** The left pane is the Explorer itself (§6) |
| Recent, a project and search results are views of one collection; grid or list; sort by recency first; view and scroll kept when coming back | B | **Taken** |
| Cards with a thumbnail, number, revision or draft chip, short date (full date in tooltip) | A, B | **Taken, pending Q6** |
| Blank board card: paper outline and "No drawing yet"; one board: one card and "Continue drawing" | B | **Taken** |
| List view as a drawing register: number, title, project, latest issue, its date, draft state, last opened | B, C | **Taken** |
| Search: result count, Clear, highlight the match, label drawing-text matches | B | **Taken** |
| Ctrl+K to search; quick filters (All, Issued, Draft changes) | A | **Taken** |
| Single-row header: search, Open file, Quick sketch; backup and Trash move to navigation | A, B | **Taken** |
| Theme switch (Light, Dark, System) on Home | A | **Taken** |
| Anchored menus for row actions; dialogs only for forms and confirmations | A, B | **Taken** |
| New project: name first, defaults grouped under "Drawing defaults", live sample of the first number and the strip | B | **Taken** |
| Visible "New board" inside a project, with destination and suggested number shown | B | **Taken** |
| Move dialog offers "New folder" when there is nowhere to go; focus and Escape fixed | B | **Taken** (bug) |
| Land first-time users on Home with a sample template | A | **Not taken**: HOME-3, and templates are PRD future scope. The first-use cue (B) does that job |
| "Remember Drawn by" | A | **Already done** (TTL-3) |

### 4.5 Quality checks

| Item | From | Decision |
| --- | --- | --- |
| Collision test at fixed viewports with every panel state | A, C | **Taken** (`ui-zones.spec.ts`) |
| 70-character titles at 1440, 1280 and 1024 px with the dock open | B | **Taken** in the zone test |
| Contrast 4.5:1 for text, 3:1 for control outlines, both themes; 200 % zoom | B | **Taken** (automated) |
| Keyboard walk through Home, Move, Sheets, Library: visible focus, Escape order, focus return | B | **Taken** |
| Backup round trip: back up, restore into a clean profile, compare boards, revision labels and PDFs; a disconnected mirror | B | **Taken** (automated e2e) |
| Five first-time users: find a board, mark up a PDF, make a draft; four unaided, no accidental issue | B | **Taken as a manual check** at U3 with colleagues |
| Screens at 768 and 390 px | B | 768 (upright iPad) **taken**; 390 is a phone, which the PRD excludes |

## 5. Design system and layout

### 5.1 Tokens

`src/ui/tokens.css` becomes the only place that defines look values, in three layers:

- **Base**: font (Assistant, then `system-ui`); type scale 12/16, 14/20, 18/24, 24/32; spacing
  4/8/12/16/24; radius `sm` 8 (controls), `md` 12 (panels, dialogs); control height 36 fine /
  40 fields / 44 coarse (Q1); focus ring 2 px with a 2 px gap; z-index scale; motion 120–180 ms,
  none with reduced motion.
- **Semantic**: `--tb-surface`, `--tb-island-bg`, `--tb-island-shadow`, `--tb-text`,
  `--tb-text-muted`, `--tb-border`, `--tb-accent`, `--tb-selected-bg`, `--tb-selected-fg`,
  `--tb-ok` (saved), `--tb-attention` (draft, warnings), `--tb-danger`. Inside `.excalidraw` each
  reads an Excalidraw variable with a fallback; outside, the fallbacks equal Excalidraw's light
  and dark values. `--tb-ok` and `--tb-attention` are our own, checked for AA in both themes.
- **Layout**: `--tb-dock-w`, `--tb-bar-h`, `--tb-safe-top`, `--tb-safe-bottom` (§5.3).

### 5.2 Icons

One set drawn for this repo in `src/ui/icons.tsx` on Excalidraw's grid. Phase 13 delivers every
icon this plan needs, so parallel phases do not edit the file at the same time: home, folder,
folder-open, project, board, sheet, sheets, revision, issue, draft, PDF, download, export, import,
insert-PDF, backup, mirror, reconnect, storage, trash, restore, rename, move, duplicate,
new-folder, new-board, new-project, search, filter, sort, grid-view, list-view, collapse-all,
reveal, quick-open, explorer, pin, settings, theme-light, theme-dark, theme-system, about,
feedback, keyboard, help, close, more, check, chevron, undo, warning, info, lock, grid, snap,
renumber, style-clean, style-hand-drawn.

### 5.3 Editor zones

```
┌───────────────────────────────────────────────────────────────────────────────┐
│ [≡] [⌂ Project › SP-001 Site plan · Saved ▾]  [Excalidraw tools]  [PDF ▾] [▣] │ top
│                                                              ┌──────────────┐ │
│      first-use cue (blank board only)                  rail  │ dock         │ │
│                                                        Dim   │ Library      │ │
│                     canvas                             Lead  │ Sheets (2)   │ │
│                                                        Cloud │ Revisions    │ │
│                    toasts (bottom-centre)              Ball  │ Find         │ │
│ [− 100% +] [↶ ↷]                       [Clean|Hand] [Grid] [Snap] [?]       │ │ bottom
└──────────────────────────────────────────────────────────────┴──────────────┘
```

- **Top-left**, after Excalidraw's menu button: the document island: Home; breadcrumb (project
  omitted for Unfiled); number and title; status with its popover. Parts shorten from the left
  (project first, then title; never the number) before the island would reach the toolbar.
- **Top-centre**: Excalidraw's toolbar, untouched. Nothing of ours is placed there.
- **Top-right**: the PDF output menu and the dock launcher (Excalidraw's sidebar trigger).
- **Right**: the dock, 320–360 px, docked (the canvas narrows) when there is room and pinned,
  otherwise an overlay with a close button. Opening or closing it never moves the drawing while a
  pointer is down.
- **Right edge**: the annotation rail, 12 px left of the dock (`right: calc(var(--tb-dock-w) +
  12px)`).
- **Bottom-left**: Excalidraw's zoom and undo. **Bottom-right**: style, grid, snap, then
  Excalidraw's help. Toasts are centred above the bottom row; banners (reminder, read-only) under
  the top row.
- **Upright iPad** keeps the row of its own above Excalidraw's bottom tools (D-041), with the
  document island's status and the view group in it.

`tests/e2e/ui-zones.spec.ts` measures every Triya Board surface and Excalidraw's toolbar, menu,
zoom, undo, help and sidebar, and fails on any overlap, at 1920×1080, 1440×900, 1280×800,
1024×768, 1180×820 (iPad landscape) and 768×1024 / 820×1180 (iPad upright), with a 70-character
title, the dock closed and open on each tab, a toast and a banner showing.

### 5.4 Escape and focus

Escape closes, in order: a menu or popover, a dialog, the dock (unless pinned), then cancels an
annotation tool. Focus goes into a dialog or dock (its heading or first useful control), stays
inside a dialog, and returns to the control that opened it. Hidden panels are out of the tab
order. Exclusive choices are radio groups; independent settings are switches.

## 6. The Explorer (folder tree)

The data model already does what an IDE tree needs: projects hold folders nested to any depth,
which hold boards (ORG-1); moves of boards and of whole folders are single transactions (ORG-2);
deletes go to the Trash with their contents. What is missing is the way it is used: every action
is a "…" button, a bottom action sheet and a centred dialog.

### 6.1 What it shows

- Projects as roots (Unfiled first), folders, boards. Folders before boards.
- Board rows: number, title, and a small chip for the latest revision (`Rev A`) or draft state.
- Counts on folded folders. The board open in the editor is highlighted.
- Order: **automatic, like VS Code** (natural name order; boards by number then title), with a
  sort switch: name, number, last changed (Q3). No manual order, so no format change.
- Folding is remembered (exists: `settings.collapsedTreeNodes`).

### 6.2 How it is used

| Action | Mouse and keyboard | Touch and pencil |
| --- | --- | --- |
| Open a board | Click, Enter | Tap |
| Fold or unfold | Chevron, ← / → | Tap the chevron |
| Select several | Ctrl/Cmd-click, Shift-click, Shift+↑/↓ | "Select" button, then check boxes |
| New folder, board, project | Toolbar, row menu, a visible "New board" in each project | Same |
| Name a new item | Inline field in place; Enter keeps, Esc cancels | Inline field with ✓ and × |
| Rename | F2, row menu | Row menu, Rename |
| Move | Drag and drop; Ctrl+X then Ctrl+V; "Move to…" | Long-press and drag; "Move to…" (kept; works for many items, offers "New folder") |
| Delete | Delete key, row menu: "Move to Trash" | Row menu, selection bar |
| Row menu | Right-click, Shift+F10, "…" | "…" (always visible), long-press |
| Undo the last tree change | Ctrl+Z in the tree, toast "Undo" | Toast "Undo" |
| Find in the tree | Type-ahead, filter box | Filter box |
| Collapse all, reveal current board | Toolbar | Toolbar |

Keyboard follows the WAI-ARIA tree pattern (roving focus, `aria-expanded`, `aria-selected`,
`aria-level`). Drag and drop uses pointer events, not the HTML drag API, so mouse, finger and
pencil behave the same on iPad Safari: a mouse drag starts after 6 px, a touch drag after a
400 ms long-press; a ghost shows the item or "3 items"; the target is highlighted; a hovered
folder opens after 600 ms; the list scrolls near its edges; an invalid target says "not
allowed"; Esc or a drop outside cancels.

### 6.3 Rules that keep it robust

- **One transaction per user action**, however many items (`organise.move(items, to)`,
  `trash.trashMany(items)`). Everything moves or nothing does.
- **Checked twice**: the pure planner (`core/tree.ts`) refuses invalid moves before anything is
  written, and storage checks again inside the transaction against fresh data, since another
  window may have changed the tree. A refused move says why and changes nothing.
- **Number clashes warn, never block** (ORG-3, DOC-3): one toast lists them.
- **Revision history and labels travel** with boards (ORG-3, REV-10).
- **Undo is a real inverse**: a move is undone by moving back; a delete by restoring its Trash
  entry. The last 20 actions of the session.
- **Names**: trimmed, never empty, at most 120 characters, no control characters. A second folder
  with the same name in one place is refused, as a file system would. Existing duplicates stay.
- **Every change goes through `trackChanges`**, so the backup status and the folder mirror follow.
- **Live in every window**: the tree updates while visible when another window changes it
  (fixes the Phase 2 known issue), through the existing `triya-changes` channel.
- **Scale**: virtualised rows. 5 000 boards in 1 000 folders, 20 deep, open in under 200 ms; each
  key or drag step stays under one frame on the development machine.
- **Broken data** (a lost parent, a cycle) still shows at the project's root and can be moved.

### 6.4 Where it lives

`src/features/explorer/` (component, controller, keyboard and drag), pure planners in
`src/core/tree.ts` and `src/core/explorer/`, many-item operations in `src/storage`. It replaces
`ProjectTree` and the action sheet on Home and is reused in the editor (Phase 21). Lazy: Home is
already its own chunk, and in the editor the Explorer loads on first use.

## 7. Phases and parallel threads

Numbering continues after Phase 12. Each phase is one PR in one thread, through auto-merge.

| # | Phase | Track | Depends on |
| --- | --- | --- | --- |
| 13 | [Design foundation](phases/phase-13-design-foundation.md) | — | — |
| 14 | [Editor layout](phases/phase-14-editor-layout.md) | Editor | 13 |
| 15 | [The dock: Sheets and Library](phases/phase-15-dock.md) | Editor | 14 |
| 16 | [Explorer core](phases/phase-16-explorer-core.md) | Explorer | 13 |
| 17 | [Explorer drag and drop](phases/phase-17-explorer-drag-drop.md) | Explorer | 16 |
| 18 | [Board thumbnails](phases/phase-18-thumbnails.md) | Data | 13 |
| 19 | [Home workspace](phases/phase-19-home-workspace.md) | Home | 16, 18 |
| 20 | [Output and safety](phases/phase-20-output-and-safety.md) | Editor | 15 |
| 21 | [Explorer in the editor, quick open](phases/phase-21-explorer-in-editor.md) | Explorer | 15, 16 |
| 22 | [Consistency pass and 1.1 readiness](phases/phase-22-polish.md) | — | all |

```
              ┌─ 14 Editor layout ── 15 Dock ──┬── 20 Output and safety ──┐
13 ──U1────── ┼─ 16 Explorer core ─┬─ 17 Drag ─┼── 21 Explorer in editor ─┼── 22 ──U3
              │                    └─ 19 Home ─┤                          │
              └─ 18 Thumbnails ────────────────┘                          │
                                              U2 after 15 and 17
```

| Wave | Threads in parallel | Each starts when |
| --- | --- | --- |
| 0 | 13 | the plan is approved |
| 1 | 14, 16, 18 | 13 has merged (and U1 is passed, if Q2 is yes) |
| 2 | 15, 17, 19 | 15 after 14; 17 after 16; 19 after 16 and 18 |
| 3 | 20, 21 | 20 after 15; 21 after 15 and 16 |
| 4 | 22 | everything has merged |

### 7.1 Rules for parallel threads

These add to AUTODRIVE.md for this cycle.

- **Who starts threads.** The project coordinator starts each phase thread when the phases it
  depends on have merged. A thread never starts another phase.
- **File ownership.** Each phase file lists the folders it owns under "Owns". Touching another
  phase's folders is limited to what the phase file names.
- **Shared files.** `src/ui/tokens.css`, `src/ui/icons.tsx` and `src/ui/kit/` are finished in
  Phase 13; later phases may add to them in a separate small commit (a new token or icon), never
  reshape them. In `STATUS.md` and `REQUIREMENTS.md` a phase edits only its own rows and its own
  known-issue lines.
- **Reserved decision numbers**, so parallel PRs do not collide: D-044 to D-049 for this plan and
  fixes between phases; Phase 13 D-050–D-054; 14 D-055–D-059; 15 D-060–D-064; 16 D-065–D-069;
  17 D-070–D-074; 18 D-075–D-079; 19 D-080–D-084; 20 D-085–D-089; 21 D-090–D-094;
  22 D-095–D-099.
- **Before the last push**: merge the latest `main` into the branch (no rebase, no force-push),
  run `npm run check` and the e2e specs of what was touched, push, enable auto-merge. If GitHub
  then reports a conflict, merge `main` again.
- **Size budget** is shared: a phase that adds to the shell names its cost in the PR. If two
  parallel phases together would pass 85 kB, the later one moves code out.
- **Screenshots**: every UI phase saves screenshots of what it changed (desktop light and dark,
  iPad landscape and upright) in `/mnt/project-files/redesign-screenshots/phase-NN/` and shares
  them in the thread.

### 7.2 Gates

| Gate | After | What Shubham checks | Pauses? |
| --- | --- | --- | --- |
| U1 | 13 | The look: a gallery page of every component, the restyled dialogs, light and dark, desktop and iPad | **Yes, if Q2 is yes**: wave 1 waits for "looks right" |
| U2 | 15 and 17 | The editor without collisions; the Explorer by mouse, keyboard and finger | No |
| U3 | 22 | The whole product, a short test with colleagues, then Shubham tags v1.1.0 when he wants it in production | No (release is Shubham's click) |

Checklists are in MILESTONES.md. Staging always shows `main`. Production does not change until
Shubham releases a `v*` tag.

## 8. New requirement IDs

The PRD is not edited. Work beyond it gets IDs of its own, in REQUIREMENTS.md under "Beyond the
PRD: 1.1".

| ID | Summary | Phase |
| --- | --- | --- |
| UI-1 | One token set bound to Excalidraw's variables; no look values outside it | 13 |
| UI-2 | Shared component kit used by every Triya Board screen | 13 |
| UI-3 | 36 px controls with a mouse, 40 px fields, 44 px by touch (Q1) | 13 |
| UI-4 | No overlap between surfaces at the seven viewports, any panel state, long titles | 13, 14, 15, 21 |
| UI-5 | Document island: Home, breadcrumb, number and title, status with save popover | 14 |
| UI-6 | PDF output menu top-right; view group bottom-right | 14 |
| UI-7 | Annotation rail: Excalidraw look, one active tool, tooltips, instruction line | 14 |
| UI-8 | Main menu: icons, groups, named; "Reset the canvas" removed (Q7) | 14 |
| UI-9 | Toasts bottom-centre, with action and Undo | 13, 14 |
| UI-10 | First-use cue on a blank board | 14 |
| UI-11 | One dock with one active view; pin; Escape order and focus | 15 |
| UI-12 | Sheets tab: one entry, paper chips with picture, strip inheritance | 15 |
| UI-13 | Library tab: starter first when empty; Add selection needs a selection | 15 |
| UI-14 | One dialog layout; accessible roles; nothing truncated | 13, 15 |
| UI-15 | Output readiness: one check, Download draft PDF vs Issue revision…, issue review | 20 |
| UI-16 | Revisions tab: history rows, Working draft, Download issued PDF | 20 |
| UI-17 | Save and backup popover; backup dialog; Import menu; Reconnect | 20 |
| UI-18 | Home: header, two panes, one collection with views, cards and register, search detail, filters, theme switch | 19 |
| UI-19 | Board thumbnails stored on the device only (Q6) | 18 |
| UI-20 | No blank screen and no theme flash at start-up | 13 |
| UI-21 | Light and dark parity, AA contrast, 200 % zoom, reduced motion | 13, 22 |
| UI-22 | Keyboard shortcuts panel, including the annotation tools | 22 |
| TREE-1 | Explorer rows, chips, counts, highlight, sort switch | 16 |
| TREE-2 | Inline create and rename; visible New board per project | 16 |
| TREE-3 | Multi-select by mouse, keyboard and touch | 16 |
| TREE-4 | Move many in one transaction, clash warning, Undo | 16 |
| TREE-5 | Move many to the Trash in one transaction, Undo, the 30-day period stated | 16 |
| TREE-6 | Keyboard: ARIA tree pattern, cut and paste | 16 |
| TREE-7 | Row menu by right-click, "…" and long-press | 16 |
| TREE-8 | Filter and type-ahead | 16 |
| TREE-9 | Drag and drop by mouse, finger and pencil | 17 |
| TREE-10 | Drop a `.excalidraw` file on a folder to import it there | 17 |
| TREE-11 | Live tree across windows | 16 |
| TREE-12 | 5 000 boards stay responsive | 16 |
| TREE-13 | Duplicate board (Q4) | 16 |
| TREE-14 | Explorer in the editor, breadcrumb reveal, quick open (Q5) | 21 |
| TREE-15 | New project: name first, drawing defaults with a live sample; Move dialog fixed and offers New folder | 16 |

## 9. Word list

Board (not sketch or drawing, except "Quick sketch"). Sheet. Revision, "Rev A". Issue (verb, for
revisions). Working draft; "Draft · since Rev A". "Download draft PDF", "Download issued PDF".
Project, folder. "Move to Trash", "Restore", "Empty Trash". "Saved in this browser". Backup,
folder mirror. Sentence case everywhere. "…" only on items that open a dialog or ask for more.

## 10. Questions for Shubham, answered

Shubham approved the plan on 2026-12-14 with every default below ("Plan is approved with your
defaults"). The right-hand column is therefore the decision.

| # | Question | Decision (the default) |
| --- | --- | --- |
| Q1 | Control size: 36 px with a mouse and 44 px by touch (both audits lean this way), or 44 px everywhere? | 36 / 40 fields / 44 touch. Changes the "44 px everywhere" line in CLAUDE.md, and the touch audit runs where touch is the input |
| Q2 | Pause after Phase 13 until you have approved the new look (gate U1)? | Yes, only there |
| Q3 | Tree order: automatic (name, number or last changed) like VS Code, or manual drag-to-reorder? | Automatic. Manual order needs a stored order on boards and can come later |
| Q4 | Add "Duplicate board" (a copy with a fresh history and the next free number)? | Yes |
| Q5 | Explorer inside the editor and Ctrl+P quick open? | Yes |
| Q6 | Keep a small picture of each board on the device for Home (about 10–30 kB each, not in backups or the mirror)? | Yes |
| Q7 | Remove Excalidraw's "Reset the canvas" from the menu? | Yes |
