# Decision log

Short records of choices that shape the build. Newest at the bottom. A session that makes or
changes a design choice adds an entry in the same PR.

Format: number, date, decision, why, and what would make us revisit it.

---

### D-001 · 2026-12-05 · The three PRD open items

Shubham was shown these defaults on 2026-12-05. They are constants in `core/limits.ts` and can be
changed at any time.

- **STO-7 is kept.** The app is live on its final URL from the trial onward, so real boards will
  pass through format changes.
- **STO-5 levels:** warning at 70 % of the browser's storage quota, critical at 90 %.
- **IN-7 cap:** render at 300 DPI, limited to 16.7 megapixels per image. A3 ≈ 294 DPI,
  A2 ≈ 208, A1 ≈ 147, A0 ≈ 104.

The 16.7-megapixel figure is the long-standing iPad Safari canvas ceiling. It puts A3 at 294 DPI
instead of a round 300, which is the price of one policy for all devices. Revisit if milestone M3
shows current iPads allow more, or cannot handle this much.

### D-002 · 2026-12-05 · Merging and gates

Decided by Shubham. Phase PRs auto-merge when required checks pass. Development pauses at four
milestone gates (M1–M4) for hands-on checks. See AUTODRIVE.md and MILESTONES.md.

**Changed by Shubham later the same day:**

- "Don't wait for cloudflare deployment, continue autodrive phase after phase." A missing or
  skipped deploy never holds up a phase.
- "Don't stop for my hand checks, proceed everything till end." The gates no longer pause
  development. The gate issue is still opened with its checklist, so the hands-on check can be
  done whenever Shubham chooses, and whatever it finds is fixed in a small PR of its own.
- "Use new threads for new phases." Each phase runs in its own session, started after the
  previous phase's PR has merged.

Auto-merge and the required checks are unchanged: nothing merges by hand or past a failing check.

### D-003 · 2026-12-05 · Hosting on Cloudflare Pages

Decided by Shubham. Production at triya-board.openengtools.com, a preview URL for every PR.
Deployment is a direct upload from GitHub Actions, so the build that was tested is the build that
ships.

### D-004 · 2026-12-05 · Excalidraw 0.18.1 as an unmodified, pinned library

PRD §5. All runtime imports go through `src/excalidraw`. Upgrades are deliberate PRs that re-run
the golden suite and the lockdown tests. Revisit only through the PRD's fork fallback, with
Shubham's approval.

### D-005 · 2026-12-05 · IndexedDB (Dexie) for everything, including binaries

One transactional store makes "nothing is lost" provable: a draft, its images and its board row
change together or not at all. It also keeps format upgrades (STO-7) to one mechanism. The Origin
Private File System was considered for binaries and set aside because it cannot join an IndexedDB
transaction. Revisit if large blobs in IndexedDB prove slow or unreliable on iPad at M3.

### D-006 · 2026-12-05 · Sheets are native frames; printing is geometric

A sheet is an Excalidraw frame with metadata, so it degrades to a named frame in plain Excalidraw.
What prints is decided by geometry (bounds intersecting the sheet), not by frame membership,
because SHT-6 defines crossing elements by where they are. Fallback if frames misbehave: a locked
rectangle with the same metadata.

### D-007 · 2026-12-05 · One scene unit is 1/96 inch on paper

An A3 landscape sheet is then about one screenful and default text prints at 15 pt. Sheets may be
scaled up by a factor *k* (derived from the frame's size) for "fit a sheet around my content";
content then prints smaller, with a warning under 7 pt.

### D-008 · 2026-12-05 · PDF engine: jsPDF + svg2pdf.js, with three emitters

Shapes use Excalidraw's own SVG output, so geometry matches the canvas by construction. Text is
emitted directly as real text with embedded fonts. Anything that fails the golden comparison is
rasterised per element. pdf-lib was set aside as unmaintained (last release 2022). A hand-written
renderer was set aside because it would have to reproduce rough.js output exactly.

### D-009 · 2026-12-05 · Revisions before vector PDF, with a raster-first engine

The PRD's build order puts revisions (step 3) before PDF export (step 4), yet REV-4 stores a PDF at
issue. Phase 5 therefore ships correct document assembly with raster page content, and Phase 6
adds vector and text. Each revision records its engine in `pdfEngine`. Stored PDFs are never
regenerated, because they are records.

### D-010 · 2026-12-05 · The open format repeats images in each `.excalidraw` file

Each exported file is a standard, self-contained Excalidraw file, so any one of them opens on its
own. Images are stored once inside the browser but repeated on disk across revisions. Chosen for
"records outlive the tool" over smaller zips.

### D-011 · 2026-12-05 · Deleted personal library items go to the Trash

TRASH-1 does not list them, but product principle 3 covers everything.

### D-012 · 2026-12-05 · Tooling

npm, Vite, React, TypeScript strict, Dexie, Zustand, wouter, fflate, Vitest, Playwright, Biome.
Phase 0 pins exact versions and lists them here.

| Package | Version seen on 2026-12-05 | Pinned |
| --- | --- | --- |
| @excalidraw/excalidraw | 0.18.1 | 0.18.1 (Phase 0) |
| react / react-dom | 19.3.1 | 19.3.1 (Phase 0) |
| vite | 8.4.1 | 8.4.1 (Phase 0) |
| @vitejs/plugin-react | 6.3.1 | 6.3.1 (Phase 0) |
| vite-plugin-pwa | 2.0.0 | 2.0.0 (Phase 0) |
| workbox-window | 7.4.1 | 7.4.1 (Phase 0) |
| typescript | 7.0.2 | 7.0.2 (Phase 0) |
| zustand | 5.1.0 | 5.1.0 (Phase 0) |
| wouter | 3.13.0 | 3.13.0 (Phase 0) |
| vitest | 5.1.2 | 5.1.2 (Phase 0) |
| @playwright/test | 1.65.2 | 1.65.2 (Phase 0) |
| @biomejs/biome | 2.6.10 | 2.6.10 (Phase 0) |
| @types/react / @types/react-dom | 19.3.3 / 19.3.0 | 19.3.3 / 19.3.0 (Phase 0) |
| @types/node | 22.20.7 | 22.20.7 (Phase 0) |
| dexie | 4.4.7 | 4.4.7 (Phase 1) |
| fake-indexeddb | 6.2.9 | 6.2.9 (Phase 1) |
| jspdf | 4.2.1 | when first used (Phase 5) |
| svg2pdf.js | 2.9.0 | when first used (Phase 6) |
| pixelmatch | 8.0.0 | when first used (Phase 6) |
| pdfjs-dist | 6.5.438 | when first used (Phase 5) |
| fflate | 0.8.3 | 0.8.3 (Phase 8) |

### D-013 · 2026-12-05 · Phase 0 tooling details

- **Only what is used is installed.** Phase 0 pins the packages it uses. The others in D-012 are
  pinned, at whatever is then the latest stable version, by the phase that first imports them, so
  the lock file never carries an unused dependency. The table above is updated each time.
- **Node 22** (`.nvmrc`). Scripts under `scripts/` are TypeScript run directly by Node's built-in
  type stripping, so there is no build step for tooling. Revisit before Node 22 leaves
  maintenance (April 2027).
- **Dependency rules are a script, not a Biome rule.** Biome's `noRestrictedImports` cannot tell a
  type-only import from a runtime import, and ARCHITECTURE §3 allows Excalidraw *types* everywhere.
  `scripts/layers.ts` holds the five rules, `scripts/layers.test.ts` proves each one fires, and
  `scripts/lint-layers.ts` runs them as part of `npm run lint`. "No DOM in `src/core`" is a Biome
  `noRestrictedGlobals` override.
- **`npm run check` also runs the size budget** (`npm run size`), after the build.
- **`@/` is an alias for `src/`.**
- **`bench/` and `config/`** are new top-level folders: the plain-Excalidraw page, and build
  configuration shared between Vite and the tests (the CSP).

### D-014 · 2026-12-05 · A font origin guard around the browser's `FontFace`

Excalidraw 0.18.1 declares each of its roughly 230 font faces with two sources: the asset path the
app configures, and a hard-coded fallback on `esm.sh`. The fallback cannot be turned off through
any prop or setting. The CSP stops it from ever being fetched, but the browser still evaluates
every source when a font face is created, so each start produced about 230 CSP violation reports,
and a failed local font would have been retried against the CDN (and blocked).

`src/excalidraw/fontGuard.ts` wraps `window.FontFace` before the library loads and removes
sources on other origins from the list. Excalidraw itself is untouched: no fork, no patch, no
deep import; the app narrows a browser API for its own page. This sits close to the "no
monkey-patching" rule, so it is recorded here and flagged in the Phase 0 PR. The alternative was
to accept the violation reports and exempt them in the egress test, which would have weakened the
test that guards PRV-1. Revisit when an Excalidraw upgrade makes the fallback configurable.

### D-015 · 2026-12-05 · CSP: `script-src 'self' 'wasm-unsafe-eval'`

The baseline policy in ARCHITECTURE §4.3 had no `script-src`, so scripts fell under
`default-src 'self'`, which forbids compiling WebAssembly. Excalidraw compiles WebAssembly that is
already inside the bundle to resize pasted images and to subset fonts, and pdf.js (Phase 7) does
the same for some image formats. Without the permission the image path fell back to slower
JavaScript and logged a violation on every pasted image. `'wasm-unsafe-eval'` allows only that:
JavaScript `eval` and inline scripts stay forbidden, and no origin other than the app's own is
named anywhere in the policy. `config/csp.ts` is the single source; a unit test keeps
`public/_headers` identical to it.

### D-016 · 2026-12-05 · How the editor starts (PERF-1)

The first version of the start-up check measured the editor at about twice plain Excalidraw
(407 ms against 191 ms). Four causes were found and removed; the editor now measures level with
the bench page.

1. **No `React.lazy` + `<Suspense>` for the canvas.** React holds back content that replaces a
   Suspense fallback for about 300 ms to avoid flicker. `<BoardCanvas>` loads the Excalidraw chunk
   itself and renders it the moment it arrives.
2. **A tiny entry script** (`src/main.ts`, under 2 kB) with neither React nor Excalidraw in it. It
   starts the app shell and the canvas chunk downloading at the same time.
3. **Preload hints in `index.html`** for both, written by a small Vite plugin, so the browser
   fetches them while still parsing the page. The canvas hints carry a media query matching
   `isPhoneViewport()`, so phones never download Excalidraw.
4. **The service worker registers after start-up**, one second after the first screen is ready
   (`core/startup.ts`). Registration starts the precache download of about 20 MB, which was
   competing with the first paint.

Also decided here: the service worker uses `clientsClaim`, so the page that installed it is
controlled at once (lazy chunks then work offline in the first session). A new version still
waits for the user; `skipWaiting` only runs when they press "Reload to update".

### D-017 · 2026-12-05 · Lockdown details beyond the ARCHITECTURE table

- "Web Embed" and "Mermaid to Excalidraw" in the extra-tools menu have no prop to remove them and
  share one test id, so both are hidden with CSS in `src/excalidraw/lockdown.css`, along with the
  "Browse libraries" link and the library "Publish" action. The CSP is the second layer for all
  of them. Mermaid conversion is local, but it lives in the removed text-to-diagram dialog and is
  not in the PRD; it can come back as a deliberate feature.
- The canvas menu is composed by the adapter: Triya Board's items first, then export image,
  find on canvas, help, reset the canvas, and canvas background. The stock open, save, export,
  collaboration, theme and social entries are not rendered.
- Known leftover: the empty library panel still shows Excalidraw's text about installing from the
  public repository. Phase 11 replaces the panel.

### D-018 · 2026-12-05 · CI and deploy pipeline

- `ci.yml` runs on pull requests only and provides the two required checks, `verify` and `e2e`.
- `deploy.yml` has two jobs. `preview` builds a pull request from this repository (never from a
  fork) and uploads it to its branch address. `production` runs on every push to `main`: it runs
  `npm run check` and `npm run e2e` on the merged commit and then uploads the `dist/` those tests
  ran against. So `main` is tested as merged, and the tested build is the shipped build (D-003).
- Both jobs report "skipped: secrets not configured" and succeed when the Cloudflare secrets are
  missing.
- Actions are referenced by major version tag (`actions/checkout@v7`, `actions/setup-node@v7`,
  `actions/upload-artifact@v7`, `cloudflare/wrangler-action@v4`). Pinning them to commit hashes
  is a possible hardening step for Phase 12.

### D-019 · 2026-12-05 · Small app-shell choices

- **Phone notice.** The rule is the architecture's (shorter viewport side under 600 px). The
  notice is an overlay: once the app has been shown, shrinking the window covers it instead of
  unmounting it, so nothing is lost by resizing.
- **Theme.** Starts from the system preference; toggled from the canvas menu; kept in memory
  until Phase 1 stores it.
- **Test hook.** When the end-to-end tests set `window.__TRIYA_E2E__` before the app loads, the
  adapter exposes its `CanvasApi` as `window.__triyaCanvas`. Nothing is exposed otherwise.
- **Egress test design.** The fixture listens instead of intercepting, so it does not change how
  the browser loads the app, and it also fails on any CSP violation report. See TESTING.md.

### D-020 · 2026-12-05 · Storage and start-up (PERF-1)

With boards read from storage the start-up check first measured the editor 17 % behind plain
Excalidraw (limit 10 %). The causes, and what was done about each:

1. **The database library is not in the app shell.** `openStorage()` in `src/storage/index.ts`
   fetches `storageRuntime` (Dexie and the repositories, about 34 kB gzip) on demand. The shell
   stays inside its size budget.
2. **The canvas does not wait for storage.** `EditorScreen` puts `<BoardCanvas>` on screen at once
   and hands it the stored drawing as a promise. Excalidraw shows the board when the read is done.
3. **A first launch reads nothing before the canvas is up.** There is nothing to read, and opening
   a new database competed with the canvas for the processor. A hint in `localStorage`
   (`triya:launched`, `src/storage/launchHint.ts`) says whether the device has been here before.
   Without it, `/` goes straight to `/b/<new id>`, the editor shows a blank canvas, and only then
   opens storage and creates the board under that id. The database's `firstRunDone` setting stays
   the truth: when the hint is wrong, the first-board call returns nothing and the app goes to the
   home screen, leaving the blank canvas it showed for that instant. The hint holds no user
   content.
4. **What is drawn before storage is ready is kept.** The editor notes what the canvas showed when
   it opened; autosave compares against that, so an early stroke is written by the first save.
   Proven by an end-to-end test that holds the storage chunk back.
5. **No preload hint for the storage chunk.** A device that has been here before asks for it from
   the entry script, in parallel with the canvas. On a first launch a hint would only compete.
6. **No work at module load.** A date formatter built when the home screen's module loaded cost
   about 15 ms on every start; it is now built on first use.

Measured after these changes on the development machine: the editor between 3 % ahead of and 7 %
behind plain Excalidraw across runs (Phase 0: about 4 % ahead).

### D-021 · 2026-12-05 · Binaries are stored as `ArrayBuffer`, not `Blob`

ARCHITECTURE §5.2 originally put a `Blob` in each `blobs` row. WebKit refuses to store a `Blob` or
`File` in IndexedDB in a private or ephemeral session ("Error preparing Blob/File data to be stored
in object store"), which is also how the iPad end-to-end project runs. An `ArrayBuffer` is stored
everywhere. The repository converts at its boundary: callers still pass and receive `Blob`s with a
mime type. The phase pitfall "blobs, not data URLs" holds: a test checks that no data URL reaches
the `drafts` table.

### D-022 · 2026-12-05 · Storage core details

- **Image ids.** `generateIdForFile` returns the SHA-256 of the file the user chose, and that id is
  the key in `blobs`. Excalidraw may shrink a large image before storing it; the stored bytes are
  then the shrunk image under the original file's hash. Identical files still share one row. A
  scene pasted from elsewhere keeps the file ids it came with.
- **A draft may be saved before its image data has arrived.** Excalidraw adds an image element
  before the file is decoded. The draft is saved as it is and the file is stored by the save that
  first has it; the arrival of the data counts as a change.
- **Persisted app state** is an allow-list in `src/core/appState.ts`: background, grid, the current
  item style, scroll position and zoom.
- **Autosave** runs 500 ms after the last change and is flushed on `visibilitychange`, `pagehide`
  and when the editor unmounts. Excalidraw reports many changes that are not stored (selection,
  hover); a fingerprint of what would be stored keeps those from causing writes, so opening or
  looking at a board writes nothing.
- **The canvas is "ready"** when Excalidraw clears `appState.isLoading`, which is when it has
  applied the stored drawing. Changes from then on are the user's.
- **Format upgrade failure.** When stored data cannot be brought to the current format, the app
  shows a blocking message and does not open the data at all, rather than run on a format it does
  not understand. The old generation and the pointer are untouched; a copy that failed
  verification is deleted. Data written by a newer version of the app is refused the same way.
- **Board lock.** If the lock is not free on the first try the request is repeated once after
  60 ms, because a window that has just navigated away releases it a moment later. A take-over
  waits 2 s for the editor to save and let go, then takes the lock regardless (the editor may be a
  frozen tab). Browsers without Web Locks let every window edit.
- **Where the controls are.** Home, the board title, the save status and the style toggle sit in
  Excalidraw's `<Footer>` slot, the only free space on a portrait iPad that leaves the canvas the
  whole viewport. Excalidraw has no footer in its narrow layout, so every action is also in the
  canvas menu.
- **Quick sketch shortcut: Alt+N.** Browsers keep Ctrl+N and Cmd+N for themselves, and Excalidraw
  does not use Alt+N.
- **Theme** is now remembered in `settings` (it was in memory only, D-019).
- **Phase 0 tests that changed, and why.** `can-1-draw` (the page title now carries the board
  title; an unknown address leads to the first board on a first launch and to the home screen
  afterwards), `prv-1-lockdown` (the exact menu list gained Triya Board's new entries),
  `prv-2-offline` (an offline deep link reaches the home screen and then the board),
  `phone-notice` (stricter: a phone also never downloads the storage layer or creates a
  database). No assertion was removed or loosened.

### D-023 · 2026-12-05 · Dropped drawings are taken before the canvas sees them

EXP-5 says a plain `.excalidraw` file "opens as a new board in Unfiled". Excalidraw's canvas has a
drop handler of its own that loads such a file *into* the open board and replaces its drawing,
which is the opposite. The library has no prop to turn that off. So the app listens for `drop` on
`window` in the capture phase (`src/app/useDroppedFiles.ts`): on a board it takes files named
`.excalidraw` or `.json`, stops the event and opens them as new boards; any other file, a picture
for example, is left alone and reaches the canvas as before. Outside a board every dropped file is
taken, and one that is not a drawing gets an error that names it. Excalidraw is not patched,
wrapped or imported for this; an ordinary DOM listener decides which events it receives.
`exp-5-open-file.spec.ts` proves both halves: a dropped drawing leaves the open board untouched, and
a dropped picture still lands on the canvas.

### D-024 · 2026-12-05 · How the Trash is stored and emptied

- **One entry per deletion.** Deleting a folder or a project trashes everything inside it in one
  transaction and writes one `trash` row. The row lists its `members` (project, folder and board
  ids), so restore and permanent deletion act on exactly what that deletion took, as one unit. A
  board that was already in the Trash on its own stays its own entry.
- **Restore** clears `trashedAt` on the members. The target goes back to where it was. If the
  folder or project it was in is gone, or is itself in the Trash, it goes to the top of Unfiled
  and the user is told so.
- **Only trashed records are ever removed.** Emptying and expiry delete a member only if its
  `trashedAt` is set at that moment. A stale or damaged entry can therefore never take a live
  board with it.
- **Unknown kinds.** A `trash` row whose kind this version does not handle (`draft`, `revision`,
  `libraryItem` from later phases, or anything a newer version wrote) is listed generically with
  no Restore button, and is neither restored, emptied nor expired by this version.
- **Blob garbage collection runs inside the same transaction** that removes the records, so there
  is no moment in which a blob is unreferenced but a new reference could appear. It keeps every
  blob named by a draft's `fileIds`, and every blob whose hash appears anywhere in a revision,
  trash or library row (a deep scan for 64-character hex strings, so rows written by later phases
  are honoured without this code knowing their shape). Expiry sweeps only when something expired.
- **The rule that makes the sweep safe:** a blob and the first record that refers to it are
  written in one transaction. `drafts.save` and `boards.importScene` do this.
- **A board in the Trash is still saved.** A window that has the board open when it is deleted
  elsewhere keeps saving into the trashed board, which is the copy a restore brings back. Only a
  board that has been removed for good refuses the save.
- **An image swept from under an open editor is stored again.** `drafts.save` reports the file
  ids it has no bytes for (`missingFileIds`); the saver offers those files again on its next save.
- **Expiry** is checked once start-up has settled and then every 24 hours while the app is open.
  An entry expires when it has been in the Trash for 30 full days.

### D-025 · 2026-12-05 · Projects, home and search details

- **Next free number** (DOC-2) is one more than the highest number under the project's prefix,
  padded to at least three digits (`SK-001`), counting boards in the Trash. It is not the first
  gap: a number that was handed out once is not suggested again. Numbers are compared without
  regard to case. A new board has the suggestion filled in; an existing board without a number is
  offered it on a button and never has it filled in unasked.
- **A move never renumbers.** Moving a board, or a folder of boards, into a project where a
  number is taken shows a warning in the Move dialog and goes ahead (ORG-3).
- **Tree order.** Unfiled first, then projects by name; inside each, folders before boards, both
  by name, with numbers in names ordered as numbers ("Area 2" before "Area 10"). `sortKey` on
  folders is kept for a manual order later; there is no drag-and-drop reordering (out of scope).
- **Folding** of projects and folders is remembered in `settings.collapsedTreeNodes`.
- **The custom revision scheme** stores its labels in `projects.customRevisionLabels`. Both this
  and `collapsedTreeNodes` are optional additions that older code ignores, so the format
  generation is unchanged (§5.5 is for changes that old data must be converted for).
- **Home and Trash are downloaded on demand**, like the board's title dialog. A start that goes
  straight to a board loads none of them (PERF-1); a start on the home screen begins the download
  from the entry script. They are precached, so they work offline without ever having been
  opened online (`prv-2-offline.spec.ts`). The app shell is 81 kB of its 85 kB budget.
- **`LazyScreen` looks its screen up by loader on every render.** Two routes render it in the same
  place; remembering the loaded screen in state made Home and Trash show each other.
- **A board opened from a file is shown centred on its drawing.** The view position saved in the
  file belongs to another screen and is dropped; the draft is stored without one and the canvas
  scrolls to the content on first open.
- **The file picker has no `accept` filter.** iPadOS greys out files whose type it does not
  know, and `.excalidraw` is one of them. A file that is not a drawing is refused with a message
  instead.
- **Size guard and chunk names.** `scripts/check-size.ts` fails when a file of the app shell has
  "excalidraw" in its name. Modules that the shell or the home screen load are therefore named
  for what they do (`core/drawingFile.ts`, `core/dataUrl.ts`), and the home screen does not
  import the Excalidraw adapter.
- **`/?action=quick-sketch`** replaces its own history entry with the new board, so Back does not
  create another. On a first launch it leads to the first board, not to a second one.
- **One end-to-end test writes to storage directly**: the Trash entry of an unknown kind, which
  stands in for data from a later version and cannot be made through this version's screens.
- **Earlier specs.** `sto-1-persistence` now takes `pasteImage` and `storedRows` from the shared
  helpers instead of its own copies, and `prv-2-offline` gained a test. No assertion was removed
  or loosened.

### D-026 · 2026-12-05 · Sheets and the smart layer

Excalidraw's frames were tried from outside the library before anything was built on them
(insert, rename, resize, undo, delete, clipping, hit-testing), and they do what a sheet needs. The
fallback in the risk register, plain rectangles with metadata, is not used, and no fork or patch
is needed.

- **Sheets are native frames.** A frame can be added through `restoreElements` and `updateScene`,
  its name can be set from outside, clipping can be switched off (`updateFrameRendering`), and an
  update with `CaptureUpdateAction.NEVER` stays out of the undo history. A click inside a frame
  does not select it (its border and name do), so a sheet is not in the way of drawing on it.
- **Clipping stays off.** `frameRendering.clip` is false from the first scene, and is switched off
  again whenever Excalidraw turns it on, which it does when it loads a scene. The API hands itself
  over in Excalidraw's constructor, so the first setting goes in with the initial data and not
  through the API.
- **Metadata types live in `src/core/triyaMeta.ts`**, not in `src/smart`: the geometry in
  `src/core/sheets.ts` reads them and `core` imports nothing from above it.
- **Order and number.** A sheet's number is its rank by `order`. The reconciler leaves `order`
  values as they are, gaps included, and renumbers only when two sheets share a value (a pasted
  copy). That way undoing the removal of a sheet puts it back where it was in the list. The list's
  own actions write a clean 1…n.
- **Paper shape after a resize.** The frame goes back to its paper's aspect ratio at the scale of
  the side that was dragged: the width by default, the height when only the height changed, the
  larger of the two for a corner. The corner or edge that was not dragged stays where it is. The
  scale is never under 1 (a sheet cannot be smaller than its paper) and the frame is never
  rotated. To know what was dragged the runner keeps the sheets' rectangles as it last left them.
- **A user's sheet action is one undo step.** Place, reorder, change paper, remove and fit are
  pure functions that end with the reconciler, applied in one undoable update. The reconciler's
  own corrections (after a resize by hand, a paste, an undo) are applied outside the history.
- **When the reconciler runs.** One task after a change or pointer-up, never while the pointer is
  down or Excalidraw reports a drag, resize, rotation, a shape being drawn or text being edited.
  Excalidraw calls `onPointerUp` before the gesture is over (`isResizing` is still true), which is
  why the run is put off by a task. Only the window that edits the board applies anything.
- **Where a new sheet goes.** The middle of the view, moved right in steps until it is clear of
  the other sheets (80 units apart). The view then shows the whole sheet. The sheet is not
  selected afterwards: a selection opens Excalidraw's properties panel over the drawing.
- **Shapes under a new sheet join it.** Shapes wholly inside the new sheet that are on no frame
  get its `frameId`, whole groups only, so they move when the sheet is moved, as with a frame
  drawn in Excalidraw. What prints is still decided by geometry alone (ARCHITECTURE §6.2).
- **Removing a sheet keeps its content.** The frame goes, the shapes stay on the canvas, and undo
  brings the sheet back with them on it. Nothing a user drew is deleted, so the Trash is not
  involved. Changing a sheet's paper keeps its top-left corner and its scale.
- **Fit prefers the paper family in use.** Letter is smaller than A4, and Tabloid smaller than A3,
  so "the smallest paper" alone would hand Letter to everyone. Among candidates with the same
  scale, the family of the last chosen sheet wins (A sizes before any choice), then the smaller
  paper, then the orientation that matches the content. The margin is 10 mm of paper on each
  side. With a selection the sheet goes around the selection, also when that is on a sheet
  already; without one, around everything that is on no sheet.
- **Small text.** The warning counts text elements only, at their font size divided by the
  sheet's scale, against 7 pt (`MIN_PRINTED_TEXT_PT`). It asks before placing; going on is allowed.
- **The overlay.** A canvas of the app's own, rendered as a child of `<Excalidraw>` between the
  drawing and the toolbars (`z-index` 2, as the interactive canvas has; it comes later in the
  document, so it is on top of it), with `pointer-events: none` and Excalidraw's own dark-mode
  filter (`--theme-filter`). It washes the box of each crossing element with the canvas colour at
  65 % and clears the sheets' rectangles again, so what is left dimmed is the part that will not
  print. It is hidden while something is dragged, and does no work at all while nothing crosses.
- **Edge tolerance** is half a scene unit: a shape that was snapped to a sheet's edge is inside.
  Frames are not content, so a sheet never prints on, or crosses, another sheet.
- **`settings.lastSheet`** remembers the last paper choice (SHT-2). It is an optional addition
  that older code ignores, so the format generation is unchanged. Changing an existing sheet's
  paper is not a "last choice".
- **The sheet tools are a chunk of their own**, fetched two frames after the drawing is handed to
  the canvas. The app shell is 81.9 kB of its 85 kB budget and does not grow with them.
- **The adapter is told how to make elements.** `createCanvasApi(api, isGone, tools)` takes
  Excalidraw's `restoreElements`, `newElementWith` and `CaptureUpdateAction` from the one module
  that imports the runtime, so `canvasApi.ts` stays testable without it.
- **Where the controls are.** "Sheet" and "Sheets" on the board bar, and "Add a sheet…", "Fit a
  sheet around my content" and "Sheets" in the canvas menu, which is also there when the board
  bar has no room. `prv-1-lockdown.spec.ts` lists the menu's entries and gained these three.
- **The bench page under the tests.** With the tests' mark set it exposes its API and starts with
  a drawing left in its local storage. Without the mark it is bare Excalidraw as before.
- **Performance check with a drawing.** "Time until the canvas accepts input" does not depend on
  what is on the board, since the canvas never waits for storage (D-020). The check for a board
  with three sheets and 500 shapes therefore measures until the drawing is on the canvas, against
  plain Excalidraw starting with the same drawing. On the development machine the ratio was 1.07
  to 1.13 over several runs, and the Phase 2 build measured the same way was no faster (274 ms
  against 260 ms for this build, 242 ms for plain Excalidraw): the difference is the storage read,
  not the sheets. The limit is the same +10 % as for the first check.
- **Tests wait for what they need.** `andWaitForSave()` can be satisfied by the save of an earlier
  change, and a reload inside the autosave's 500 ms then loses the last one (STATUS, known
  issues). The sheet specs wait for the sheets to be in storage. No earlier assertion was removed
  or loosened; `waitForCanvas()` now also waits for the sheet tools.

### D-027 · 2026-12-05 · A save records what it wrote, not what the canvas shows afterwards

Found after Phase 3 merged, when `main` ran the suite again and `sto-1-persistence` failed once on
WebKit.

- **The bug (from Phase 1).** After writing a draft, the saver looked at the canvas again and
  took *that* as "what is stored". A change made while the write was under way (text finished,
  another shape, an image's data arriving) was thereby marked as saved without having been
  written, and the next autosave found nothing to do. The change stayed unsaved until the drawing
  was changed again. `createDraftSaver` now records the fingerprint of the snapshot it wrote.
  For a canvas that did not change during the write the two are the same, so nothing else
  changes. Two unit tests in `draftSaver.test.ts` fail without the fix.
- **The test's own race.** `andWaitForSave()` waited for "one more save" and "Saved". With an
  action of several steps, the first step's save satisfied it, and the reload that followed came
  inside the autosave's delay for the last step (STATUS, known issues). It now also waits until
  the stored draft holds what the canvas shows. This is a stricter wait; no assertion changed.
  Repeated 60 times on WebKit: 6 to 8 failures before, none after.

### D-028 · 2026-12-05 · The title strip

Excalidraw was tried from outside the library first: a locked element is not selected by a click
or a selection box, a frame's children move with it during a drag whether or not they are locked,
and deleting a frame in Excalidraw releases its children (`frameId: null`). The strip is built on
exactly that, and no fork or patch is needed.

- **Parts are frame children with derived ids.** Each part has the sheet as its `frameId`, so it
  follows the sheet while it is dragged, without any work on the pointer-move path; the strip
  rule only has to put the strip right after a resize, when the scale has changed. Ids are
  `<sheetId>:strip:<part>`. A part whose id is not the one its metadata gives, or whose sheet is
  gone, is not a strip and is removed; that is what clears up after a sheet is copied, or deleted
  in plain Excalidraw.
- **The rule compares, it does not rewrite.** For each wanted part it looks at the fields the
  generator sets and leaves an element that already has them untouched (the same object). Only
  fields that Excalidraw's `restoreElements` keeps as given are generated, so a stored strip
  reads back equal to a fresh one and opening a board writes nothing. Changing one field
  rewrites that field's text element and nothing else (unless the layout changes: a field that
  appears or goes moves the cells to its left).
- **Text is measured by Excalidraw itself.** A text element needs the width and height its font
  gives it, or the canvas and later the PDF put it in the wrong place. The adapter measures by
  running the text through the library's public `convertToExcalidrawElements`, which lays it out
  as the canvas will. Before the font piece for the characters has been fetched the browser would
  measure in a fallback font, so the measurer answers "not yet" (`document.fonts.check`), asks for
  the font (`document.fonts.load`, a bundled file, same origin) and reports when it is in. Until
  then the rule leaves existing strips alone and makes no new ones; a strip therefore can appear
  a moment after its sheet on a cold start. Wrapping and cutting (`fitText`) use the same
  measurements.
- **The clean font, always.** Nunito, Excalidraw's "Normal" font, at 7 pt for labels and 9 pt for
  values on paper, with `roughness: 0`, whatever the board's drawing style is.
- **Layout.** 15 mm high, 5 mm in from the left, right and bottom edges. Fixed cells at the right
  end (number 30 mm, revision 12, date 22, sheet 16, author 26, scale 12); project and title share
  the rest, 35 % to the project. Every cell has a small label, because a bare "A" or "2 of 3"
  does not say what it is. The sheet cell reads "2 of 3" under the label SHEET. All of it is in
  `core/limits.ts`.
- **Revision table.** On Sheet 1, standing on the strip's right end, at most 110 mm wide, 6 mm
  rows, the last 8 revisions. Phase 5 fills `context.strip.revisions`; until then it is the
  headings and one empty row.
- **Sheets from PDF pages** (`source: "pdf"`, Phase 7) get no strip, and count in "X of Y".
- **"Generated" is told by kind.** `draftHash` and `searchText` leave out elements whose
  `customData.triya.kind` is `titleStrip` or `stamp`. Before this phase nothing generated
  existed, so no stored hash changes meaning.
- **Fit leaves room for the strip** (SHT-5). A fitted sheet would otherwise put the strip over
  the lower 20 mm of the drawing it was fitted around. `fitSheet` takes the room to keep free at
  the bottom (strip, inset and a 3 mm gap, 23 mm, or the plain margin when the board has no
  strip) and centres the content above it. The Phase 3 fit tests asserted "centred on the sheet"
  and now assert "centred in the room above the strip"; nothing was removed.
- **The variant.** `boards.stripVariant` and `projects.defaultStripVariant` have been in the
  stored format since Phase 1 (`null` on a board follows the project), so nothing changes in the
  format. The board's choice is in the sheet list ("None", "Minimal", "With revision table", and
  "Use the project's choice"); the project's is in the project dialog. A board in Unfiled follows
  Unfiled's default, minimal.
- **The author's name** (TTL-3). `settings.authorName`: no row is "never asked", `null` is "asked,
  none given", a string is the name (trimmed, inner spaces collapsed, at most 60 characters). The
  question comes once per device, in the step that first puts a strip that would show the name on
  a board, never on a board whose variant is "none", never in a read-only window, and never
  while another dialog is open. Skipping stores `null`. The phase file says "editable later in
  settings"; there is no settings screen yet, so the name is changed from the sheet list, next to
  the strip it appears on. A settings screen can offer the same when one exists.
- **Dates.** Until a board is issued its strip shows today's date, and the strip rule keeps it
  so: a board opened on a later day has the date parts rewritten and its draft saved once. Phase
  5 replaces this with the date of issue.
- **Existing boards.** A board with sheets from before this phase gets its strips when it is
  next opened in an editing window (and the device its one question for the author). Nothing in
  the stored format had to change for that.
- **Where the context comes from.** The sheets feature is given the board's record and a small
  store (project, author, saving the variant) by the editor screen, builds
  `context.strip`, and runs the reconciler again when any of it changes. Its own actions (place,
  reorder, remove, change paper, fit) pass the same context, so a new sheet arrives with its
  strip in the one undoable step.
- **Tests.** Boards now hold elements nobody drew, and a first sheet brings a dialog. The earlier
  sheet specs read "what was drawn" through `drawnTypes()`/`drawnValues()` and skip the author
  question; `exp-4` additionally checks the strips in plain Excalidraw; the second PERF-1 check
  gives the bench the drawing as the app stores it, strips included. No assertion was removed.
  The app shell is 82.5 kB of its 85 kB budget (the project dialog gained the strip choice).

### D-029 · 2026-12-06 · Revisions and the first PDFs

Phase 5. What was decided where the PRD, ARCHITECTURE §7 and §8 and the phase file left room.

- **The PDF engine is jsPDF 4, the reader is pdf.js 6** (`pdfjs-dist`), both pinned exactly,
  both fetched on demand (`loadPdfEngine()`, `loadPdfReader()` in `src/pdf`) and precached. Neither
  makes a request: pdf.js runs with its own worker file from the app's origin, with fetching of
  fonts, colour profiles and WebAssembly decoders switched off; jsPDF's three optional helpers
  for HTML and SVG input (html2canvas, dompurify, canvg) are replaced by an empty module in
  `vite.config.ts`, so they are not shipped at all. The egress guard is green over every new spec.
- **A sheet's content is one JPEG** (raster emitter, `pdfEngine` `raster-1`): Excalidraw's own
  `exportToCanvas` with the sheet's frame as the export frame, which gives exactly the sheet's
  rectangle and cuts everything off there (SHT-6), always in the light theme on white (CAN-3).
  300 dots per inch on paper, capped at 4096 × 4096 pixels because that is the largest canvas an
  iPad draws reliably: A4 and A3 get the full 300, A2 about 210. JPEG at quality 0.92 and not
  PNG, because jsPDF embeds a JPEG as it is and would re-encode a PNG of that size in JavaScript
  for seconds. The elements are given to the export as copies with `frameId: null`: Excalidraw
  drops elements that belong to another frame, and what prints on a sheet is decided by the
  app's own geometry (`listSheets`), not by frame membership. Phase 6 replaces the picture; the
  emitter interface (`Emitter`, `ElementRun`, `emitterFor` in `src/pdf`) is what it plugs into.
- **The DRAFT mark is real text** (Helvetica bold, grey-red at 28 % opacity, along the page's
  rising diagonal), so a draft can be told by searching the PDF as well as by eye. The file name
  ends in ` DRAFT` and the properties say so too.
- **What counts as a draft.** A board whose `draftHash` differs from its `issuedHash`, and a
  board that was never issued (phase file: "a board never issued is simply a draft"). The banner
  "Draft – changes since Rev X" needs a Rev X, so a never-issued board shows no banner; its
  exported PDF is still marked DRAFT. "Export PDF" on a board with no changes since its latest
  revision hands out that revision's stored PDF, byte for byte, and never makes a second PDF of
  an issued state.
- **Stored with a revision**, beyond ARCHITECTURE §5.2 as it stood: `contentHash` (the draft
  hash of the frozen board, so that withdrawing the latest revision can set the board's
  `issuedHash` back to the one before), `pdfFileName` (the name built at issue, so an export
  years later is named as it was issued even if the board was renamed) and `issuedAt`. The date
  is the text `YYYY-MM-DD`. The frozen board is a standard `.excalidraw` document without file
  data, stored in `blobs` under its SHA-256 like the PDF.
- **Issue is one transaction** over boards, drafts, revisions and blobs; hashing and PDF
  generation happen before it. The PDF is made from a working copy of the board on which the
  strips already say the new label and date (`sceneForIssue`); the canvas is not touched until
  the revision is stored, and then comes to say the same through the ordinary strip rule. If the
  canvas changed between preview and confirmation, nothing is issued and the preview is made
  again.
- **A replaced draft has no table of its own.** "Restore into this board" keeps the draft it
  replaces inside its Trash entry (`trash.draft`), whole. Restoring that entry swaps it with the
  board's current draft, which goes to the Trash in turn, so neither is ever lost. A withdrawn
  revision stays in `revisions` with `trashedAt` set. It can be restored only if its label is
  still free and no later revision exists; otherwise the Trash says why (`RestoreBlockedError`).
- **"Open as a new board"** makes "<title> (from Rev X)" next to the original, with no number
  (a number is an identity and is not copied), the same strip choice and an empty history.
- **A board with no sheet**: "Issue revision" and "Export PDF" both offer "Fit a sheet around my
  content" and stop there. The person looks at the sheet and starts again; the flow does not
  run on by itself into a dialog over a sheet they have not seen.
- **Where it is on screen.** One new button in the board bar, "Revisions", opens the revision
  list, which holds "Issue revision…" and "Export PDF"; all three are in the canvas menu too. A
  revision's actions (open, export, correct the description, restore, open as new board,
  withdraw) are an action sheet on its row, as on the home screen. The sheet list and the
  revision list share a place and close each other.
- **Read-only revisions** are a screen of their own (`/b/<boardId>/r/<revisionId>`) in the
  revisions chunk: Excalidraw in view mode over the frozen board, with no autosave, no lock and no
  reconciler, so nothing on it can write.
- **Size.** The app shell is 83.9 kB of 85 kB. The editor gained a button, three menu entries
  and the wiring; everything else is in lazy chunks (`revisions` 8 kB, the PDF engine 131 kB,
  the reader 134 kB and its worker, all gzip). The revision errors moved out of
  `storage/errors.ts` into `storage/revisionErrors.ts` so that they are not in the shell.
- **A replaced draft is not restored under an open editor.** The Trash asks the browser whether
  a window holds the board's editing lock (`isBoardBeingEdited`, STO-6) and, if so, says to close
  the board first. Without this the editing window would save what it shows over the restored
  draft a moment later, and that draft would be gone without ever having been in the Trash.
- **An older test.** `ttl-1-title-strip.spec.ts` "the strip moves and grows with its sheet" read
  the resized sheet before the sheet rule had given it its paper's shape back, and failed about
  one run in eight on this build and on the Phase 4 build alike. It now waits for the settled
  sheet. Its assertions are unchanged.

### D-030 · 2026-12-06 · The vector PDF engine (`vector-1`)

Phase 6. How D-008's three emitters were built, and where that differs from ARCHITECTURE §8 as it
stood.

- **Text is set from the font files the canvas itself uses**, not from TTF files shipped beside
  them. ARCHITECTURE §8.2 planned a TTF per family and a test comparing its advance widths with
  the web font, with "convert the library's own font files" as the fallback (§14). The engine
  goes straight to the source instead: it asks the browser which font faces Excalidraw
  registered (the font guard of D-014 keeps each face's own address), reads those WOFF2 files
  from the app's origin (they are precached, so this works offline), and opens them with
  fontkit. There is then no second set of fonts to drift from the first, nothing extra to ship,
  and every character the canvas can draw from a bundled font, the Chinese ones of Xiaolai
  included, is real vector text in the PDF. Helvetica is Liberation Sans here as on the canvas.
- **Lines are laid out as the canvas lays them out.** Each line of the element's own wrapped
  text is shaped with fontkit (kerning and ligatures, as the browser applies them), with a font
  face chosen per character the way CSS chooses by `unicode-range`. The result is checked
  against the canvas: the width fontkit arrives at must equal the width the canvas measures for
  that line to a twentieth of a scene unit (`PDF_TEXT_WIDTH_TOLERANCE`; in practice they agree to
  a thousandth). Chromium sets type in 64ths of a pixel, so the line is tried at the font size
  and at its neighbours on that grid and drawn at the one that matches. A line that does not match is not guessed at: the element goes to the
  raster emitter.
- **A canvas that sets each glyph on a whole pixel** is followed too. Playwright's Chromium
  headless shell does this (the full browser of the same build does not), and so may a browser
  on some screens: every width it measures is a whole number, each glyph's step rounded and
  hinted, so a line of Lilita One at 16 px is 104 px against the font's 91.5 and no size
  explains it. Such a line is drawn as text when every width the canvas gives for it is whole
  and each glyph's step is within 1 px plus 0.15 em of the font's
  (`PDF_TEXT_PIXEL_ADVANCE_TOLERANCE`, `PDF_TEXT_PIXEL_ADVANCE_EM`; the bundled fonts measured
  up to 0.15 em off at 12 to 48 px, a monospaced font in place of a proportional one is further).
  Each glyph is put where the canvas measures it to start (the width up to and with it, less its
  own), the step written as character spacing, but never more than 0.08 em
  (`PDF_TEXT_MAX_SPACING_EM`) from the font's own step: a gap of 0.102 em between letters
  reads as a space in pdf.js, as in other readers, and the canvas's hinted glyphs are wider than
  the font's. The line is placed and aligned by the canvas's width. Found when the first CI run
  of PR 14 drew every line in its headless shell as a picture. Baseline and line height are read per family from Excalidraw's own SVG of a
  sample line, which is "the same way the library does".
- **The embedded fonts are written by the app.** fontkit's own subsetter copies glyph data by
  way of a table that a WOFF2 font does not have and wrote unusable glyphs for these files. The
  engine writes a small TrueType font per face from fontkit's decoded outlines (`pdf/text/
  subset.ts`), with only the glyphs used, and embeds it as a Type 0 font with a ToUnicode map, so
  text can be selected, copied and searched. A unit test reopens the subset of every bundled font
  file and compares outlines and advance widths with the original, glyph by glyph: this is the
  phase's font metric test, and it fails the build for any family whose embedded form differs.
- **Text that cannot be drawn this way** (a character no bundled font has, such as an emoji;
  Arabic and Hebrew, which need shaping this engine does not do; marks that sit on other
  letters; a line whose width does not match) is a picture of that one element at 300 dots per
  inch, with the same text laid under it in an unseen font, in place and at size, so it is
  still found by a search and can be copied (OUT-1). For right-to-left text the order in which a
  reader hands the copied characters back depends on the reader.
- **Shapes are Excalidraw's own SVG**, drawn into the PDF by svg2pdf.js 2.9.0: one SVG for each
  run of neighbouring vector elements in drawing order, exported with the sheet's frame as the
  export frame, so the sheet's edge cuts them (SHT-6). An arrow with a label is drawn alone
  through a clip with a hole where its label is, which is how the canvas makes room for the
  label. An arrow with a label that is also half-clear is a picture: the canvas blends such an
  arrow as a whole, and vector strokes would be blended one by one.
- **Pictures are embedded as the files they are**, once per document however many sheets show
  them, placed with the element's crop, turn, mirroring and opacity. What a PDF cannot hold or
  show as the browser does becomes a picture of that element: SVG and other formats, rounded
  corners, a JPEG turned by its Exif data or in four colours, a PNG the writer cannot read, a
  file that has not loaded.
- **The table of all this is `pdf/fidelity.ts`**, with the reason for each raster case written in
  it. Rectangle, diamond, ellipse, line, arrow and freehand stroke are vector in both styles
  with every fill, stroke style, width, corner, turn and opacity the corpus holds. A raster case
  never spreads: neighbours before and after it stay vector or text, in drawing order (unit test
  on the operator stream).
- **Engine id `vector-1`.** Revisions issued with `raster-1` keep their PDFs; nothing is
  regenerated (D-009).
- **Two new runtime packages**, both pinned exactly, both in the lazily loaded PDF chunks, neither
  able to make a request: `fontkit` 3.0.0 and `svg2pdf.js` 2.9.0. The PDF engine is now two
  chunks, 270 kB and 25 kB gzip, fetched when the first PDF is made and precached. The app shell
  is 84.0 kB of 85 kB (four new limits; it was 83.9).
- **Speed.** The PDF of a board with three sheets and 500 shapes takes about 0.6 s on the
  development machine from a cold start of the engine, and 0.25 s after that. The limit is 5 s
  (`PDF_BUILD_MAX_MS`), checked in CI.

### D-031 · 2026-12-06 · The limits of the PDF fidelity suite, frozen

Phase 6. TESTING.md gave starting thresholds "to be confirmed in Phase 6 and then frozen".

- **The four starting limits stand as they were written**: pixelmatch threshold 0.1, at most
  0.5 % of a page's pixels differing, largest connected patch at most 0.05 % of the page, text
  origin within 0.5 pt; pages compared at 2 px per point. The harness was first run against the
  Phase 5 engine, as the phase file asks: `raster-1` measured 0.17 to 2.09 % differing pixels and
  patches up to 0.13 %, so it passed on some scenes and failed on others, which showed that the
  harness tells a JPEG of a sheet from the sheet. `vector-1` measures 0.000 to 0.251 % differing
  (worst: the scene with pictures of text in other scripts), patches up to 0.019 % (a half-clear
  labelled arrow), and every text line within 0.014 pt.
- **A fifth limit was added, and none was loosened**: where each element is, the canvas and the
  PDF must have the same amount drawn within 30 % (`MAX_INK_DIFFERENCE`). Fifteen single
  differences between a PDF and the canvas were made (`tests/golden/defects.spec.ts`), each a
  defect an engine could have, and the four page limits alone let some through: a missing thin line or a missing line of text changes too few pixels of a whole page.
  With the fifth limit the suite fails for all fifteen: a shape, an arrow or a dashed line
  missing; a shape moved by 3 pt; another colour; no fill; no hatching; twice the stroke width;
  text missing or at another size; a line of text 1 pt to the side or below; one wrong
  character; a line break elsewhere. Text at another size (26 px for 20) is caught by the text
  check, its line 6 pt from its place against 0.5 pt; its ink differs by only about the limit
  (33 % on the development machine, under 30 % on GitHub's runner), so its seeded test asks the
  text check, not the ink check. Shubham chose this on 2026-12-06 over changing how ink is
  measured. The limit is as wide as 30 % because pdf.js, like other
  PDF readers, draws a line thinner than a pixel one pixel wide where the canvas draws it faint,
  so a hatched fill measures up to 22 % stronger in the PDF.
- **Which scenes may hold a picture is written down too**: only `other-scripts`, `images` and
  `opacity-rotation`, each for the reasons the fidelity table gives. A picture anywhere else
  fails the suite, so a text or a shape cannot slip to raster unnoticed.
- **The suite runs in the full Chromium browser** (`channel: "chromium"`), not Playwright's
  default headless shell, which sets type on whole pixels as no desktop Chrome does. The limits
  were frozen on browsers that set type in fractions of a pixel. All 18 scenes pass in both. The end-to-end tests run in the shell and check that its text is real text too.
- **What the suite does not see** is in TESTING.md: a dash pattern on one thin line, and anything
  about how another PDF reader draws the file. Those are for the hands-on check at M2.

### D-032 · 2026-12-06 · Casual export and the preview's controls

Phase 6, OUT-4 and REV-2.

- **"Export PDF" on a board without sheets asks instead of refusing.** D-029 had it offer "Fit a
  sheet around my content" and stop. It now opens a dialog: everything on the board or only
  what is selected, a paper size and an orientation, and "Fit a sheet instead" beside "Export
  PDF". "Issue revision" still needs a sheet (REV-2) and still offers the fit.
- **The page is a sheet that exists only for the export** (ARCHITECTURE §8.4): the content plus
  a frame with sheet metadata, handed to the same engine, never put on the canvas and never
  stored. No title strip: a strip belongs to a sheet the person placed.
- **Content is centred and never enlarged.** At its drawn size if it fits inside the 10 mm
  margins, otherwise reduced until it does, like "Fit a sheet" (sheet scale k ≥ 1). The paper
  offered first is the one "Fit a sheet" would pick, in the paper family last used on this
  device; the person can choose any other.
- **A selection is taken as it is meant**: a shape or arrow with its label, a label with what it
  labels, a frame with what is in it. The selection is read when the dialog opens. When
  something is selected, "only what is selected" is the dialog's first answer.
- **The PDF is marked DRAFT**, in the file name, the properties and across the page, because it
  is not an issued revision and REV-9 marks every PDF of unissued work. Whether a casual export
  should carry the mark is a product question Shubham may see differently; it is on the M2
  checklist issue.
- **The preview has a bar that stays in reach**: previous page, "Page X of Y", next page, and
  zoom out, the zoom (which also resets it), zoom in, in steps from 100 to 400 %. All are 44 px
  targets. An enlarged page sits in a window of its own that scrolls both ways, so it is moved
  with a finger like anything else that scrolls. There is no pinch gesture of the app's own:
  writing one means taking touch handling away from the browser inside the dialog, and the
  buttons do the job.
- **Only the page being looked at is drawn again at the larger size**, and never as a picture of
  more than 4096 × 4096 pixels. A ten-page document at 400 % would otherwise ask a tablet for
  several hundred megabytes of canvas.
- **A layout fault from Phase 5 is fixed with it.** The preview was squeezed to the dialog's
  height and its pages spilled out of it, so the row with "Issue" sat in the middle of a long
  document instead of at the bottom. No test looked at where the row was; the new preview test
  checks that a page comes to rest under the bar.

### D-033 · 2026-12-06 · PDF page insert and the stamp

Phase 7, IN-1 … IN-7 and TTL-4. ARCHITECTURE §6.3 and §9 describe the result.

- **pdf.js gets everything it may ask for from the app.** A PDF made elsewhere can name fonts it
  does not carry, use Chinese, Japanese or Korean character maps, or hold JPEG 2000 or JBIG2
  images. pdf.js would otherwise fetch those from where it was installed or skip them. The build
  copies its character maps, standard fonts and image decoders into `public/pdfjs/`, about 2.9 MB,
  and the service worker precaches them so an insert works offline. The alternative, leaving them
  out, draws some real-world PDFs with wrong or missing text.
- **"A2 or larger" is by area.** A page warns when its area is at least that of A2 (with 1 %
  tolerance), in either orientation. ANSI D warns; ANSI C, Tabloid and A3 do not. A crop never
  warns: it is drawn at the full 300 DPI for its own area, within the same pixel budget.
- **The reference row fills 65 % of the view** along its tighter side, the middle of IN-2's
  60–70 %. Pages keep their relative sizes; a gap of 5 % of the tallest page separates them.
- **A sheet made from a page is exactly the page.** Its frame stores the page's size in points;
  `size` and `orientation` name the nearest paper (for labels only), and a page of no named size
  is labelled in millimetres ("500 × 300 mm"). Changing the paper of such a sheet is not offered:
  the picture would no longer fit it. This reverses a Phase 3 behaviour where "Paper…" on a sheet
  of custom size replaced it with a named size; that still holds for other sheets.
- **The background is held on its sheet by a rule** (the background rule), not only by `locked`:
  moving, resizing or reordering sheets brings it along, and a background whose sheet is deleted
  becomes an ordinary picture, like any other content of a removed sheet.
- **The stamp is a group of unlocked parts with one anchor.** Excalidraw drags a group as a
  unit, so the parts stay together; the outline's position is the stamp's position and the rule
  lays out the rest from it. Unlocked means a single part can be moved, edited or deleted, and
  the rule puts it back. Default place is the bottom-right corner, 5 mm in. A page's own title
  block often sits there; the stamp is small (11 mm high) and meant to be dragged to a clear spot.
- **The author is not asked for on a board whose only sheets are PDF pages**: the stamp does not
  show the author. The question comes with the first sheet that has a strip.
- **Pictures are PNG** whatever the page holds, so text stays crisp and identical pages give
  identical files (IN-5 dedupe by SHA-256). The encoded size is reported after an insert, so
  someone inserting a 40-page scan sees what it cost; storage limits are Phase 8.
- **The two new fidelity scenes use Letter and Tabloid paper.** pdf.js rounds the edges of every
  upright picture to whole pixels, and an A4 page is 1190.6 px tall in the suite, so an A4 page
  picture was drawn 0.3 px taller than on the canvas and one line of it failed the frozen region
  limit by 3 %. The PDF itself is right. Shubham chose on 2026-12-06 to give these scenes paper
  that is whole pixels and pictures placed on whole pixels, leaving the check and every limit as
  they were; all 35 checks then pass, the two new scenes far inside the limits. (An attempt to
  stretch pdf.js's picture to the canvas's whole-pixel height changed nothing here and broke two
  other scenes; it was undone.)
- **Revisit** if milestone M3 shows iPads that cannot hold a 4096 × 4096 canvas, or if
  real-world PDFs show the default stamp place to be a poor first guess.

### D-034 · 2026-12-06 · The open format and the zip export

Phase 8, EXP-1, EXP-2 and EXP-4. DATA-FORMAT.md (version 1, final) and ARCHITECTURE §10.1–10.2
describe the result.

- **fflate 0.8.3, on the main thread.** It is already inside jsPDF, so it adds little to the
  build, and it makes no network requests. The export feeds each file to fflate's streaming `Zip`
  in 1 MiB pieces and hands the compressed bytes on as they come; a 300 MB synthetic export peaks
  at about 60–100 MB of heap in the unit test (ceiling 160 MB). Workers were left out: PDFs, the
  bulk of a real export, are stored without compression, so deflate only meets JSON, and a worker
  would add a chunk to precache and a second copy of every byte. The export yields between boards
  and shows its progress.
- **PDFs and pictures are stored, everything else is deflated** (level 6). PDF and PNG are
  compressed already.
- **The file is saved with the save picker where there is one** (Chrome, Edge), called at once in
  the tap so the browser allows it, and streamed into the chosen file. Elsewhere it is a download,
  gathered into a `Blob` in 16 MB parts; the app cannot know whether a download was kept, so it
  says where the file went.
- **Names are decided once, in a pure planner** (`core/dataFormat.ts`), so the zip of Phase 8 and
  the mirror of Phase 9 cannot disagree. Duplicates are compared without regard to case, because
  Windows and macOS folders do not tell `Pumps` from `pumps`. Names are cut at 120 characters so
  that a deep tree stays under Windows' 260-character path limit in most cases.
- **A partial export carries the folders above it.** Exporting one board gives
  `Triya Board/<Project>/<Folder>/<Board>/…` with a `project.json` that lists only those folders,
  so the zip imports into a project of the same shape.
- **Each `.excalidraw` embeds its pictures as data URLs.** That makes every file open on its own in
  plain Excalidraw (the phase's pitfall), at the cost of repeating a picture in each revision file.
  The EXP-4 test opens every file of an export in the bare Excalidraw bench page and checks the
  picture is drawn.

### D-035 · 2026-12-06 · Import, and what counts as a backup

Phase 8, EXP-3 and STO-3. ARCHITECTURE §10.2 and §10.4 describe the result.

- **Import reads the whole zip into memory** (`unzipSync`) and checks every file before it writes
  anything. A streaming reader would bound memory, but the check needs every `project.json` and
  every file they name before the first write, and an export is read back rarely. The file picker
  refuses anything over 1 GB with a message.
- **Projects of the same name get ` (2)`, ` (3)`**, and the export's Unfiled goes into this
  device's Unfiled, its top folders numbered the same way when the names are taken. Importing the
  same zip twice gives two separate copies (EXP-3 "never merges").
- **Each board's hashes are worked out again on import** (draft, issued and content hashes), from
  the scenes in the zip, so "changes since Rev X" is right whatever wrote the file. PDFs are stored
  byte for byte and never made again.
- **Everything is written in one transaction.** A failure part of the way through leaves nothing.
- **A change is noted where it is made**, by wrapping the repository methods that change work,
  rather than by comparing the database with the last export. A scan of record times after the
  last backup backs this up, so changes from another window count too. The untouched first-run
  sketch and opening a board are not changes, so a new install says "Never backed up", and the
  first stroke turns it into "Not backed up".
- **Only a full export is a backup**, as the phase says. It records the time it started, so a
  change made while it was being written is still "not backed up" afterwards. A board, folder or
  project export does not change the status.
- **The reminder is a banner on a desktop and a dialog on an iPad.** Both offer "Back up now" and
  "Later"; "Later" hides it for a day. The iPad dialog says how to add the app to the Home Screen
  when it is not installed, because Safari may clear the data of a site that is not.

### D-036 · 2026-12-06 · The storage meter and the storage gate

Phase 8, STO-5. ARCHITECTURE §5.6 describes the result.

- **The estimate is read every time**, never cached, because Safari changes the quota it reports.
  The meter refreshes every minute, when the window comes back into view and after saves.
- **Only issuing a revision and inserting PDF pages are refused at 90 %.** Both add large stored
  files. Drawing, exports and backups are never refused, since they are how someone gets out of a
  full device. Without an estimate the meter shows the bytes used only and nothing is refused.
- **The refusal is a dialog whose first button is "Empty Trash"**, which opens the Trash, then
  "Back up everything" and "Close". Emptying the Trash is the one step that frees space without
  losing anything the person still has in the app.

### D-037 · 2026-12-06 · The folder mirror

Phase 9, STO-2 and STO-3. ARCHITECTURE §10.3 describes the result.

- **The mirror writes the same plan as the zip.** A run plans an export of everything
  (`planExport`) and turns it into the list of files the folder should hold (`core/mirror.ts`).
  The unit and end-to-end tests compare a first full mirror with a zip of everything, file for
  file, so the two cannot drift.
- **A bookkeeping file in the folder, `.triya-mirror.json`, says what was written.** Each file has
  a key that stays while its subject lives (`draft:<board>`, `pdf:<revision>`, `project:<id>`), a
  stamp that changes when its content may have (the board's last change and draft hash for a
  draft, nothing ever for a revision, a hash of the text for `project.json`), and the SHA-256 of
  what was written. A run makes only the files whose key, stamp or place changed, and writes one
  only when its hash differs. It never lists or reads the folder, except a file it moves into
  `_Trash`.
- **Kept in the folder, not in the app's database**, so that linking the same folder again (after
  a new browser profile, say) carries on from what is there, and the folder describes itself.
- **Every step is recorded only once it has succeeded, and the bookkeeping is saved even when a
  step fails.** Files are written with `createWritable`, which puts the new content in place only
  when it is closed. A file that could not be removed, or one made for a write that failed, is
  listed as stale and removed by a later run. A run that fails half-way therefore leaves the
  bookkeeping true, and the next run repairs the folder.
- **Deleting moves, emptying removes.** Files of a board, folder or project in the app's Trash go
  to `Triya Board/_Trash/` under the path they had (a withdrawn revision on its own); a folder
  already taken there gets ` (2)`. When the app's Trash no longer holds them, they are removed.
  Restoring writes them back in place. Folders the mirror made are removed only when empty, so a
  file someone put there keeps its folder.
- **A change of case only** (`pump` to `Pump`) removes the old file before writing the new one:
  on Windows and macOS they are the same file. The folder keeps its old spelling there.
- **One window writes.** Every window of the app asks for the Web Lock `triya-mirror` and keeps
  it until it closes; the holder runs the job. Changes are announced on a `BroadcastChannel`
  (`triya-changes`) by the storage layer after every write that changes work, emptying the Trash
  included, so the writing window hears of changes made in any window. It runs 2 s after the last
  one, and every minute looks at the backup status in case it missed one.
- **Nothing of it runs while a pointer is down.** A run waits for pointers to be let go before it
  starts, and between files. Its code is loaded only once a folder is linked, after the canvas is
  up. The start-up check with a mirror linked measured 1.01 against the same board without one.
- **The status comes from the window that writes.** The link (`settings.mirror`: the directory
  handle, the folder's name and a link id) and the writer's findings (`settings.mirrorStatus`:
  last write, problem) are kept apart, so an unlink in one window cannot be undone by a run in
  another. Permission is asked with `queryPermission` before every run: "prompt" is shown as
  "Mirror paused — click to resume" and a click asks with `requestPermission`; "denied", a folder
  that is gone and a failed write are shown as "Mirror problem", with the reason in the dialog.
- **A finished run is a backup.** It records a full backup from the moment it started, so the
  status says "Mirrored" and the reminder stays away while the mirror works. Changes less than two
  minutes old show as "Mirroring…".
- **Import from a folder** reads the folder into memory, as a zip is, and goes through the same
  checks and preview. It takes the `Triya Board` folder, the folder that holds it, or any folder
  with a `triya.json`, and leaves `_Trash` and the bookkeeping out.

### D-038 · 2026-12-06 · An edit rewrites its project's project.json too

Phase 9. The phase's "Done when" said an edit should change only the board's draft file and the
bookkeeping. But `project.json` records each board's `updatedAt` (DATA-FORMAT.md, version 1,
final), and an edit changes it, so the mirror must rewrite `project.json` to stay equal to a zip of
everything, which is the first "Done when" item. The format ranks above the phase file
(CLAUDE.md), so the phase file now says: the board's draft, its project's `project.json` and the
bookkeeping, and no other board's files. The tests check exactly that list.


### D-039 · 2026-12-06 · How the annotation tools are driven and numbered

Phase 10 (ANN-1, ANN-2, ANN-3). ARCHITECTURE §6.5 has the details.

- **Real tools, not the fallback.** Excalidraw 0.18.1 can be driven from outside well enough:
  a custom tool (`setActiveTool({ type: "custom" })`) reports each press with the pointer's id
  and place, the feature follows that pointer on `window` and draws its own rubber band, and the
  elements are made on release. The phase file's fallback ("insert at the view centre, then
  adjust") was not needed. Nothing of the library is patched.
- **The label opens at once by Excalidraw's own Enter.** There is no public call to start editing
  text, so `editText` selects the arrow or note and, a frame later, sends Enter on the document,
  which Excalidraw answers by opening the element's text for typing. If the selection has changed
  in between, nothing is sent. On GitHub's iPad run the first Enter once did nothing, so until the
  text has opened it is sent again every 150 ms, three times at most (`EDIT_TEXT_RETRIES`).
- **One undo step for a tool and its typing.** The new elements are applied with
  `CaptureUpdateAction.EVENTUALLY`, so they join the undo step Excalidraw records when the typing
  is submitted. Applied as their own step, a dimension would need two undos, the first leaving an
  empty arrow.
- **An empty label is kept.** Excalidraw's `restoreElements` marks text with nothing in it as
  deleted. The label exists before anything is typed into it, so `mergeScene` keeps an empty text
  the app asked for.
- **Shortcuts Shift+D, Shift+L, Shift+C, Shift+B.** Single letters are all Excalidraw's; these
  four Shift combinations are free in 0.18.1. They are ignored while text is typed.
- **Where the strip is.** At the canvas's top right under Excalidraw's menu, out of the way of its
  toolbar and of the bottom bar that fills an upright iPad (Phase 8). It is hidden while the
  library sidebar is open, which takes that place.
- **Numbers.** A new balloon takes the highest number plus one, so a deleted balloon leaves its
  gap until "Renumber balloons" (the phase file's rule: 1, 3 → 4). A balloon whose text is not
  its number is `role: "manual"` and is never renumbered; the rule sets and clears that mark, so
  it is right after an undo too. A copy needs no `onDuplicate`: of two balloons with the same
  automatic number, the later in z-order gets the next number, which is also what a paste gives.
- **Cloud geometry.** Scallops are 40 units long (a whole number per edge) and bulge 12 units,
  drawn with 8 points each. The rectangle a cloud stands for is read back from its points, so a
  cloud stretched by Excalidraw's handles is redrawn with scallops of the same size, and one that
  matches its rectangle is left alone (the rule is idempotent). The geometry is in
  `src/core/revisionCloud.ts` with only type imports, so the fidelity corpus draws the same
  clouds.
- **Grid and snap** are kept per device (settings `gridMode`, `snapMode`), like the theme, not per
  board.

### D-040 · 2026-12-07 · The library panel is the app's own, in Excalidraw's sidebar

Phase 11 (LIB-1, LIB-2, STO-4). ARCHITECTURE §10.5 has the details. This corrects item 1 of the
phase file, which said to use Excalidraw's own library sidebar.

- **Why not the stock panel.** Excalidraw 0.18.1's library panel cannot do what the phase asks
  without patching it: it has no item names and no rename, selects items only by hover checkbox
  or Shift-click (nothing a finger can do), cannot keep starter items from being deleted, exports
  the whole library (starter items included), and holds "Browse libraries" and "Publish", which
  reach the network (PRV-1). The app's own panel does all of LIB-2 by touch, with 44 px targets.
- **Where it lives.** In a tab of Excalidraw's own sidebar (`DefaultSidebar` with a host tab
  `triya-library`), opened by the sidebar's trigger. Excalidraw's own library tab trigger is hidden
  with CSS, and whenever Excalidraw opens its library tab (after a library file is dropped on the
  canvas) the sidebar is switched to the app's tab. The lockdown tests assert that the stock
  panel, "Browse libraries" and "Publish" never show.
- **Excalidraw still reads the library.** The panel gives Excalidraw the personal and starter
  items as a standard `.excalidrawlib` file (`updateLibrary` with a Blob, which uses
  `loadLibraryFromBlob`), and previews and places the elements Excalidraw restored. So the
  library is read by Excalidraw's own code, a dropped library file and Excalidraw's own "Add to
  library" still work, and their new items are kept in the personal library (`onLibraryChange`,
  through `LibraryHub`). A library file dropped while the panel is loading the library is not
  lost: the panel's update sees what Excalidraw holds when it runs.
- **Starter items are never stored.** They are bundled (`src/features/library/starter.excalidrawlib`,
  made by `npm run library:starter` from `scripts/starter-library/items.ts`), have ids starting
  `triya-starter-`, and storage refuses such ids. "Copy to My library" makes a personal item with
  a new id. A starter item cannot be renamed or deleted.
- **Merge by id.** Import (by file, and in a full backup) adds items whose id the device has not
  seen, counting items in the Trash, and skips the rest. Items without an id (version 1 files)
  get an id made from their content, so importing the same file twice adds nothing. An unnamed
  item is named after its first line of text, or "Untitled item".
- **Pictures in library items.** Excalidraw's library format has no place for image data, so a
  personal library file written by the app carries a `files` map like an `.excalidraw` file.
  Excalidraw ignores it; the app reads it back. Blobs used by library items, live or in the
  Trash, are kept by garbage collection.
- **Deleting is a Trash move** (kind `libraryItem`, shown as "from Library"), restorable for 30
  days, though TRASH-1 does not ask for it (PRD principle 3).
- **Placing** puts a copy in the middle of the view: new element ids, its own group, bindings
  and labels kept, selected so it can be moved at once. It is one undo step.

### D-041 · 2026-12-07 · Release readiness: what moved out of the shell, and how it is checked

Phase 12 (PERF-1, PRV-2, PRV-3, STO-7, PRD §2 and §8). ARCHITECTURE §11 and §12 have the details.

- **The shell made room by loading less up front.** The board's own tools (sheets, revisions,
  annotations, PDF insert, backup host, library panel and their canvas-menu entries) moved to a
  chunk, `src/features/board/tools.tsx`, fetched two frames after the canvas has painted, as the
  sheet tools already were. The update prompt, the About panel, persistent-storage request and
  Trash expiry moved to `src/app/background.tsx`, fetched once start-up has settled or when About
  is opened. The phone notice and the quick-sketch action load as they are needed. The shell went
  from 85.0 to 83.6 kB, with nothing visible later than before: `waitForCanvas` already waited
  for the sheet tools.
- **Feedback (PRV-3)** is a `mailto:` link built at build time from `VITE_FEEDBACK_EMAIL` (one
  plain address, checked by `src/core/feedback.ts`; anything else counts as unset). It is opened
  through an anchor, so the app makes no request. With no address, no feedback control exists.
  Tests set the address through `window.__triyaFeedbackEmail`, read only when the test flag is
  set, so one build serves both cases.
- **About** shows the version from `package.json` (`1.0.0-rc.1` then, `1.0.0` at the first release), the MIT licence, the
  privacy statement, the honest-limits statement (PRD principle 6), a short "Getting started" and
  the source link. It opens from the canvas menu and the home screen.
- **Install.** The browser's install offer (`beforeinstallprompt`) is kept from the first moment
  (`src/ui/install.ts`, called from `main.ts`) and offered as "Install the app" on the home screen
  and in About. Safari on iPad has no such offer, so About explains "Share, then Add to Home
  Screen" there while the app is not installed.
- **Installability is checked through Chrome itself** (`Page.getInstallabilityErrors` and the
  manifest errors over CDP, `tests/e2e/prv-2-installable.spec.ts`), not Lighthouse: Lighthouse 12
  removed its PWA category. The check needs a persistent profile; an incognito context always
  reports itself as a reason.
- **"Reload to update" saves first.** Every open editor registers its flush (`saveBeforeReload`);
  the prompt awaits them all before the new service worker takes over. Without it WebKit lost a
  stroke made a moment before.
- **Upright iPad.** The board bar moves to a row of its own below the canvas, where it has the
  full width; the canvas ends above that row (68 px: a touch target plus 24 px), so the row
  covers nothing of the drawing and zoom-to-fit uses the space that is really there. A floating
  row covered stamps at the bottom of a sheet. Shubham chose this on 2026-12-07; the CAN-1 test
  checks the canvas is the screen minus that row on an upright iPad and the whole screen
  elsewhere. The library sidebar, which covers the bottom bar there, shows the backup status
  under the library.
- **Drawing responsiveness (PERF-1)** is measured on a stored board of 1,000 elements: a
  freehand stroke and a pan, one synthetic pointer event per frame, against the same drawing in
  plain Excalidraw on the bench page, median of nine runs, at most 10 % more
  (`MAX_DRAWING_WORK_RATIO_VS_PLAIN_EXCALIDRAW`). What is compared is the page's main-thread work
  per frame (Chrome's `TaskDuration`), not the time between frames: at the screen's refresh rate
  both pages show 16.7 ms whatever they do, and with the rate unlocked the headless software
  compositor dominates and the numbers swing by 20 % between runs. Main-thread work varies by a
  few per cent and is where Triya Board's own code runs.
- **The sheet-edge dimming steps aside during a stroke or a pan** (SHT-6). The first
  measurement found freehand drawing doing about 20 % more work per frame than plain Excalidraw,
  all of it from the dimming canvas being on screen above the drawing. It now has a compositor
  layer of its own (`will-change`) and is taken off the screen while the pointer is down with any
  tool but selection, as it already was while something is dragged; it is back on pointer-up.
  Freehand work per frame is then level with plain Excalidraw (ratio 1.01 locally).
- **Upgrade rehearsal (STO-7)** uses storage captured from the real Phase 2 build by driving it
  like a person (`tests/fixtures/phase-2-database/capture.spec.ts`, run in a checkout of that
  commit), restored byte for byte into a fresh browser before this build first loads.
- **The manifest names only PNG icons.** Chrome picks PNGs anyway, and the existing manifest test
  requires every listed icon to be a PNG; the SVG icon stays as the page's favicon.
- **Third-party notices** are generated from `package-lock.json` (`scripts/notices.ts`), and a
  unit test fails when they are stale, so a new runtime dependency cannot arrive unlisted.

### D-042 · 2026-12-13 · Cloudflare Workers, a staging site, and a release button

Asked for by Shubham: "setup staging on cloudflare worker (staging with main branch) and add
readymade easy click action to deploy release version on triya-board.openengtools.com". Changes
D-003 (Pages) and D-018 (push to `main` deploys production). Guide: `docs/DEPLOY.md`.

- **Workers static assets instead of Pages.** Nothing had been deployed to Pages (the secrets were
  never set), so the move cost nothing. Cloudflare steers new static sites to Workers, and one
  `wrangler.jsonc` gives named environments, per-PR preview addresses and versioned deployments
  with rollback. The site stays assets only: no Worker script, so no code of ours runs on
  Cloudflare, and Workers Logs are off (PRV-1). `public/_headers` is unchanged; Wrangler 4.173.1
  was run locally against the build to confirm the headers on every path, including the
  `index.html` fallback for app routes, and offline start through the service worker.
- **`main` goes to staging, not production.** Production now changes only when someone clicks
  Release. That keeps the colleague trial (PRD §8) on a site that moves when Shubham decides, while
  `main` still gets a live, fully tested deploy on every merge.
- **The release button** (`release.yml`, `workflow_dispatch`) runs **only from a `v*` tag**
  (Shubham, the same day: "staging shall be from main but release shall be only from tag with
  v*"). The run refuses a branch, a tag not shaped `v1.2.3` or `v1.2.3-rc.1`, a tag whose
  `package.json` says another version, and a tagged commit that is not on `main`. It runs the
  whole suite on that commit and deploys the build it tested (D-003 still holds). The workflow
  never creates tags; Shubham makes them (GitHub Releases page or `git tag`). Running it from an
  older tag redeploys that release. Unlike the Deploy workflow it fails when the secrets are
  missing. It is a button, not a trigger on tag push, so a tag can be checked on staging first.
- **Names.** Workers `triya-board` and `triya-board-staging`; staging at
  `triya-board-staging.openengtools.com` (a one-level name, easy to type on an iPad); PR previews
  `pr-<number>-triya-board-staging.<subdomain>.workers.dev`. Production and staging are not
  served on `workers.dev`, so no second origin collects boards.
- **Wrangler is not a dependency.** The workflows pin it (`WRANGLER_VERSION`), and
  `wrangler-action` installs it. `config/wrangler.test.ts` checks the configuration's
  invariants: assets only, the production host, staging on another Worker and host, logs off.

### D-043 · 2026-12-13 · The drawing check measures the app once its offline copy is saved

The drawing half of PERF-1 (D-041) failed on GitHub after Phase 12 at a freehand ratio of 1.11
to 1.12 against the 1.10 limit (PR 24, then `main`). Shubham asked for the cause to be found and
fixed with the limit kept.

- **The cause was not the drawing code.** Each measurement opens a fresh browser context, which is
  the app's first visit: the service worker registers once start-up is over and downloads
  everything for offline use (671 files, 27 MB, with Chrome compiling every script it caches).
  That download ran through the measured strokes. A browser trace of the stroke showed the
  service worker busy for about 0.75 s of the 2 s, and the page's own work per frame higher
  because of it. Locally, with the same build: 4.96 ms per frame with the download running,
  4.05 ms with service workers blocked, 3.65 ms once the download had finished, against 4.50 ms
  for plain Excalidraw. The bench page has no service worker and downloads nothing.
- **The fix: the app is measured as on every later visit.** In each fresh context the app page
  first waits until its offline copy is saved (`navigator.serviceWorker.ready`), then reloads,
  and only then is the drawing put in view and measured. Both pages are therefore measured right
  after a fresh page load, and the 10 % limit is unchanged. excalidraw.com, which the PRD
  compares against, is also a PWA that downloads its own offline copy on a first visit.
- **What stays true.** On the very first visit, drawing in the first seconds competes with that
  download. It is listed under known issues in STATUS.md. The start-up checks still measure cold
  first visits, where registering waits until the canvas is up (ARCHITECTURE §11).

### D-044 · 2026-12-14 · A second cycle for the UI and the Explorer, run in parallel threads

After Phase 12 Shubham found the app's own UI basic and inconsistent next to Excalidraw, and
asked for a robust IDE-style folder tree. He had two third-party UI audits made of staging (Gemini
and ChatGPT) and asked for the best of both and of Claude's own suggestions. Plan:
[REDESIGN.md](REDESIGN.md), phases 13 to 22; §4 records, item by item, what was taken from which
audit and what was not.

- **The PRD is not changed.** New work has IDs of its own (UI-n, TREE-n) in REQUIREMENTS.md.
  HOME-3 stays: landing new users on Home with a template was not taken; a first-use cue on the
  blank canvas does that job.
- **Look values are bound to Excalidraw's CSS variables**, not copied from them (one audit gave
  hex values, the other its own palette), so a library upgrade carries the look along and
  Excalidraw stays unmodified. Excalidraw's indigo passes AA on white (4.7:1).
- **The editor is split by job**: identity and output at the top, Excalidraw's tools in the
  middle, view controls at the bottom right, one dock on the right.
- **The Explorer keeps the stored format.** Order stays automatic (name, number or last change),
  as Shubham chose (REDESIGN Q3); many-item moves and deletes are new
  single-transaction repository calls.
- **Phases run in parallel threads** where they own different folders. Decision numbers are
  reserved per phase (REDESIGN §7.1) so parallel PRs do not collide; STATUS.md rows are edited
  only by their own phase.
- **Gate U1 pauses** autodrive after Phase 13 for Shubham to approve the look (REDESIGN Q2);
  U2 and U3 do not pause, as D-002.
- **The audits are not committed**: they are third-party documents (CLAUDE.md). What was used
  from them is written out in REDESIGN.md.
- **Approved 2026-12-14** by Shubham with every default of REDESIGN §10: 36 px controls with a
  mouse, 40 px fields, 44 px by touch (Q1); autodrive pauses at U1 until he approves the look
  (Q2); automatic tree order (Q3); Duplicate board (Q4); Explorer in the editor and Ctrl+P (Q5);
  thumbnails kept on the device only (Q6); "Reset the canvas" removed from the menu (Q7).

### D-045 · 2026-12-14 · Documentation-only changes skip the test suites

Shubham saw the full end-to-end suite run on pull requests that changed only documents and asked
for an optimal test flow. The `main` ruleset requires `verify` and `e2e`, so the checks must still
report; a workflow-level `paths` filter would leave them waiting forever.

- A `changes` job (`.github/actions/changes`, `scripts/ci-changes.ts`) lists the changed files: a
  pull request's test merge commit against its base, a push against the commit before it. `verify`
  and `e2e` depend on it and are skipped by a job-level `if` when they are not needed. GitHub
  reports a job skipped by its condition as a passed required check.
- **Documentation** is Markdown outside `src/`, `tests/`, `scripts/`, `config/`, `bench/` and
  `public/`, plus `LICENSE` and the issue templates. Everything else is code, workflows and
  configuration included.
- **A document that code reads still runs `verify`**: any document whose file name appears in a
  string in the code folders (`docs/DATA-FORMAT.md`, `THIRD-PARTY-NOTICES.md`). This is found by
  searching the code on every run, not from a list someone must keep.
- **Fail safe.** When the files cannot be listed (a first push, an unknown commit) or `changes`
  fails, `verify`, `e2e`, the preview and staging run in full (`!cancelled()` and a `!= 'false'`
  test, so a missing answer means "run").
- The preview and the staging deploy follow `e2e`: a documentation-only change builds no preview
  and does not deploy staging again, since the app there is already the same. If a staging run
  failed and only documentation landed after it, re-run the failed run (Actions → Deploy → the
  failed run → Re-run jobs).
- The Release workflow is unchanged: it always runs the whole suite.
- Superseded pull request runs were already cancelled (`concurrency` in ci.yml and the preview
  job). Caching Playwright's browsers was not added: Playwright advises against it, as restoring
  takes about as long as downloading, and the system packages are installed either way.

### D-046 · 2026-12-14 · An empty list of bound elements is the same as none in the draft hash

Found by the Phase 13 session: the "Draft – changes since Rev X" banner (REV-9) could show when
nothing had changed. The only difference between the draft and the frozen revision was
`boundElements: []` against `boundElements: null` on unchanged shapes. Excalidraw writes either
for "nothing bound", depending on how the element got there, and the draft hash told them apart.
It made `rev-6-withdraw.spec.ts` flaky on `webkit-ipad` under load (6 of 24 runs on `main`).

- **`canonicalDraftContent` writes an empty `boundElements` as `null`**, so both forms hash the
  same. Every hash computed from now on uses this form: drafts, new revisions, imports.
- **Hashes already stored are not rewritten.** Revisions issued before this change keep a
  `contentHash` of the older text, and issued revisions are not modified. Rehashing them on
  start-up would mean reading every frozen scene and a stored-format step under §5.5 for what is
  only a banner.
- **Instead, a save accepts the older form.** When a drawing has an empty list,
  `legacyDraftContent` gives the text as it was hashed before. If that hash equals the board's
  `issuedHash`, the draft is exactly the issued revision and the save stores that hash as
  `draftHash`, so the board does not count as changed. Otherwise the current hash is stored. The
  extra hash is only computed when an empty list is present, which is rare.
- What this leaves: a revision issued before this change can still show a false banner in the
  case that caused the bug (the draft's list became `null` or `[]` after the issue), until the
  next revision is issued. That is no worse than before, and it cannot lose data: the banner and
  the DRAFT mark on a casual export are the only things the comparison drives.

### D-050 · 2026-12-14 · Control sizes follow the input (Q1)

Shubham approved the plan's default for Q1: 36 px controls with a mouse, 40 px text fields, and
44 px for both wherever the main pointer is a finger or a pencil.

- **CSS decides, by `(pointer: coarse)`.** `--tb-control-h` and `--tb-field-h` in
  `src/ui/tokens.css` are 36 / 40 px and become 44 px under that media query. An iPad reports
  coarse with a pencil too; a desktop with a touch screen reports fine for its main pointer, so a
  laptop keeps Excalidraw's own 36 px. The numbers are mirrored in `src/core/limits.ts`
  (`MIN_POINTER_TARGET_PX`, `FIELD_HEIGHT_PX`, `MIN_TOUCH_TARGET_PX`) and `tokens.test.ts` keeps
  the two in step.
- **Tests.** Every assertion that a control is a 44 px target now asks `minTarget(page)`
  (`tests/e2e/touchAudit.ts`): 44 on `webkit-ipad`, 36 on `chromium`. The iPad touch audit is
  unchanged at 44 px. `ui-tokens.spec.ts` checks the exact heights on both projects.
- CLAUDE.md, ARCHITECTURE §11 and TESTING were changed to say "44 px by touch".

### D-051 · 2026-12-14 · Tokens read Excalidraw's variables; one lint keeps look values in one file

- `src/ui/tokens.css` has three layers (base, semantic, layout, REDESIGN §5.1). The semantic
  colours equal Excalidraw 0.18.1's light and dark values; inside `.excalidraw` they read its
  variables (`--island-bg-color`, `--shadow-island`, `--color-primary`, …) so a library upgrade
  carries the look along. Our dialogs and the Home screen are outside `.excalidraw`, so the
  fallbacks matter; `tokens.test.ts` checks that every variable read exists in Excalidraw's
  stylesheet and that every text colour meets AA on every surface in both themes.
- **Own colours**: only `--tb-ok`, `--tb-attention` and `--tb-danger` (and their pale
  backgrounds), which Excalidraw has no colour for. The old blue accent (#2f6fed) is gone;
  Excalidraw's indigo already passes AA on white (4.7:1). Text in the accent colour uses its
  darker step (#5b57d1), which passes on the grey surface too.
- **Selected** is the pale lavender tile with a dark indigo icon (Excalidraw's
  `--color-surface-primary-container`), not a solid fill; solid fills are for primary actions.
- **Assistant** is declared in `tokens.css` from the very files Excalidraw ships, so the build
  keeps one hashed copy of each weight (400, 600, 700) and the service worker precaches it.
- **`scripts/lint-css-tokens.ts`** (in `npm run lint`) fails on a hex colour, a colour function,
  a named colour, a font family or a px border radius in any stylesheet but `tokens.css`, var()
  fallbacks included. The rule is in `scripts/cssTokens.ts` with its own test.

### D-052 · 2026-12-14 · The theme is applied before the first paint by a tiny plain script

The Phase 1 known issue (a remembered dark theme applied only once storage had opened) is closed
by `public/theme.js`: a 0.2 kB classic script in `index.html`'s head that reads a copy of the
choice from local storage (`triya:theme`, written by `src/ui/themeStore.ts`) and sets
`data-theme` before the browser paints. An inline script would need a hash in the CSP, and
`config/csp.test.ts` rightly forbids any inline script; a module runs too late. The database
stays the truth: when it answers, the copy is corrected. `index.html` also carries a static
skeleton (`.tb-skeleton`, the shapes of the canvas's menu, toolbar, zoom and help in the theme's
colours) that React replaces, and `LazyScreen` and the canvas loader show the same skeleton, so
no frame is a blank page (UI-20).

### D-053 · 2026-12-14 · One dialog layout, one Escape for all overlays

- `src/ui/kit/Dialog.tsx` (re-exported by `src/ui/Dialog.tsx`, so every dialog adopted it):
  header with the title (the accessible name) and a × ("Close dialog"), a body that scrolls, and
  the `tb-dialog__actions` row as a sticky footer, secondary actions left and primary right
  (CSS `order`, no change to the dialogs themselves). The dialog is as wide as its footer needs
  (`width: max-content`, the body made `contain: inline-size`), at least 440 px, so a footer of
  five buttons (Backup and storage) is one row at 1024 px and on an upright iPad.
- **Escape** is handled once, on the window in the capture phase, for the newest overlay
  (`src/ui/kit/layers.ts`): menus, popovers, inline edits and dialogs push a layer. It works
  wherever the keyboard is, which fixes audit B's Move dialog (every control disabled, focus on
  the page, Escape ignored). When every control is disabled the title takes the keyboard.
- **Focus** returns to the control that opened the dialog; when that control has gone (it was in
  an action sheet that the dialog replaced) to the one that opened that sheet. It is not moved
  when something else already has it.

### D-054 · 2026-12-14 · Toasts at the bottom; the gallery is a build of its own

- **Toasts** (UI-9) are bottom-centre, above the bottom row (`--tb-bar-h`, taller on an upright
  iPad), in a polite live region; errors are alerts and stay until closed, others go after 6 s
  (`INFO_NOTICE_MS`). `showNotice(kind, text, { action })` adds one action such as "Undo". The
  toast's text lets the pointer through to the drawing; only its buttons take it (a stamp under a
  toast could not be dragged otherwise).
- **The component gallery** (gate U1) is `bench/gallery`, built by its own Vite config into
  `bench/dist/dev/gallery/` and served by the bench's preview server
  (`http://localhost:4174/dev/gallery/`, `npm run gallery` in development). A separate build, so
  the bench page, the PERF-1 baseline, is byte for byte what it was; the app's production build
  has no gallery (`ui-gallery.spec.ts` checks `dist`).

### D-055 · 2026-12-14 · The editor's own controls sit in Excalidraw's zones, measured not guessed

- Excalidraw has no top-left render prop, so the **document island** is placed by `EditorScreen`
  over the canvas. `src/excalidraw/topRow.ts` measures Excalidraw's menu button and toolbar (a
  `ResizeObserver` on its layer, so a docked sidebar counts) and gives the island the room
  between them as `--tb-doc-left` and `--tb-doc-room`. The title shortens inside that room; the
  number and the status never do. With less than 320 px of room (`ISLAND_FULL_ROOM_PX`) the
  island goes compact: the breadcrumb hides and the status keeps its dot, with the word for
  assistive tech and in the tooltip.
- The **PDF menu** uses `renderTopRightUI`; the **view group** and the compact backup status use
  Excalidraw's `Footer` (one row, `justify-content: space-between`); Excalidraw's help stays
  last. Nothing is drawn over Excalidraw's own controls, which `ui-zones.spec.ts` checks at the
  seven viewports with a 70-character title, the cue, a tool active and the sidebar open.
- **Upright iPad** (D-041): the island and the PDF button go in a row of their own under the
  canvas. The view group stays in Excalidraw's bottom row, where it fits beside the backup
  status; the phase file had put it in the own row, which would have needed a second row.
- Tapping the name opens "Title and number…"; a mouse click waits `DOUBLE_CLICK_WAIT_MS` (250 ms)
  for a double-click, which edits the title in place. A tap opens the dialog at once.

### D-056 · 2026-12-14 · The backup status stays on screen; the status popover holds a copy

- The bottom bar is gone, but STO-3 asks for the backup status to be always visible. The compact
  `BackupStatus` (unchanged, test id `backup-status`) sits at the left of Excalidraw's bottom
  row, and the status popover holds a second, full one (`popover-backup-status`). Phase 20 owns
  its wording; the draft banner is replaced by the island's "Draft · since Rev X".
- A failed save keeps "Could not save" with Retry until a save succeeds. Retry touches the
  autosaver and flushes at once.

### D-057 · 2026-12-14 · The main menu: groups, icons, one row height, no "Reset the canvas"

- Triya Board's items are built in `src/features/board/tools.tsx` (lazy) and handed to the canvas
  with a group and an icon; `ExcalidrawCanvas` renders a `MainMenu.Group` per group (Board,
  Insert, Output, View, Help) with our items first and Excalidraw's default items after them
  (Export image in Output; Find on canvas and the background colours in View; Help in Help).
  `MainMenu.DefaultItems.ClearCanvas` is not rendered (Q7): it cleared a draft outside the Trash.
- Every row of the main menu, ours and Excalidraw's, is `--tb-target` high (36 px with a mouse,
  44 px by touch), so the rows match. Excalidraw's own menu rows grow to 44 px by touch with them.
- Excalidraw's menu button has no accessible name. `nameMenuButton()` sets `aria-label="Main
  menu"` on it after each render: an attribute on its element, not a patch of its code.
- The Board group has both "Rename" (in place) and "Title and number…" (the dialog).

### D-058 · 2026-12-14 · The annotation rail takes Excalidraw's active-tool state

- A rail tool is Excalidraw's custom tool (`setActiveTool({ type: "custom" })`, as D-039 drives
  it), so no Excalidraw tool shows as active; Escape returns to the selection tool. The rail holds the four tools only; Grid and Snap moved to the view
  group.
- While a tool is active an instruction line sits above the bottom row (role `status`), and
  toasts move up above it. "Renumber balloons" shows beside the rail while the balloon tool is
  active or a balloon is selected, with how many labels it would change (`renumberCount` in
  `src/smart/annotations.ts`, the same order as `renumberBalloons`); it is disabled at zero.

### D-059 · 2026-12-14 · The first-use cue is remembered per device in `settings`

- The cue shows on a board with no elements while the selection tool is active and no sidebar is
  open, under Excalidraw's hint line. It goes for good on dismissal (`settings` key
  `firstUseCueDismissed`, a new key, not a format change: settings stay on the device) and for
  this board once something is drawn. Its buttons are Add a sheet… and Insert PDF pages….
- It is not shown in a read-only window.

### D-060 · 2026-12-14 · The dock is Excalidraw's own sidebar, with a tab per view (UI-11)

- The dock is Excalidraw's `DefaultSidebar` with our tabs *Library*, *Sheets (n)* and
  *Revisions* and Excalidraw's own *Find*, which already lives in that sidebar. The stock
  library tab is not offered (it links to the online library, PRV-1): a request for it opens our
  Library tab instead. Everything goes through public props: `docked`/`onDock` for the pin,
  `Sidebar.TabTrigger` and `Sidebar.Tab`, `DefaultSidebar.Trigger` for the launcher, and
  `UIOptions.dockedSidebarBreakpoint` set to `DOCK_MIN_CANVAS_WIDTH_PX` (1229, Excalidraw's own
  default, now in `limits.ts`). No patch and no deep import.
- Our tabs' bodies are mounted with Radix's `forceMount` (a prop `Sidebar.Tab` hands through), so
  a tab keeps its scroll and state when another is shown; Excalidraw's CSS hides the inactive
  ones, which takes them out of the tab order too.
- The width is `--tb-dock-panel-w` (340 px) plus Excalidraw's own padding, set by overriding
  `--right-sidebar-width` in `dock.css` (the one `!important`: Excalidraw writes the variable
  inline).
- Rules that do not need React live in `src/excalidraw/dock.ts` (mode, tab names, labels,
  remembered state) and are unit tested; `Dock.tsx` renders and watches.

### D-061 · 2026-12-14 · Docked, the rail moves left of the dock; over the canvas, it goes under it

- Pinned and wide enough, the dock sits beside the canvas: `--tb-dock-w` is set on the root to
  the dock's measured width, and the annotation rail sits 12 px to its left. Unpinned, or pinned
  on a canvas too narrow to dock (every iPad), the dock lies over the canvas and the rail hides
  under it, as it did under the library before (`dockOver` in the annotations controller). The
  phase allowed either for the overlay; moving the rail across the canvas for a panel that
  closes on the next tap would move the user's tools under their finger.

### D-062 · 2026-12-14 · The dock's tab and pin are remembered per device; it never closes by itself

- `settings.dock` holds `{ tab, pinned }` (a new settings key, not a format change: settings
  stay on the device). The launcher opens the tab shown last; "Sheets (n)" in the PDF menu and
  the main menu and the first-use cue open the Sheets tab.
- The dock stays as the user left it after Add sheet or Fit to drawing. Closing it after placing
  a sheet was tried and dropped: it broke the flow of placing several sheets in a row.
- Opening or closing it from code while a pointer is down on the canvas waits for the pointer to
  come up, so the canvas never resizes under a stroke.

### D-063 · 2026-12-14 · A board's strip follows its project until another option is chosen

- The Sheets tab shows where the strip comes from: "Project default · Minimal", or "Chosen for
  this board · project default is Minimal" with "Reset to project default". Choosing the option
  already in force changes nothing, so it cannot turn into an override by accident; choosing
  another one is the override. There is no separate "Override" switch: the radio group is it.
- The author line is previewed as it prints ("Drawn by: S. Patil"), in the tab and in the author
  dialog, with where the name is kept (TTL-3).

### D-064 · 2026-12-14 · Escape and focus in the dock; dialogs over it stay inside

- Over the canvas the dock pushes a layer on the kit's stack (D-053), so Escape closes a menu or
  dialog opened over it first, then the dock, then an annotation tool. Docked, Escape leaves it.
- Opening the dock from outside it moves focus to the tab's first useful control (Add sheet,
  or the tab's heading, which has `tabIndex=-1`); closing it puts focus back where it came from.
- Excalidraw closes its sidebar on a pointer down outside it unless the target is inside
  `[data-prevent-outside-click]`. The kit's Dialog backdrop and Popover carry that attribute, so
  a dialog or menu opened from the dock does not close the dock under it.
- "Fit to drawing" is disabled on a board with nothing but sheets on it, with the reason under
  it; the old toast for that case stays for a board whose content is all on sheets already.

### D-065 · 2026-12-14 · The Explorer replaces the project tree and its action sheets (TREE-1 … TREE-8)

- `src/features/projects/` is retired. Its project dialog moved to `src/features/explorer/`; the
  tree, the action sheet and the name dialog are gone. Home shows `<Explorer>` where the tree
  was; Home's layout stays Phase 19's.
- The logic is pure and lives beside `core/tree.ts`: `core/explorer/items.ts` (item keys
  `kind:id`), `selection.ts` (single, toggle, range, siblings; pruned by id after a refresh),
  `keyboard.ts` (the WAI-ARIA tree pattern as a reducer from a key press to one command, plus
  type-ahead that resets after 700 ms) and `plan.ts` (move and trash plans). The component only
  turns commands into state and storage calls.
- One row has the keyboard (roving `tabindex`), kept by key, not by element, because rows are
  virtualised from 200 rows on (`TREE_VIRTUAL_FROM_ROWS`, 30 rows of overscan), measured against
  the window's scroll. A new item's field is a row of its own under its parent.
- The row menu is the kit Menu, opened by right-click, Shift+F10 or the context-menu key, the
  "…" button, and a long-press by finger or pencil (the kit's `LongPress`). Select mode (a
  toolbar button) gives touch the same multi-select as Ctrl- and Shift-click; the selection bar
  offers Move to…, Move to Trash and, for one item, Export.
- Test ids that kept their meaning were kept (`tree-project`, `tree-folder`, `tree-board`,
  `data-id`, `data-name`, `data-depth`, `tree-toggle`, `tree-link`, `tree-actions`, the dialogs'
  ids). Menu items are `menu-<action>` in `tree-menu`.

### D-066 · 2026-12-14 · Many items move or go to the Trash in one transaction; Undo is an inverse

- Storage gains `organise.move(items, to)` and `organise.putBack(places)`, and
  `trash.trashMany(items)` and `trash.restoreMany(entryIds)`, each one read-write transaction
  that re-reads the items and the destination and runs the same pure plan again on that fresh
  data. A refusal is a typed error (`ItemNotFoundError`, `BoardNotFoundError`,
  `InvalidMoveError`, `NameTakenError`) and writes nothing. All four go through `trackChanges`.
- A folder selected with something inside it moves once, carrying its contents; a project can be
  a destination but is never moved. The result lists the board numbers already used in the
  destination project, which the toast names (ORG-3: a warning, never a block).
- Undo is the inverse, not a snapshot: a move is undone by `putBack` with the exact previous
  places, a delete by restoring the Trash entries it made (newest first), a rename by renaming
  back. Undoing something new (a folder, a project, a duplicate) moves it to the Trash, because
  nothing is destroyed outside the Trash. The last `TREE_UNDO_STEPS` (20) changes of the session
  are kept, in memory only; Ctrl+Z in the tree and each toast's Undo take the newest.
- One Explorer toast is shown at a time: a newer change replaces it, and it goes when the
  Explorer does, so toasts do not pile up over the tree.

### D-067 · 2026-12-14 · Two folders in one place cannot share a name; boards can

A second live folder with the same name (trimmed, any case) in the same project or folder is
refused, as a file system would refuse it: by the inline field before anything is written, and
by storage inside the transaction (`NameTakenError`) for create, rename and moves, so another
window cannot slip one in. Duplicates that already exist stay as they are; nothing is renamed or
migrated, so the stored format is unchanged. Board titles may repeat, since boards are told apart
by their numbers.

### D-068 · 2026-12-14 · A new board is named in place and takes the next free number

A new board's title is typed in place in the tree, beside the number it will get (the project's
next free number, DOC-2) and where it goes ("SK-001 is the next free number · in Sketches"). The
board opens once it is named. Another number is set afterwards in "Title and number…", which
still warns about a number in use (DOC-3); the old dialog that asked for both up front is gone.
Each project row has its own "New board" button. **Duplicate** (TREE-13, Q4) copies the draft and
its pictures into a new board beside the original, titled "… (copy)", with the next free number
when the original had a number, and no revisions, in one transaction.

### D-069 · 2026-12-14 · Order, filter, chips and the live tree need no format change

- The order (name, number, last changed) is the settings key `explorerSort`; an unknown value
  reads as name order. Unfiled stays first under every order and folders come before boards.
- The filter matches names without regard to case, keeps the path to each match open and shows
  everything inside a matching project or folder.
- Revision chips (`Rev B`, `Draft · since Rev B`) come from `revisions.latestLabels()`, one pass
  over the revisions table when the library is read.
- The tree follows changes from another window (TREE-11; closes the Phase 2 known issue): the
  library re-reads on the `triya-changes` channel and when the page becomes visible again,
  coalesced to one read per frame. Folds, focus and selection are kept by id.

### D-070 · 2026-12-14 · Explorer drag and drop is a pointer gesture over the move plan (TREE-9)

- **Pointer events, not the HTML drag API**, so a mouse, a finger and a pencil behave the same,
  iPad Safari included. The gesture is a pure state machine
  (`features/explorer/dragGesture.ts`: idle → pressed → armed → dragging); the hook
  `useTreeDrag` (`dragTree.tsx`) feeds it the page's events and draws what it decides. A mouse
  drag starts after `TREE_DRAG_MOUSE_PX` (6). A finger or pencil holds still
  (`LONG_PRESS_SLOP_PX`) for `TREE_DRAG_HOLD_MS` (400): the row lifts ("armed"), and the next
  move past the slop drags it. Moving earlier is a scroll and lets the row go.
- **The long-press menu stays** (Phase 16): at 500 ms it opens as before, so a finger that holds
  and lets go gets the menu; a finger that holds and moves on drags, and the menu closes. This is
  how iOS treats a long press on a file too.
- **The drag owns its events.** From the press to the end, the hook listens on the window in the
  capture phase; while a row is armed or dragging, moves and the release stop there, so nothing
  else on the page (Excalidraw, once Phase 21 puts the Explorer in the editor) sees them. A
  blocking `touchmove` listener on the list, present from the start, holds the page still under
  an armed finger, which would otherwise scroll and end in `pointercancel`. A second pointer, Esc,
  `pointercancel` and the window losing focus cancel.
- **Validity is `planMove`**, the same plan as "Move to…" and paste, checked when the target
  changes, never per move; the drop calls the same `moveItems` (one transaction, the clash toast,
  Undo). A refused drop says why in a toast and writes nothing. A drop where the items already
  are, or outside the tree, does nothing and says nothing.
- **What is drawn.** A ghost by the pointer (beside a mouse, above a finger) names the item or
  "3 boards" and where it would go, or "Not allowed: …" (it is a polite live region). The target
  is drawn as one block: the project or folder row and every row inside it, as a file explorer
  does. A board under the pointer stands for the place it is in. The phase file's "line for here"
  is left out on purpose: the order is automatic (Q3), so a line between rows would promise a
  position that the drop does not keep. A folded project or folder held under the pointer opens
  after `TREE_DRAG_OPEN_MS` (600). The list scrolls within `TREE_DRAG_EDGE_PX` (48) of the edge
  of its window, up to `TREE_DRAG_SCROLL_PX` (18) a frame, and only towards rows out of sight, so
  dropping on the last row of a short tree never scrolls the page under the pointer.
- Projects are not dragged (a project is a root). The pointer moves only the ghost and a hit test
  (`elementFromPoint`); React draws again when the target changes.

### D-071 · 2026-12-14 · A drawing file dropped on the Explorer goes to that folder (TREE-10)

- Each tree row carries `data-drop-project`, `data-drop-folder` and `data-drop-name`: a project
  or folder row names itself, a board row the place it is in. The window's capture drop listener
  of D-023 (`useDroppedFiles`) still takes every drop first; it hands the drop's target element to
  the lazily loaded Home module (`dropPlaceOf`), so the app shell does not grow.
- `boards.importScene` takes an optional place (an additive field; no format change). It must
  still be there, or the file is reported and nothing is created. Otherwise EXP-5 holds: no
  sheets, number or revisions.
- Dropped on a row, the new boards stay in the tree, announced in a toast ("“Pump room” was added
  to Incoming", with Open for a single one): the person is putting things in order. Dropped
  anywhere else, a single file still opens at once and several go to Unfiled. Zips still go
  through the import preview of the Backup dialog.
- While files are dragged over the tree, the target block shows as for a drag inside the tree,
  and a folded folder opens after the same 600 ms.

### D-075 · 2026-12-14 · Board thumbnails are raster pictures in a cache table of their own (UI-19)

Phase 18, with Shubham's Q6 default: thumbnails are kept on the device only.

- **A table, `thumbnails`, keyed by board id**, added by a Dexie version step inside generation 1
  (`[boardId+draftHash]` is indexed, so Home learns which pictures are outdated without reading
  their bytes). Additive (ARCHITECTURE §5.5): data written before opens unchanged, and a build
  that does not know the table opens the database all the same (Dexie opens a newer version
  without upgrading it). Both are unit tests in `src/storage/thumbnailsRuntime.test.ts`.
- **A cache, not work.** Writes to it are not noted for the backup status or announced to the
  mirror (`changeTracking` does not wrap it), and exports, the mirror and search never read it
  (`src/format/thumbnailsExcluded.test.ts`). A picture stays while its board is in the Trash, so a
  restored board has it, and goes when the Trash lets the board go; the same transaction also
  removes pictures whose board is gone some other way (an older build emptying the Trash). A
  board with nothing drawn keeps no picture (Home shows "No drawing yet"), and that cache row is
  simply dropped: it is not something the user made, so the Trash rule does not apply.
- **WebP (PNG where Safari cannot write WebP), not SVG.** The phase file allowed either. An SVG
  shown in an `<img>` cannot load the page's fonts, so its text falls back to the browser's, and
  the SVG of a large board is larger than the picture. Excalidraw's public `exportToCanvas` draws
  the board light on white with its own fonts; it is fitted into 480 × 270 px with a 12 px margin,
  centred, never enlarged past its own size. A busy board is a few kilobytes (pump room: 3.9 kB).
  Pictures inside the drawing come out at the size the thumbnail shows them.
- **When a picture is made.** In the editor, after a save whose draft hash differs from the
  picture's; at most once in 10 s per board, the last save always pictured in the end; never
  while a pointer is down, nor within 2 s of one going up, and then in an idle callback (a timer
  where Safari has none). The pointer is watched with pointer-down and pointer-up listeners only,
  from the moment the board's tools load, and the canvas's own `cursorButton` is asked as well.
  Not on storage's critical level (STO-5). Boards over 3 000 elements get an empty picture row
  for that draft, so they are not tried again until they change. Measured: 40 to 70 ms for a
  board of 1 000 shapes and three sheets on the development machine.
- **The maker's code is fetched when the open board's page is first idle, never by a save.**
  Chrome leaves a new service worker waiting for good when the page fetches code in the moment
  after "Reload to update" asks it to take over, and that button starts with a save. Found by
  `update-prompt.spec.ts` on PR 33; it holds for any code fetched then, so other lazy loads that
  can follow a save should do the same.
- **The storage meter counts them by construction.** It reads the browser's estimate for the whole
  site (`navigator.storage.estimate()` in `storageGate.ts`), which includes every IndexedDB
  table, so the pictures' bytes are in the STO-5 numbers without code of their own.
- **Home makes missing pictures** 1.5 s after it is shown, most recently opened boards first, at
  most ten a visit, one at a time, each in a quiet moment, and stops when Home goes. It loads the
  canvas chunk (precached) only when there is a picture to draw. A start that goes straight to a
  board never runs it.
- **The editor's hook is in the board's tools, not in `draftSaver.ts`** as the phase file
  suggested: `draftSaver` is in the app shell, where even a lazy import costs about 0.7 kB of the
  85 kB budget (its preload list and the code it pulls in). `tools.tsx` is fetched after the
  first paint and already hears every save (`saveCount`, `savedHash`); one line there,
  `useBoardThumbnail(...)`. The shell grew by 0.1 kB (the loader's new export).
- **Shown** by `BoardThumbnail` (lazy, for Phase 19): an `<img>` from a `blob:` address, revoked
  when it unmounts, never markup in the page (the CSP already allows `img-src blob:`); in dark
  mode through `--tb-picture-filter`, Excalidraw's own `invert(93%) hue-rotate(180deg)`, so one
  light picture serves both themes. A picture made in another window replaces the shown one at
  once (a `BroadcastChannel`, `triya-thumbnails`, that carries only a board id).

### D-080 · 2026-12-14 · Home shows one collection of boards, seen from a place (UI-18)

Phase 19. The rules are pure, in `src/core/collection.ts`; the screen is `src/features/home/`.

- **Places.** Recent (the 8 boards opened last, `RECENT_BOARDS_SHOWN`), All boards, a project, a
  folder, or what a search found. A project or folder holds **everything below it**, subfolders
  included, so selecting a folder gives the register of all its drawings; cards show the path
  only where it is not obvious (Recent, All boards, search).
- **Issue state** is the Explorer chip's rule (TREE-1, REV-9): issued and unchanged, changed since
  the latest live issue ("Draft changes"), or never issued. A board whose every revision was
  withdrawn counts as never issued. The quick filters are these three plus All.
- **Orders.** Last opened (the default, newest first), Number (numeric-aware, boards without a
  number last either way), Title, Last changed, Latest issue (by the typed date of issue, never
  issued last) and Project. Choosing the order in use turns it round. A search keeps title and
  number matches before drawing-text matches and applies the order within each group.
- **What is kept.** The place, the filter and the main pane's scroll position live in memory while
  the app is open, so coming back from a board finds them. The view (cards or register), the
  order and the left pane's width are also stored in `settings.homeView`, read with the tree's
  folded state before the first listing. A search is not kept: Home comes back to its place.
- **Dates** are short in cards ("Today", "Yesterday", "11 Dec", "11 Dec 2025"), with the full
  moment in the `title` and in visually hidden text for screen readers. Formatters are made on
  first use (D-025). The register's Issue column shows the card's chip ("Rev A", or "Draft · since
  Rev A") with that issue's date, or "Never issued": one column, so the register fits beside the
  tree on an iPad in landscape without scrolling sideways. Storage gained
  `revisions.latestIssues()` (label and date per board, one pass over the small rows) and Home
  derives `latestLabels` from it.
- **Sparse states.** One board in the whole app shows its card and "Continue drawing"; an empty
  project or folder explains itself with "New board" and "New folder"; a filter that leaves
  nothing says so with "Show all". No placeholder cards.

### D-081 · 2026-12-14 · Home drives the Explorer by one prop and one window event

Phase 19 mounts the Explorer without reshaping it (REDESIGN.md §7.1). Two additions, named in the
PR:

- **`onPick(item)`** is called when the person picks one row by click, tap or arrow keys. Home
  shows a picked project or folder; boards still open. Selections the Explorer makes itself (a
  new folder) are not reported, so they never move the main pane.
- **`triya:explorer-command`** (`sendExplorerCommand`, `src/features/explorer/commands.ts`):
  `menu` opens the Explorer's own row menu at a card's "…" button, so a card has exactly the
  board's tree menu; `new` starts the inline name field of a new board or folder in a place
  (Home's empty state); `select` selects a row and unfolds its parents, or clears the selection
  (Recent, All boards and the breadcrumb). A window event keeps the Explorer's state its own and
  costs Phase 17's and 21's work nothing.

### D-082 · 2026-12-14 · Home's left pane: resizable on a desktop, a push drawer on an upright iPad

- **Desktop.** 240–320 px, 272 by default, by a splitter (WAI-ARIA window splitter: drag, arrow
  keys, Home and End); remembered in `settings.homeView`. The pane holds Recent, All boards, the
  Explorer (scrolling on its own) and, pinned at the bottom, the Trash with its count and the
  backup status, which keeps one line in every state (the Phase 9 wrap). The Explorer's project
  "New board" shows its icon only there, and the tree leaves out project prefix badges and board
  issue chips: the cards and the register show both, and in 272 px they left names cut to a
  few letters.
- **By touch** the pane is 320 px and has no splitter: a handle a finger can hit would take more
  room than it gives, and the Explorer's 44 px toolbar needs that width to stay one row.
- **Below 960 px** (an upright iPad, `HOME_DRAWER_BELOW_PX`) the pane is a drawer opened from the
  header's Explorer button. It **pushes** the boards over instead of covering them: nothing
  modal, no scrim, every card still reachable while the tree is open. It starts shut (the boards
  get the full width) and remembers its state for the tab in `sessionStorage`.
- **Header**, one row from 1024 px: brand, search (Ctrl+K or ⌘K, Esc clears), "Open file…" (icon
  only below 1100 px), Quick sketch with Alt+N, and "…" with the theme, About, Install and
  Feedback.

### D-083 · 2026-12-14 · The theme can follow the system

Home offers Light, Dark and System (UI-18). `settings.theme` may now be `"system"`, and so may
the copy `public/theme.js` reads. `theme.js` is unchanged: it applies only light or dark, and
with no `data-theme` the tokens already follow `prefers-color-scheme` (D-052), so a system
choice paints right on the first frame. The theme store keeps the choice and the theme on
screen, and follows the system's changes while the choice is System. The editor's "Toggle
theme" chooses light or dark outright. Home gets the choice and its setter as props from
`App`: importing the theme store from Home split a shared shell chunk in two (+0.3 kB); the
props cost 0.1 kB. The shell is 84.6 of 85 kB after this phase (merged with Phases 14 and 17).

### D-090 · 2026-12-14 · The Explorer beside the canvas outlives each board's editor (TREE-14)

The editor is made anew for every board (`EditorScreen` is keyed by the board's id, which saves
and lets go of the old board first, ARCHITECTURE §5.4). A panel inside it would vanish and come
back, unscrolled, at every board change.

- **`BoardScreen`** (the `/b/:id` route) holds the keyed editor and, beside it, a "side": the
  Explorer panel and quick open (`EditorSide`). The board's tools hand the side over once they
  have arrived (`onSide`), so nothing of it is on the first paint. The side stays mounted while
  the person goes from board to board.
- **It draws into one element** (`sideHost().root`) that each board's editor moves into its own
  `<main>` in a layout effect, before paint. `<main>` is `position: fixed`, a stacking context:
  inside it the panel sits at `--tb-z-side` (3), over the drawing and under Excalidraw's own
  toolbars, menus and popovers (its layer UI is at 4). Outside it, the panel would have covered
  Excalidraw's main menu.
- **Placement**: floating 12 px from the left, `clamp(280px, 28vw, 360px)` wide, from below the
  top row to above the bottom row, so the menu button, the document island, zoom and undo stay
  reachable. Where Excalidraw's toolbar is wide for the window (below 1366 px, or by touch) its
  hint line under the toolbar reaches over that place, and the panel starts below it (112 px).
  While it is open, Excalidraw's shape properties (`.App-menu__left`) stand beside it, toasts
  centre on what it leaves, and the first-use cue steps aside, as it does for the library.
- **Remembered** open or closed on this device in `localStorage` (`triya:editor-explorer`).
- **Keys stay in the panel.** Excalidraw listens on the whole document; the panel stops key
  events at its edge, so a letter typed on a row is the tree's type-ahead, never a drawing tool.
  Escape closes the panel once nothing inside it wanted Escape (a menu, a field, a selection),
  and the keyboard goes back to the island's Explorer button.
- **Fresh, not busy**: the panel reads the tree again 800 ms after the last stored change
  (`EDITOR_EXPLORER_REFRESH_MS`), never once per autosave, and only while the window is visible.

### D-091 · 2026-12-14 · Opening a board from the panel goes the way of Home

Opening another board from the panel or quick open only changes the address. The old editor
then unmounts as it does when leaving through Home: its autosave flushes, and its lock is let go
only after that save has landed; the new editor asks for its own lock (STO-6 unchanged, a board
open elsewhere opens read-only). No second path to keep in step. The panel shows the new board
quietly (highlighted and scrolled to, keyboard not moved), and "New board" starts next to it:
the Explorer's new `reveal` prop (below) makes the open board the row its toolbar works from.

### D-092 · 2026-12-14 · Quick open is our own combobox, one download with the panel

- **Own component** (`src/features/quickopen/`): Excalidraw 0.18.1 does not export its command
  palette. A WAI-ARIA combobox over a list box: the keyboard stays in the field; arrows (and
  Ctrl+P again) move, Enter or a tap opens, Escape closes and gives the keyboard back.
- **Order** (`core/quickOpen.ts`, pure): nothing typed lists recently opened boards without the
  open one, so Enter goes back to the previous board. Typed words use search (SRCH-1): a board
  whose number is the query, then whose number starts with it, then search's order (names
  before canvas text, recent first). Words found on the canvas are marked and labelled "On the
  drawing". At most `QUICK_OPEN_MAX_RESULTS` (50).
- **Ctrl+P** (⌘P on a Mac) is caught on the window in the capture phase, before Excalidraw (which
  answers it with a hint about its own palette) and before the browser prints. Not while a field
  or a canvas text has the keyboard, and not while a dialog or menu is open. By touch, the
  panel's search button opens it.
- **What is typed while its code arrives** (the first Ctrl+P) is kept for its field and kept
  from the canvas, where a letter would pick a tool.
- **One download** with the panel: quick open shares the tree's code with Home, and a chunk of
  its own split three more shared chunks out of Home's, each named in the app shell's preload
  list.

### D-093 · 2026-12-14 · What Phase 21 adds to the Explorer and the island

- The Explorer gets one prop, `reveal: { item, select, focus }` (additive, beside D-081's
  `onPick`): it unfolds what is above the item, makes it the keyboard's row (the toolbar's "New"
  buttons start there), optionally selects and focuses it, and scrolls it into view. A prop
  rather than a window event, because the panel's tree mounts only once its data is read.
- The document island takes the Explorer button and the breadcrumb from the board's tools in one
  slot after Home. The breadcrumb is a button now: it opens the panel on the board's folder (or
  project root), selected and focused. Unfiled still has no breadcrumb, and a compact island
  still leaves it out.
- The app shell is 84.7 of 85 kB after this phase (+0.1): the route's side slot and the island
  slot; everything else is in the board's tools chunk or the panel's own.

### D-047 · 2026-12-14 · Browsers and their system packages come from a cache

Main's staging job was cancelled twice at its 45-minute limit, and a pull request's `e2e` job at
its 30-minute limit, with no test failing: installing the browsers took 20 to 34 minutes instead
of about one. The log showed the browsers themselves arriving in 10 seconds and the 220 MB of
Ubuntu packages WebKit needs arriving at 189 kB/s from a slow mirror.

- `.github/actions/browsers` replaces `npx playwright install --with-deps` in ci.yml, deploy.yml
  and release.yml. It points apt's download folder into a cached folder, keeps the packages, and
  caches that folder with `~/.cache/ms-playwright` (`actions/cache`). On the next run apt still
  reads the package lists but downloads only packages that changed since; each cached package is
  checked against the list's checksum before it is installed.
- The key holds the Playwright version and the runner image, restoring from the nearest older
  entry, so an image or Playwright upgrade reuses most of what is there. `apt-get autoclean` drops
  packages the mirror no longer offers. Caches made by pull requests are never read by `main` or
  by Release, which only see caches made on `main` (GitHub's cache scoping).
- Time limits are raised for a cache miss on a slow mirror: `e2e` 30 → 60 minutes, `staging`
  45 → 75, `release` 60 → 90. The suites themselves take about 20 to 25 minutes.
- The documentation-only skip (D-045) is unchanged.

### D-085 · 2026-12-14 · One readiness check decides what the board can give (UI-15)

`outputReadiness()` in `src/core/readiness.ts` is pure and is the only place that decides the
PDF actions; the PDF menu, the Revisions tab and the main menu read it.

- **States.** `empty` (nothing printable: both PDF actions off with "Draw something or insert a
  PDF to get started.", and "Insert PDF…" offered), `no-sheet` (content but no sheet: "Download
  draft PDF" is a casual export, the issue starts by adding a sheet) and `ready` (at least one
  sheet, even an empty one). A read-only window and a critical storage level turn issuing off
  with their own reason; the storage case offers "Empty Trash…". The confirm-time storage refusal
  (STO-5) stays as the last guard.
- **The download's name** follows what it gives: "Download issued PDF" when nothing changed since
  the latest revision (the stored PDF, REV-6), "Download draft PDF" otherwise. The PDF menu adds
  the label: "Download issued PDF (Rev A)".
- **When it is measured.** The revisions controller counts content and sheets after each save
  and when an output surface opens, and reads the storage level then. Never on pointer move.

### D-086 · 2026-12-14 · Issuing a board with no sheet goes on by itself; drafts are previewed

- Step 1 offers "Fit to drawing" (primary) and "Place sheet…". Once the sheets controller has
  settled with a sheet and no sheet dialog is open (the author question can follow a fit), the
  issue continues to its details. Cancelling the placement, or closing the author question with
  no sheet, lets the issue go.
- The review is three steps, Details, Preview and Issue, shown as a step bar. The preview lists
  the sheet count, the file name, the crossings note and the content outside every sheet; "Show
  outside content" lists those elements and does not change the PDF (REV-2: the preview is the
  generated PDF itself). The confirm line is "Rev A · 1 page · file.pdf".
- "Download draft PDF" of a board with sheets builds the PDF and shows it in the same preview
  before handing it out, so a DRAFT never leaves unseen.
- Issuing ends with the toast "Rev A issued" and its action "Download issued PDF", which saves the
  stored PDF.
- The check that the board did not change while the preview was open (D-029) compares the
  elements only (`contentFingerprint`), not the view. A sheet placed by "Fit to drawing" scrolls
  into view over 250 ms; on a slow machine that animation was still running when the PDF was
  made, and the issue was refused as "The board changed while the preview was open". The view is
  not in the PDF, and the frozen board keeps the view of the preview.

### D-087 · 2026-12-14 · The Revisions tab: Working draft first, then the issued revisions (UI-16)

- The tab is the dock's Revisions tab (Phase 15, D-060): `RevisionsDockPanel` renders
  `RevisionsTab` there; the PDF menu, the main menu and the island's Draft word open it with
  `openDock("revisions")`. A tap outside an unpinned dock closes it, the toasts' actions too.
- The Working draft section says "Not issued yet", "Draft · since Rev A" or "No changes since
  Rev A", with "Issue revision…" and the download from D-085.
- Each issued revision shows label, date, sheet count, note, "Download issued PDF" and Open, and
  "…" (on the summary row, so the buttons stay one row in a narrow dock) with "Correct the change note…", a Restore group ("Restore into this board…", "Open as a new
  board") and, on the latest only, "Withdraw…".
- **Sheet count** comes from `revisions.sheetCount(id)`, which reads the frozen scene and counts
  its sheets. Nothing is stored for it, so the format does not change and old revisions show it
  too.
- **Withdraw** says "Rev B moved to the Trash. It stays there for 30 days." with Undo, which
  restores it from the Trash (allowed: it is the latest and its label is free). Restore into this
  board says where the replaced draft went, without Undo: undoing would mean writing the board
  from an editor that has just been remounted, and the Trash already keeps the old draft.
- The island's "Draft" word opens the Revisions tab ("Draft · since Rev A. Revisions" to a
  screen reader); its other words keep opening the save popover.

### D-088 · 2026-12-14 · The save popover says where the work is; the backup dialog has one primary (UI-17)

- The popover reads: saved in this browser, the backup ("Backed up 2 hours ago." / "No separate
  backup yet. Save a copy before switching devices or clearing site data." / "Last backed up …
  ago. Changes since then are only in this browser."), the mirror (where folders can be linked)
  and storage ("12 % of 1.0 GB used."). It offers "Download backup ZIP", a full export that counts
  as a backup (STO-3), and "Backup and mirror…".
- A mirror waiting for permission reads "Mirror paused · Reconnect" and offers Reconnect in the
  popover and, as the mirror's primary action, in the dialog.
- The backup dialog leads with the same summary; "Export this board only" is a quiet link. The
  footer is one row: "Import backup" (one menu: "ZIP file…", and "Folder…" where folders can be
  read), Close, and the single primary "Download backup ZIP". The import note says nothing on the
  device is replaced, changed or merged.

### D-089 · 2026-12-14 · "Reload to update" asks again and never sticks

Phase 18 found that Chrome can leave the new service worker waiting for good when code is
fetched just as the page asks it to take over. It could not be reproduced on demand here, so the
prompt guards against it instead of relying on one message: after pressing, the button reads
"Updating…"; every 1.5 s (`UPDATE_NUDGE_MS`) the page asks a still-waiting worker directly to
take over, reloads if the new worker is active but the hand-over event was missed, and after four
tries (`UPDATE_NUDGE_TRIES`) reloads anyway. Everything is saved before the first request, so a
reload that still finds the update waiting loses nothing and offers it again.

### D-048 · 2026-12-15 · The Explorer follows a desktop file explorer's rules (TREE-1, TREE-2, TREE-7, TREE-9)

Shubham tried the Explorer on staging at gate U2 and found it the buggiest feature: New folder
made only nested folders, a board dragged to a folder looked as if it were still in the folder
above it, and folders could not be dragged out of their parent. He asked for "a native desktop
like folder tree feel". All three were rules, not crashes: after a new folder was made, the
keyboard and the selection moved onto it, so the toolbar's next New folder went inside it; an
empty folder was drawn open with its chevron turned down and nothing under it, so the next row
(a board one level up, 16 px to the left) read as its content; and the only way out of a parent
was a drop on the project's own row. The rules now are those of Windows Explorer's and Finder's
trees, with VS Code's indent guides:

- **Where New goes.** The chosen row decides, as before: into a chosen project or folder, beside
  a chosen board, into Unfiled when nothing is chosen. After a folder is named, the place it went
  into stays chosen and keeps the keyboard, so New folder again makes a sibling; the new folder is
  marked for a moment (`data-flash`, 1.6 s) and scrolled into view. The field says where the item
  goes ("in Unfiled / Area 1") for folders as it did for boards.
- **A click chooses; the chevron folds.** A click or tap on a project or folder chooses it (and
  Home shows it) and opens it if it was folded; it never folds it, so the place for a New can be
  chosen without hiding what is in it. The chevron (`tree-fold`) folds and unfolds and leaves the
  choice alone; a double-click folds and unfolds too, except that the double-click whose first
  click has just opened a folder leaves it open. ← / → and Enter are unchanged. The main button
  (`tree-toggle`) keeps its test id and name, and loses `aria-expanded`, which the row carries.
- **What is inside what.** A project or folder with nothing in it has no chevron, is drawn shut
  and has no `aria-expanded` (`TreeRow.empty`, `data-empty`). Every row has one indent step per
  level (20 px, 24 px by touch, up from 16) with a guide line down from the chevron of each place
  above it, drawn by CSS from the row's own indent (`.tb-explorer__guide`), so windowed rows need
  nothing from their neighbours. Select mode's check box now comes before the indent.
- **The empty space under the rows** (`tree-tail`) belongs to the tree: a click there chooses
  nothing; a right-click offers New project…, New folder in Unfiled, New board in Unfiled and
  Collapse all; a drag dropped there goes to the top of the project the items are in (several
  projects: no target). Edge scrolling during a drag stops at the last row, not at the end of
  that space.
- **After a move** (drag, paste, Move to…) what moved is chosen, focused, marked and in view.
  Duplicate marks its copy the same way.
- **Right-click** opens a row's menu where the pointer is (`point` on the kit's Menu and
  Popover, an addition; the anchor still gets the keyboard back). The "…" button, Shift+F10 and a
  long press open it at the "…" as before.
- **A folder let go over its own row** stays where it is without a "Nothing was moved" toast: its
  row then stands for the place it is in, as a board's row does. Into a folder inside it is still
  refused, with the reason.

No stored format changes. Older specs that folded by clicking the row now press the chevron, and
the keyboard walk in `tree-2-inline` steps down onto the new folder before making one inside it.
Moving board cards from Home's main pane onto the tree, and turning a folder into a project, were
not part of this change.

### D-110 · 2026-12-15 · Snap catches line ends on key points, and marks them (ANN-2)

Shubham found on staging that Snap "does not work". It did, but only where Excalidraw 0.18.1
snaps: moving, resizing and drawing boxes (rectangle, ellipse, diamond, text, image, frame)
against other shapes. Lines and arrows, which an engineer draws most, and the app's own
annotation tools ignored it, and the 8 px pull on boxes is easy to miss.

- **Key points** (`src/core/drawingAids.ts`, pure): a box's corners, the middles of its sides and
  its centre; a diamond's and an ellipse's four extreme points and centre; a line's or an arrow's
  two ends; rotated with the element. Text inside a shape and freehand strokes have none.
- With Snap on, the end of a line, an arrow, a dimension, a leader, a cloud's corner and a
  balloon's centre catches on the nearest key point within `SNAP_RADIUS_PX` (10 CSS px on the
  screen). Excalidraw's own snapping of boxes is unchanged.
- **Excalidraw's line and arrow tools** (`src/excalidraw/drawingInput.ts`). Excalidraw cannot be
  told where a line's point goes, and is not changed. While a line or an arrow is being drawn
  (`newElement` or `multiElement` of type line or arrow, not an elbow arrow), a pointer event that
  the aids would move is stopped in the window's capture phase and the same event, moved, is sent
  to the same target. Excalidraw then draws, binds and finishes the line as for a hand that moved
  there. A line's start is caught the same way on the pointer-down, for a mouse or a pencil; a
  finger's pointer-down is left alone, because Excalidraw captures the pointer and a sent touch
  cannot always be captured, so by finger only the end snaps. The check costs one read of the
  app state per move while Shift or Snap is on, and nothing more unless a line is being drawn;
  the key points are worked out once per line, for what is on the screen.
- **The annotation tools** follow the pointer themselves and use the same functions. A key point
  wins over the grid; with no key point near, the grid applies as before.
- **The mark**: a small square with a cross on the caught point, in Excalidraw's snap colour
  (`--tb-snap-mark`), drawn on the annotation preview layer. The preview's `data-mark` names the
  point for the tests.
- Grid and Snap stay independent switches (Excalidraw's own shortcuts still turn one off when the
  other goes on). For Excalidraw's lines with the grid on, Excalidraw puts the point on the grid
  after the aids have moved the pointer, so the grid wins there.
- Tests: `src/core/drawingAids.test.ts`, `tests/e2e/ann-2-drawing-aids.spec.ts`. The approach
  depends on how Excalidraw 0.18.1 reads pointer events; an upgrade must keep that spec green.

### D-111 · 2026-12-15 · Shift holds a line exactly horizontal or vertical

Excalidraw's Shift turns a line in 15° steps, so a drag 8° off level lands on 15°, not on level;
Shubham asked for Shift to give true horizontal or vertical for lines, arrows and dimensions, as
an engineer expects from CAD's ortho mode.

- While Shift is held, the segment being drawn by Excalidraw's line or arrow tool, or by the
  dimension or leader tool, keeps the start's y (horizontal) or x (vertical), whichever is nearer
  to the pointer (`lockToAxis`). The pointer is moved before Excalidraw sees it, as in D-110, so
  its own 15° rule then finds 0° or 90° and keeps it. 45° and the other steps are not offered.
- In a line drawn point by point, each segment is held from the point before it.
- With Snap on as well, the end stays on the axis and lines up with a key point near it (the key
  point's x on a horizontal, its y on a vertical).
- Elbow arrows are left to Excalidraw. The cloud and the balloon are not lines and ignore Shift.

### D-112 · 2026-12-15 · The style switch also sets corners, and restyles the selection (CAN-2)

Shubham saw only the font change when switching Clean and Hand-drawn: the switch set sloppiness
and font for new shapes only, and the sloppiness is subtle on thin strokes.

- **Corners.** Clean is architect lines, sharp corners (`currentItemRoundness: "sharp"`) and
  Nunito; hand-drawn is artist lines, round corners and Excalifont. Sharp also keeps a line drawn
  point by point straight between its points in Clean, as CAN-2 says. `currentItemRoundness` was
  already in the saved app state, so nothing in storage changes; the mode is still read from the
  sloppiness alone.
- **The selection.** Switching with shapes selected gives them the style too, as Excalidraw's own
  shape panel does: sloppiness for boxes, ellipses, diamonds, lines and arrows, corners for
  rectangles and diamonds (an arrow keeps its own curve), and the font for text, including the
  label inside a selected shape. One undo step takes it back. With nothing selected, only new
  shapes change. Locked elements and the app's own (sheets, title strips, stamps, annotations,
  which are always clean) and their text are left alone. The plan is pure
  (`src/core/restyle.ts`, kept out of the shell's `style.ts`).
- **Text in another font** is laid out by Excalidraw itself (`TEXT_RESTYLER` in
  `ExcalidrawCanvas.tsx`): its conversion gives the font's line height, and for a label in a box
  the wrapping, the place in the box and the box's new height if the text no longer fits; free
  text and arrow labels are measured by its repair pass (`refreshDimensions` with
  `repairBindings`), which keeps their alignment. The font's pieces for the characters are loaded
  first (`document.fonts.load`, bundled files).
- The CAN-2 test "drawn shapes keep their style" now clears the selection before it switches; its
  expectations are unchanged.

### D-113 · 2026-12-15 · The view group's controls say what they do (UI-2, UI-6)

Shubham asked for a tooltip on each control of the view group. Each option and switch has its
own (`VIEW_HINTS` in `ViewGroup.tsx`), shown on hover with a mouse, on keyboard focus and on a
long press, like every kit tooltip: Clean, Hand-drawn, Grid and Snap each say in one sentence what
they change. The group's old tooltip "Style · Clean" is gone; the chosen option is still the
checked radio. `RadioOption.hint` gives a kit radio option a tooltip. The help button belongs to
the help page's own change.

### D-100 · 2026-12-15 · Triya Board's help is a page of its own, beside the app (HELP-1)

Shubham, after trying staging: "Build our own help docs page - open in new tab with screenshots
& all" and "Add excalidraw help only for reference".

- **A second page of the same build.** `help/index.html` is a second Vite entry, served at
  `/help/` from the app's own origin. It is plain HTML and CSS (`src/help/help.css`, from the
  tokens) with no script but `public/help-theme.js`, which applies the app's theme copy (or the
  device's) before the first paint. The app shell does not change: 84.9 of 85 kB as before. The
  start-up preloads are added only to the app's page.
- **Offline.** The page and its pictures are precached with the app (`webp` joins the precache
  patterns), so help opens with no connection after the first visit, like the rest (PRV-2).
- **Opened in a new tab** with `target="_blank"`, so a board stays open beside it. Sections have
  stable ids (`HELP_SECTIONS` in `src/core/help.ts`) that the app may link to.
- **Excalidraw's documentation** is one link in the "Excalidraw's own help" section, for
  reference, followed only when the user presses it. The page itself requests nothing from
  another origin; `src/ui/helpPage.test.ts` checks every link, picture and script on it.
- **Report bugs on the page** is a `mailto:` link written in at build time from
  `VITE_FEEDBACK_EMAIL` (the same address and subject as the app's own; a build without an
  address says so), since the page runs no code.
- Revisit if the help grows past one page, or needs search: then it becomes a small lazy
  feature of the app rather than a document.

### D-101 · 2026-12-15 · One help button, Triya Board's; Excalidraw's help becomes "Keyboard shortcuts" (HELP-2)

- Excalidraw's own "?" button in the footer is hidden (CSS, as for its other replaced parts) and
  Triya Board's help button takes its corner, after the view group. It opens a kit menu: "Triya
  Board help" (the help page), "Keyboard shortcuts" (Excalidraw's own help dialog, as the ? key
  opens it, through `CanvasApi.openShortcuts()`), "Report bugs" (only when the build has an
  address) and "About Triya Board".
- The canvas menu's Help group holds the same four items, and Excalidraw's own "Help" item is no
  longer offered there. Home's "…" menu starts with "Triya Board help"; About has a Help link.
- **"Send feedback" is "Report bugs"** everywhere (Shubham: "instead of send feedback - report
  bugs"), and the email's subject is "Triya Board bug report (version …)". PRV-3 is otherwise
  unchanged: the user's own email program, nothing sent by the app.
- Excalidraw's help dialog still links to Excalidraw's documentation, blog and issue tracker: they
  are Excalidraw's and stay as they are (no patching). The help page says those links are
  Excalidraw's, and where to report Triya Board's bugs instead.

### D-102 · 2026-12-15 · The help page's pictures are taken by a script (HELP-4)

- `npm run help:shots` builds the app and runs `playwright.help.config.ts`
  (`tests/help/shots.spec.ts`): it draws a made-up pump skid and plant room, places sheets,
  issues Rev A and so on through the app's own e2e helpers, and saves each picture to
  `help/images/*.webp` (Chromium, 1280×800 at 2×, encoded to WebP in the browser). Numbered marks
  on the editor's picture are drawn by the script in `--tb-help-mark`.
- It is not part of CI: pictures change only when someone retakes them on purpose. After a change
  to a screen the help shows, run it and set each changed picture's `width` and `height` on the
  page to half its pixel size; `src/ui/helpPage.test.ts` fails until they match.
- The Explorer and the bottom row were being changed by parallel threads when the pictures were
  taken: whichever merges second retakes the pictures it changes.

### D-115 · 2026-12-15 · Insert PDF pages is also at the top of the toolbar's More tools menu (IN-1)

Shubham, pointing at the toolbar's More tools menu (Frame tool, Laser pointer): "add import PDF
pages options here. difficult to find, our hero feature". Until now it was in the canvas menu's
Insert group, the Sheets tab, the first-use cue on a blank board and, on a blank board only, the
PDF menu.

- **The entry.** "Insert PDF pages…" is the first row of More tools, then a line, then
  Excalidraw's own tools. A canvas menu item marked `moreTools` is offered there too
  (`CanvasMenuItem.moreTools`), so the two always say and do the same; only Insert PDF pages is
  marked. Read-only windows have no toolbar, so no entry. Every row of the menu then takes the
  app's target height, as in the canvas menu (D-057).
- **Built from outside, as D-055's island and the lockdown are.** Excalidraw 0.18.1 renders this
  menu itself, only while it is open, and has no prop for it. `src/excalidraw/moreToolsMenu.ts`
  watches for it: a click on the menu's button starts a `MutationObserver` on the toolbar's row
  (child list only), which hears the menu come and go. Triya Board's rows go in a place of their
  own at the top of the list, drawn with Excalidraw's public `MainMenu.Item` and
  `MainMenu.Separator` through a portal (`MoreTools.tsx`). Choosing one closes the menu with its
  own button and leaves the keyboard there, for the dialog to give back. Nothing in the library
  is changed, and nothing runs while drawing.
- **The first-use cue steps aside** while the menu is open (`data-more-tools` on the root): on a
  blank board it used to cover the menu.
- **No separate toolbar button.** Measured beside Excalidraw's toolbar, an extra button leaves
  about 12 px before the right-hand controls on an iPad, upright and on its side, and none once
  the Pencil's pen-mode button appears; a desktop-only button would make the iPad the odd one
  out. Revisit if the toolbar gets room, or if Shubham wants it on wide screens only.
