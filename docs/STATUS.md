# Status

The single place that says where development stands. Every phase PR updates this file.

**Next:** the first production release, `v1.0.0` (Shubham makes the tag and runs Release,
[DEPLOY.md](DEPLOY.md) §6), then Phase 22 ([REDESIGN.md](REDESIGN.md) §7). Phases 13 to 21 have
landed; Phase 15 (the dock) and Phase 17 end at gate U2, which is waiting for
Shubham's look (it does not pause anything). From his first look at U2 (2026-12-15), the
Explorer now follows a desktop file explorer's rules (D-048): New folder makes siblings, a click
chooses and the chevron folds, indent guides, drops on the open space under the tree.

Before that cycle: gate M4, the hands-on check before the private trial
([#21](https://github.com/Triya-Labs/Triya-Board/issues/21)). Every phase of the first plan has
landed; `package.json` says 1.0.0, the version the first release ships. Gates M1, M2 and M3 are
still open for Shubham's hands-on check.

## Phases

Status values: `not started`, `in progress`, `done`, `blocked`.

| # | Phase | Status | PR | Merged |
| --- | --- | --- | --- | --- |
| 0 | [Foundation](phases/phase-00-foundation.md) | done | [#2](https://github.com/Triya-Labs/Triya-Board/pull/2) | 2026-12-05 |
| 1 | [Storage core](phases/phase-01-storage-core.md) | done | [#3](https://github.com/Triya-Labs/Triya-Board/pull/3) | 2026-12-05 |
| 2 | [Projects, home, trash, search](phases/phase-02-projects-home.md) | done | [#6](https://github.com/Triya-Labs/Triya-Board/pull/6) | 2026-12-05 |
| 3 | [Sheets](phases/phase-03-sheets.md) | done | [#8](https://github.com/Triya-Labs/Triya-Board/pull/8) | 2026-12-05 |
| 4 | [Title strip](phases/phase-04-title-strip.md) | done | [#10](https://github.com/Triya-Labs/Triya-Board/pull/10) | 2026-12-05 |
| 5 | [Revisions](phases/phase-05-revisions.md) | done | [#11](https://github.com/Triya-Labs/Triya-Board/pull/11) | 2026-12-06 |
| 6 | [PDF export](phases/phase-06-pdf-export.md) | done | [#14](https://github.com/Triya-Labs/Triya-Board/pull/14) | 2026-12-06 |
| 7 | [PDF page insert](phases/phase-07-pdf-insert.md) | done | [#15](https://github.com/Triya-Labs/Triya-Board/pull/15) | 2026-12-06 |
| 8 | [Open format, backup, storage status](phases/phase-08-format-backup.md) | done | [#16](https://github.com/Triya-Labs/Triya-Board/pull/16) | 2026-12-06 |
| 9 | [Folder mirror](phases/phase-09-folder-mirror.md) | done | [#18](https://github.com/Triya-Labs/Triya-Board/pull/18) | 2026-12-06 |
| 10 | [Annotation tools](phases/phase-10-annotations.md) | done | [#19](https://github.com/Triya-Labs/Triya-Board/pull/19) | 2026-12-06 |
| 11 | [Library](phases/phase-11-library.md) | done | [#20](https://github.com/Triya-Labs/Triya-Board/pull/20) | 2026-12-07 |
| 12 | [Tablet, performance, release readiness](phases/phase-12-release.md) | done | [#22](https://github.com/Triya-Labs/Triya-Board/pull/22) | 2026-12-07 |
| 13 | [Design foundation](phases/phase-13-design-foundation.md) | done | [#31](https://github.com/Triya-Labs/Triya-Board/pull/31) | 2026-12-14 |
| 14 | [Editor layout](phases/phase-14-editor-layout.md) | done | [#35](https://github.com/Triya-Labs/Triya-Board/pull/35) | 2026-12-14 |
| 15 | [The dock: Sheets and Library](phases/phase-15-dock.md) | done | [#42](https://github.com/Triya-Labs/Triya-Board/pull/42) | 2026-12-14 |
| 16 | [Explorer core](phases/phase-16-explorer-core.md) | done | [#34](https://github.com/Triya-Labs/Triya-Board/pull/34) | 2026-12-14 |
| 17 | [Explorer drag and drop](phases/phase-17-explorer-drag-drop.md) | done | [#36](https://github.com/Triya-Labs/Triya-Board/pull/36) | 2026-12-14 |
| 18 | [Board thumbnails](phases/phase-18-thumbnails.md) | done | [#33](https://github.com/Triya-Labs/Triya-Board/pull/33) | 2026-12-14 |
| 19 | [Home workspace](phases/phase-19-home-workspace.md) | done | [#38](https://github.com/Triya-Labs/Triya-Board/pull/38) | 2026-12-14 |
| 20 | [Output and safety](phases/phase-20-output-and-safety.md) | done | [#40](https://github.com/Triya-Labs/Triya-Board/pull/40) | 2026-12-14 |
| 21 | [Explorer in the editor, quick open](phases/phase-21-explorer-in-editor.md) | done | [#41](https://github.com/Triya-Labs/Triya-Board/pull/41) | 2026-12-14 |
| 22 | [Consistency pass and 1.1 readiness](phases/phase-22-polish.md) | not started | | |

## Milestone gates

Status values: `not reached`, `waiting` (issue open, Shubham to check), `passed`.

Since 2026-12-05 a gate no longer pauses development (DECISIONS D-002): the gate issue is opened
with its checklist and the next phase starts anyway. A gate stays `waiting` until Shubham has
checked it.

| Gate | After phase | Status | Issue | Passed on |
| --- | --- | --- | --- | --- |
| M1 | 2 | waiting | [#5](https://github.com/Triya-Labs/Triya-Board/issues/5) | |
| M2 | 6 | waiting | [#13](https://github.com/Triya-Labs/Triya-Board/issues/13) | |
| M3 | 9 | waiting | [#17](https://github.com/Triya-Labs/Triya-Board/issues/17) | |
| M4 | 12 | waiting | [#21](https://github.com/Triya-Labs/Triya-Board/issues/21) | |
| U1 | 13 | passed | [#30](https://github.com/Triya-Labs/Triya-Board/issues/30) | 2026-12-14 |
| U2 | 15, 17 | waiting | [#43](https://github.com/Triya-Labs/Triya-Board/issues/43) | |
| U3 | 22 | not reached | | |

## Deploys

Since 2026-12-13 hosting is Cloudflare Workers (DECISIONS D-042, [DEPLOY.md](DEPLOY.md)):
`main` deploys to staging, pull requests to previews, and production changes only through
**Actions → Release**.

- Staging (https://triya-board-staging.openengtools.com): live since 2026-12-14, deployed by every
  push to `main` that changes the app, after the whole suite passed. PR previews work too.
- Production (https://triya-board.openengtools.com): not released yet. Releases run only from a
  `v*` tag (D-042); the first will be `v1.0.0`, and its Release run creates the production Worker
  and its custom domain.
- Shubham decided on 2026-12-05 that missing deploys do not hold up any phase.

## Fixes from hands-on use

Small fixes between phases (AUTODRIVE §6). They do not change a phase's status.

- 2026-12-15, from Shubham's staging check: Snap catches line, arrow and annotation ends on the
  shapes nearby with a mark (D-110); Shift holds lines, arrows, dimensions and leaders exactly
  level or upright (D-111); Clean and Hand-drawn also set corners and restyle the selection
  (D-112); the view group's controls have tooltips that say what they do (D-113).
- 2026-12-15, from the same check: Triya Board's own help page at `/help/`, opened in a new tab
  from the editor's help button, the canvas menu, Home and About, with pictures of the app; it
  works offline. Excalidraw's own help stays as "Keyboard shortcuts" and a reference link, and
  "Send feedback" is "Report bugs" (HELP-1 to HELP-4, D-100 to D-102, PR
  [#49](https://github.com/Triya-Labs/Triya-Board/pull/49)). Its pictures are retaken with
  `npm run help:shots` (not in CI): a later change to a screen they show leaves them stale until
  someone does.
- 2026-12-15, from Shubham: "Insert PDF pages…" is also the first entry of the toolbar's More
  tools menu, where people look for a way to bring something in; the first-use cue no longer
  covers that menu on a blank board (IN-1, D-115). The help page says where to find it.

## Blocked

Nothing.

## Known issues

Defects found but not yet fixed. One line each, with the phase that found it.

- `npm audit` lists advisories in packages that Excalidraw 0.18.1 depends on (Mermaid, nanoid).
  They cannot be changed without altering the pinned library. The Mermaid dialog is hidden and the
  CSP blocks any off-origin request. Review when Excalidraw is next upgraded. (Phase 0)
- On a warm reload of an existing board the canvas appears about 15 to 20 ms after bare
  Excalidraw's does (about 85 ms against 68 ms on the development machine; Phase 0 measured 79 ms).
  The PERF-1 guard measures cold starts, where the two are level. (Phase 1)
- A board opened in a second window shows Excalidraw's editing tools for a moment, until the lock
  has answered and the window turns read-only. The drawing is not on screen yet in that moment
  and nothing can be saved from it. (Phase 1)
- The Trash list (not the home screen's tree, which follows other windows while in view since
  Phase 16) that is open in a second window is brought up to date when that window is next
  shown, not while it is in view. (Phase 2)
- The Trash screen removes an expired item at the next start of the app or the next daily check,
  so an item can be listed as "about to be removed" for up to a day. (Phase 2)
- Changes made since the canvas was last quiet for half a second can be lost when the page is
  reloaded or closed at once. The autosave waits for 500 ms without a change, with no upper limit
  while changes keep coming (a test lost two sheets placed within a second), and the save that is
  started when the page goes away does not always finish. Seen in tests that changed the drawing
  and reloaded at once; the autosave itself is from Phase 1. Leaving a board through Home, handing
  it to another window, and "Reload to update" (Phase 12) wait for the save and are not affected.
  (Phase 3)
- A stored board with a large drawing is on the canvas a little later than the same drawing in
  plain Excalidraw: with three sheets and 500 shapes about 260 to 290 ms against 240 to 260 ms
  on a cold start on the development machine. The Phase 2 build was no faster with the same
  board, so this is the storage read of Phase 1 and not the sheets, whose code is fetched after
  the first paint. The second PERF-1 check holds it to +10 %. (Phase 3)
- On the very first visit the app downloads everything for offline use (about 27 MB) once the
  canvas is up. Drawing in the seconds that takes does more work per frame than later: on the
  development machine about 10 % more than plain Excalidraw, against 10 to 20 % less afterwards.
  The drawing check measures later visits (D-043). (Phase 12, found 2026-12-13)
- Until a board is issued, the date on its title strip is today's date. A board opened on a later
  day has the date rewritten on every strip, which saves its draft once without the person having
  changed anything. From its first revision on the strip shows the date of issue and this no
  longer happens. (Phase 4)
- A title strip appears a moment after its sheet when the font for its text has not been fetched
  yet (a cold start with an empty cache). It is not stored until it is there. (Phase 4)
- The app shell is at 84.8 kB of its 85 kB size budget (3.5 of 4 kB CSS) after Phase 15 added the
  dock; Phase 13 added the design tokens, the start-up skeleton and the theme script, and Phase 12
  had moved the board's tools and the background services out of it. Anything new on the home
  screen or the editor should still be loaded on demand. (Phase 4 to Phase 11; Phase 12; Phase 13;
  Phase 15)
- Revisions issued before Phase 6 keep the PDF they were issued with: one picture per sheet
  (`pdfEngine` `raster-1`), whose text cannot be selected. Stored PDFs are records and are never
  made again; issuing the board again gives a vector PDF. (Phase 5, Phase 6)
- A PDF is handed over as a download. On an iPad that is Safari's download sheet; there is no
  share sheet or "open in" yet. Checked by hand at gate M2. (Phase 5)
- A withdrawn revision that is restored from the Trash while its board is open in another window
  shows in that window (list, strip, banner) when the board is next opened. A replaced draft is
  not restored at all while a window is editing its board; the Trash asks for the board to be
  closed first. (Phase 5)
- Text that the PDF holds as a picture with its text underneath (emoji, Arabic, Hebrew, letters
  with combining marks) is found by a search and can be copied, but for Arabic and Hebrew the
  order in which the copied characters arrive depends on the PDF reader. Drawing those scripts
  as real vector text needs shaping the engine does not do. (Phase 6)
- The first text typed after the app starts can keep a box that is too narrow or too wide: it is
  measured before its font has arrived, and Excalidraw 0.18.1 does not measure it again when the
  font does. The text itself is drawn in full, on the canvas and in the PDF; only the selection
  box and anything centred on it are off, until the text is edited again. Seen in the Phase 6
  tests; the font loading is Excalidraw's own. Fetching the default font once the canvas is up
  would avoid it and is not done yet. (Phase 6)
- A casual export (a board without sheets) is marked DRAFT like every PDF of unissued work.
  Whether it should be is asked at gate M2. (Phase 6)
- The issue preview is zoomed with its buttons; there is no pinch gesture inside it. (Phase 6)
- The fidelity suite does not notice a dash pattern lost on a single thin line, and it knows
  only how pdf.js draws a PDF, in Chromium. TESTING.md, "PDF fidelity", lists what it does not
  see. (Phase 6)
- The fidelity suite's ink check (30 %) does not by itself notice text at 26 px instead of 20 on
  GitHub's runner; the text check does (6 pt off against 0.5 pt), and that seeded defect now rests
  on it. Shubham chose this on 2026-12-06 (D-031). (Phase 6)
- A new stamp goes to the bottom-right corner of its sheet, where many drawings have their own
  title block, so it often covers part of it until it is dragged to a clear spot. (Phase 7)
- An inserted page is a picture of the page: its text cannot be searched or selected on the canvas
  or in an issued PDF, and pages of A2 or larger are drawn at less than 300 DPI (A1 at 147). This
  is the PRD's design (non-goal, IN-7); cropping a region gives the full 300 DPI. (Phase 7)
- The 16.7-megapixel picture limit for inserted pages is the classic iPad Safari canvas ceiling,
  assumed and not yet tried on a real iPad. Checked at gate M3. (Phase 7)
- The fidelity suite reads PDFs with pdf.js, which puts the edges of a picture on whole pixels. A
  page-sized picture on paper that is not a whole number of pixels (A4 at the suite's 2 px per
  point) then differs by a fraction of a pixel along long lines. The PDF insert scenes use Letter
  and Tabloid for this reason (D-033, TESTING.md). (Phase 7)
- Where there is no save picker (Safari, iPad) an export is a download. The app cannot tell
  whether the file was kept, so a full export counts as a backup as soon as it has been handed
  over. (Phase 8)
- An export compresses on the main thread. PDFs and pictures are stored as they are, so only
  drawings are deflated, but a very large board can hold the screen for a moment; progress is
  shown between boards. (Phase 8)
- An import reads the whole zip into memory before it checks and writes it, so a zip of several
  hundred megabytes may be too much for an iPad. Files over 1 GB are refused. (Phase 8)
- The storage meter and the reminder have been tried only with a mocked estimate and clock. What
  iPad Safari really reports as its quota, and how it changes, is checked at gate M3. (Phase 8)
- The folder mirror never reads the folder: a file someone deletes or changes there by hand is
  put right only when its board next changes. Unlinking and linking the folder again does not
  help either, because the bookkeeping file stays in the folder; deleting `.triya-mirror.json`
  makes the next run write everything again. (Phase 9)
- The mirror has been tried only on the browser's private file system, with the permission
  answers played by the tests. The real folder picker, a browser restart and folders that a cloud
  drive syncs are checked at gate M3. (Phase 9)
- On Windows and macOS a board renamed by a change of capital letters only keeps its folder's old
  spelling in the mirror; the file inside gets the new name. (Phase 9)
- The mirror is written by one window of the app. When that window is a background tab, Chrome
  slows its timers, so a change can take a little longer than the usual two seconds to reach the
  folder. (Phase 9)
- A dimension's label is placed by Excalidraw when it draws the arrow, so the label's stored `x`
  and `y` stay where it was made when the arrow is moved. It is drawn in the right place, on the
  canvas and in the PDF, and plain Excalidraw places it the same way. (Phase 10)
- A balloon whose number is typed over with something long (`7A`, `12B`) wraps it inside the
  circle, which is sized for the number it was given. Making the circle larger by hand fixes it.
  (Phase 10)
- A new balloon takes the highest number on the board plus one, not the lowest free one, so after
  a deletion the gap stays until "Renumber balloons" closes it (the phase file's rule). (Phase 10)
- The library is exported as a download, also where the browser has a save picker; the file is
  small. (Phase 11)
- Excalidraw's own "Add to library" (in its canvas menu on a right-click) still works and its
  item lands in My library, named after its text, but only the panel's "Add selection" is offered
  by touch. (Phase 11)
- On an iPad held upright the canvas ends above the board's own row, so it is 68 px shorter
  than the screen (Shubham's choice, D-041). (Phase 12)
- The sheet-edge dimming is off the screen while a stroke is drawn or the view panned, and comes
  back when the pointer is lifted (D-041). (Phase 12)
- The drawing check compares main-thread work per frame in headless Chromium. How drawing feels
  next to excalidraw.com on a real machine and on an iPad is checked by hand at gate M4.
  (Phase 12)
- With the frame rate unlocked, a headless Chromium with software compositing takes about 10 %
  longer per freehand frame in Triya Board than in plain Excalidraw (about 3.8 ms against 3.4),
  with the same main-thread work: its software compositor has more of Triya Board's own controls
  to put on screen. A real GPU does not do this work on the CPU. (Phase 12)
- The installed-app checks (install prompt, Home Screen icon, "New quick sketch" shortcut) are
  automated only as far as Chrome's own installability report; installing for real is checked
  at gate M4. (Phase 12)
- The build carries strings with other sites' addresses from Excalidraw and its dependencies (its
  collaboration, library, AI and embed endpoints, documentation links, Mermaid and Chevrotain
  error messages). None is ever requested: the features are removed, the Content Security Policy
  allows only the app's own origin, and the egress test fails on any request. The list is in the
  Phase 12 pull request. (Phase 12)
- The board's own tools (sheet, revision and annotation controls, the library panel) now arrive in
  one chunk after the first paint, about 40 to 50 ms later than the sheet tools alone did in
  Phase 11 on the development machine. Start-up to a drawable canvas is unchanged. (Phase 12)
