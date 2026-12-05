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
| fflate | 0.8.3 | when first used (Phase 8) |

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
