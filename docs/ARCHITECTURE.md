# Triya Board — Architecture

Status: baseline, written before any code. Source of truth for product behaviour is the
[PRD](<../Triya Board — Product Requirements Document (v0.2) (export).md>). This document says
how the PRD is built. Where the two disagree, the PRD wins and this document gets fixed.

Requirement IDs (HOME-1, SHT-6, …) refer to PRD section 4.

Facts marked **[verified]** were checked on 2026-12-05 against the published packages. Items marked
**[assumption]** must be confirmed by the phase that first depends on them, and corrected here if wrong.

---

## 1. Shape of the system

Triya Board is a static, client-only Progressive Web App. There is no backend. Everything the user
creates lives in the browser's storage on their device (STO-1), and no user content ever crosses the
network (PRV-1).

```
┌──────────────────────────────── Browser (one origin) ────────────────────────────────┐
│                                                                                       │
│  App shell (React)                                                                    │
│  ├─ Home · project tree · search · trash · settings · backup/storage status           │
│  └─ Board editor                                                                      │
│      ├─ Excalidraw (unmodified npm library)  ◄── excalidraw adapter (only import site)│
│      ├─ Smart layer: reconciler for sheets, title strip, stamp, annotations           │
│      ├─ Sheet overlay (dimming, crossing flags)                                       │
│      └─ Dialogs: place sheet, issue revision, PDF preview, PDF page insert            │
│                                                                                       │
│  Domain core (pure TypeScript, no React, no DOM)                                      │
│  revision schemes · numbering · sheet geometry · fit · file naming · tree rules       │
│                                                                                       │
│  Services                                                                             │
│  ├─ storage   IndexedDB (Dexie): metadata, drafts, revisions, content-addressed blobs │
│  ├─ pdf       scene snapshot → PDF (jsPDF + svg2pdf.js, raster fallback per element)  │
│  ├─ pdf-in    PDF page → image (pdf.js, lazy)                                         │
│  ├─ format    open folder format ↔ storage; zip export/import (fflate)                │
│  └─ mirror    one-way folder mirror (File System Access API, Chrome/Edge only)        │
│                                                                                       │
│  Service worker (Workbox via vite-plugin-pwa): precache everything, offline-first     │
└───────────────────────────────────────────────────────────────────────────────────────┘
        │ static files only
        ▼
  Cloudflare Workers (static assets)  →  https://triya-board.openengtools.com   (staging, PR previews)
```

## 2. Technology choices

| Concern | Choice | Notes |
| --- | --- | --- |
| Language | TypeScript, `strict` | |
| UI | React 19 | Excalidraw peer range is `^17.0.2 \|\| ^18.2.0 \|\| ^19.0.0` **[verified]** |
| Canvas | `@excalidraw/excalidraw` **0.18.1, pinned exactly** | Latest release **[verified]**. Used as a library, never patched (PRD §5) |
| Build | Vite | |
| PWA | `vite-plugin-pwa` (Workbox `generateSW`) | |
| Storage | IndexedDB through Dexie 4 | Single transactional store, see §5 |
| PDF output | jsPDF + svg2pdf.js | Per-element raster fallback, see §8 |
| PDF input | `pdfjs-dist` | Lazy-loaded with its worker, see §9 |
| Zip | fflate **0.8.3** | Streaming zip on export, whole-file unzip on import, on the main thread (D-034) |
| App state | Zustand | UI state only; persistent data goes through repositories |
| Routing | wouter | Path routes; the host serves `index.html` for unknown paths |
| Unit tests | Vitest + fake-indexeddb | |
| End-to-end | Playwright (Chromium, plus WebKit with an iPad profile) | |
| Lint/format | Biome | |
| Package manager | npm, with committed `package-lock.json` | |
| Hosting | Cloudflare Workers static assets, uploaded from GitHub Actions | Cloudflare by Shubham, 2026-12-05; Workers, staging and release button 2026-12-13 (D-042) |

Phase 0 installs the latest stable version of each tool, pins exact versions, and records them in
[DECISIONS.md](DECISIONS.md). Adding a runtime dependency later needs a line in DECISIONS.md saying
why, and it must not make network requests.

## 3. Repository layout

```
/
├─ CLAUDE.md                       working rules for every Claude session
├─ Triya Board — Product Requirements Document (v0.2) (export).md   (do not rename or edit)
├─ docs/                           architecture, plan, phases, status, decisions
├─ config/                         build configuration shared with tests (the CSP)
├─ scripts/                        tooling: dependency rules, size budget, font copy, icons
├─ public/                         icons, _headers; Excalidraw fonts are copied in at build time
├─ src/
│  ├─ app/                         shell, routes, providers, phone notice, update prompt
│  ├─ core/                        pure domain logic and types (no React, no DOM, no Excalidraw runtime)
│  ├─ storage/                     Dexie schema, repositories, blob store, locks, migrations
│  ├─ excalidraw/                  THE ONLY place that imports the Excalidraw runtime
│  ├─ smart/                       reconciler and smart-shape definitions (sheets, strip, stamp, annotations)
│  ├─ pdf/                         PDF output engine
│  ├─ pdf-insert/                  PDF page rendering and insert dialog
│  ├─ format/                      open format reader/writer, zip, import
│  ├─ mirror/                      folder mirror
│  ├─ features/                    one folder per screen or feature (home, explorer, board, sheets,
│  │                               revisions, search, trash, library, backup, settings)
│  └─ ui/                          shared components, tokens, icons
├─ tests/
│  ├─ e2e/                         Playwright specs
│  ├─ fixtures/                    .excalidraw scenes, sample PDFs
│  └─ golden/                      PDF fidelity corpus
└─ bench/                          plain-Excalidraw baseline page for PERF-1
```

### Dependency rules

These are enforced by `npm run lint`: rules 1 to 5 by `scripts/lint-layers.ts` (the rules are in
`scripts/layers.ts`, with a unit test per rule), and "no DOM in `src/core`" by a Biome override.
Type-only imports are exempt from the runtime rules. `bench/` is the one place outside
`src/excalidraw` that may import the Excalidraw runtime. Imports use the `@/` alias for `src/`.

1. `src/core` imports nothing from React, the DOM, Dexie, or the Excalidraw runtime. Excalidraw
   **types** are allowed.
2. Only `src/excalidraw` imports runtime values from `@excalidraw/excalidraw`. Everything else goes
   through the adapter. This keeps a future library upgrade, or the PRD's minimal-fork fallback, to
   one folder.
3. No deep imports into Excalidraw internals. Use the package's public exports only.
4. Features do not import each other's internals. Shared logic moves down into `core`, `storage`,
   `smart`, or `ui`.
5. UI never talks to Dexie directly. It calls repositories in `src/storage`.

## 4. The Excalidraw boundary

### 4.1 What the library gives us **[verified against 0.18.1 types]**

- `<Excalidraw>` props: `initialData`, `onChange`, `excalidrawAPI`, `onPaste`, `onDuplicate`,
  `viewModeEnabled`, `gridModeEnabled`, `objectsSnapModeEnabled`, `theme`, `UIOptions`,
  `renderTopRightUI`, `generateIdForFile`, `validateEmbeddable`, `aiEnabled`, `onLibraryChange`,
  `children` (for `MainMenu`, `Sidebar`, `Footer`, `WelcomeScreen`).
- Imperative API: `updateScene`, `getSceneElements`, `getSceneElementsIncludingDeleted`,
  `getAppState`, `getFiles`, `addFiles`, `updateLibrary`, `setActiveTool` (including
  `{ type: "custom", customType }`), `registerAction`, `scrollToContent`, `toggleSidebar`,
  `setToast`, `history.clear`, and subscriptions `onChange`, `onPointerDown`, `onPointerUp`,
  `onScrollChange`.
- Helpers: `exportToSvg`, `exportToCanvas`, `exportToBlob` (all accept `exportingFrame`),
  `restore*`, `loadFromBlob`, `loadLibraryFromBlob`, `serializeAsJSON`, `serializeLibraryAsJSON`,
  `convertToExcalidrawElements`, `getCommonBounds`, `mergeLibraryItems`, `CaptureUpdateAction`,
  `viewportCoordsToSceneCoords`, `sceneCoordsToViewportCoords`.
- Elements: every element has `customData?: Record<string, any>`, `locked`, `frameId`, `groupIds`.
  Native `frame` elements have a `name`. Arrows support bound text labels and arrowheads
  (`arrow`, `bar`, `dot`, `triangle`, and more).
- Fonts: Excalifont, Nunito, Comic Shanns, Lilita One, Liberation Sans, plus legacy Virgil,
  Helvetica, Cascadia. The package ships the font files in `dist/prod/fonts`.

### 4.2 The adapter (`src/excalidraw`)

The adapter exports:

- `<BoardCanvas>`: the configured `<Excalidraw>` component, loaded on demand, and
  `preloadBoardCanvas()` to start that download early (§12).
- `CanvasApi`: a narrow typed wrapper over the imperative API. Features use this, not the raw API.
  For the smart layer it has `applyElements(wanted, { undoable })`, which changes the scene to
  the wanted elements as one undo step or outside the undo history, `isBusy()` (something is
  being dragged, resized, rotated, drawn or typed), `onPointerDown`/`onPointerUp`,
  `onScrollChange`, `getSelectedElementIds()` and `showElements(ids, fill)`, which brings
  elements into view.
- `measureText(text, fontSize)` gives the size of text in the clean font exactly as Excalidraw
  lays it out, for the text elements the app writes itself (the title strip, §6.3). It runs the
  text through the library's own `convertToExcalidrawElements`, so the width, height and line
  height are the ones Excalidraw would give the element. It answers `undefined` until the piece
  of the font that holds these characters has been fetched (the font files are bundled and split
  by script), and `onTextMeasurable(listener)` says when to ask again. Sizes are cached
  (`textMeasurer.ts`).
- `applyElements` works out the smallest change (`mergeScene` in `applyElements.ts`): elements
  that are the same are passed through untouched, changed ones get a new version, new ones are
  completed by Excalidraw's own `restoreElements`, and ones that are no longer wanted are marked
  deleted, which is how Excalidraw removes an element.
- For the annotation tools (§6.5): `setActiveTool({ custom })` and `getActiveTool()` (a custom
  tool reads `custom:<name>`), `onPointerDown(listener)`, which hands over the tool, pointer id,
  pointer type and place of every press on the canvas, `editText(id)`, which opens an arrow's
  label or a text element for typing as Enter would, `selectElements(ids)` and
  `setDrawingAids({ grid, snap })`. `applyElements` also takes `undoable: "with-next"`
  (`CaptureUpdateAction.EVENTUALLY`): the change joins the next undo step, so a new dimension and
  the value typed into it are undone together.
- For the drawing aids (§6.5, D-110, D-111): `drawingMark()` and `onDrawingMark(listener)`, the
  key point the end of a line or an arrow being drawn has caught on. Behind them,
  `drawingInput.ts` moves the pointer Excalidraw's line and arrow tools are given while Shift is
  held or Snap is on.
- `setStyle(mode)` sets the style for new shapes and gives it to the selection as one undo step
  (D-112); text is laid out again in the new font by Excalidraw's own conversion and repair.
- For the library (§10.5): `setLibrary(fileText)`, which gives Excalidraw the library as a
  standard `.excalidrawlib` file and returns the items as it restored them, `onLibraryAdded`,
  which reports items Excalidraw put in its library by itself (a dropped library file), and
  `placeElements(elements)`, which places a copy in the middle of the view. `previewElements`
  draws an item with the library's own `exportToSvg`, and `openLibrary()` opens the panel.
  `<BoardCanvas libraryPanel>` is the slot the panel is rendered in, a tab of Excalidraw's own
  sidebar.
- `<BoardCanvas canvasLayer>`: a slot for a layer of the app's own that is drawn over the
  drawing and under Excalidraw's toolbars. It is rendered as a child of `<Excalidraw>`, takes no
  pointer input, and gets the same colour filter as the drawing in dark mode. The sheet overlay
  (§6.2) is the one user.
- Scene helpers: `snapshotScene()`, `insertImage()`, `insertElements()`.
- `InitialScene`: a stored draft in the form the canvas opens it. `<BoardCanvas>` takes it as a
  value or a promise, so the canvas can start while storage is still being read.
- File conversion between stored binaries and Excalidraw's data URLs (`files.ts`). Data URLs never
  leave the adapter.
- Re-exports of the Excalidraw types the rest of the app needs.

### 4.3 Privacy lockdown (PRV-1)

The stock package can reach the network. Each path is closed, and the closure is tested.

| Path in the library **[verified]** | How it is closed |
| --- | --- |
| Fonts fetched from `esm.sh` when no asset path is set | Copy `dist/prod/fonts` into `public/excalidraw-assets/` at build time and set `window.EXCALIDRAW_ASSET_PATH` to the app origin before the library loads |
| Every font is also declared with an `esm.sh` fallback source | A guard around the browser's `FontFace` drops sources on other origins before a font face is created (`fontGuard.ts`, DECISIONS D-014) |
| Library browser link to `libraries.excalidraw.com` and the publish endpoint | The stock library tab is never shown: its trigger is hidden, the sidebar is switched to the app's own library panel whenever it opens (D-040), and the browse and publish controls are hidden as well; no `libraryReturnUrl` |
| Live collaboration | Never render `LiveCollaborationTrigger`; `isCollaborating` false |
| AI / text-to-diagram, Mermaid | `aiEnabled={false}`; never render `TTDDialog` or `DiagramToCodePlugin`; the Mermaid entry is hidden with CSS (D-017) |
| Share link / export to backend | `UIOptions.canvasActions.export` has no `onExportToBackend`; our own export UI replaces the stock one |
| Web embeds (YouTube, Figma, …) | `validateEmbeddable={false}`; embeddable tool hidden with CSS |
| Stock load/save actions | `loadScene` and `saveToActiveFile` off; replaced by Triya Board's own flows |

Two enforcement layers sit on top:

1. **Content Security Policy.** Shipped twice: as `public/_headers` for Cloudflare Workers, and as a
   `<meta http-equiv>` tag added to `index.html` at build time, so self-hosted copies get it too.
   `config/csp.ts` is the single source and a unit test keeps the two identical. The policy:
   `default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self';
   img-src 'self' blob: data:; font-src 'self' data:; style-src 'self' 'unsafe-inline';
   worker-src 'self' blob:; frame-src 'none'; object-src 'none'; base-uri 'self';
   form-action 'none'`, plus `frame-ancestors 'none'` in the header. `'wasm-unsafe-eval'` lets
   bundled WebAssembly compile and nothing else (D-015).
2. **Egress test.** A Playwright fixture fails any test in which the browser requests a URL outside
   the app origin, opens a WebSocket outside it, or reports a CSP violation. It is on for the
   whole end-to-end suite.

There is no analytics, error reporting, or remote logging of any kind. Feedback is a `mailto:` link
(PRV-3).

### 4.4 When the library is not enough

The PRD's fallback is a minimal fork, only for a required feature that cannot be built from outside.
A session that believes it has hit this must stop and report (see [AUTODRIVE.md](AUTODRIVE.md)).
It must not vendor, patch, or monkey-patch the library on its own.

## 5. Storage

### 5.1 Principles

- IndexedDB is the single source of truth (STO-1). The folder mirror and zip files are copies.
- Every write that changes more than one record happens in one transaction.
- Nothing is deleted outside the Trash flow (TRASH-1, TRASH-2).
- Large binaries are stored once, keyed by content hash (IN-5).
- On start-up the app calls `navigator.storage.persist()`.
- Only `src/storage` touches IndexedDB. The rest of the app calls `openStorage()`, which fetches
  the database code on demand (it is not part of the app shell) and returns the repositories.

### 5.2 Database

One Dexie database per *format generation*, named `triya-g<N>` (see §5.5).

| Table | Key | Holds |
| --- | --- | --- |
| `projects` | `id` | name, `numberPrefix`, `revisionScheme`, `customRevisionLabels` (custom scheme only), default strip variant, timestamps, `trashedAt`. The built-in Unfiled project has the fixed id `unfiled` (ORG-4) |
| `folders` | `id` | `projectId`, `parentId` (null at root), name, sort key, `trashedAt` |
| `boards` | `id` | `projectId`, `folderId`, title, number, strip variant, `searchText`, `draftHash`, `issuedHash`, `lastOpenedAt`, timestamps, `trashedAt` |
| `drafts` | `boardId` | the live draft: elements, persisted app-state subset, referenced file ids |
| `revisions` | `id` | `boardId`, `seq`, label, date (`YYYY-MM-DD`), description, `sceneBlob`, `pdfBlob`, file ids, `pdfEngine`, `pdfFileName`, `contentHash` (the draft hash of the frozen board), `issuedAt`, `trashedAt` |
| `blobs` | `hash` (SHA-256 hex) | the bytes as an `ArrayBuffer` (D-021), mime type, byte size |
| `trash` | `id` | one row per deletion: kind (`project`, `folder`, `board`, `draft`, `revision`, `libraryItem`), target id, label, original location (`origin`), the records that went with it (`members`), `trashedAt`, `expiresAt`; a `draft` entry also holds the replaced draft itself (`draft`, D-029) |
| `library` | `id` | personal library items: name, elements, the picture file ids they use (`fileIds`), timestamps, `trashedAt`. Starter items are bundled and never stored (§10.5) |
| `thumbnails` | `boardId` | a cache of board pictures (UI-19, D-075): the picture's bytes (WebP or PNG, `ArrayBuffer`), mime type, the `draftHash` it shows, width, height, `madeAt`. In no export, mirror, backup status or search; goes with its board when the Trash lets it go. Added by version step 2 of generation 1 |
| `settings` | `key` | author name (`authorName`: no row means never asked, `null` means asked and none given), last sheet size, last style, last insert mode, theme, folded tree nodes, first-use cue dismissed, mirror handle, backup bookkeeping |

Notes:

- **Images.** `generateIdForFile` returns the SHA-256 of the file, so an Excalidraw `fileId` *is*
  the key in `blobs`. A draft and ten revisions that share an image hold one copy. A draft can be
  saved before an image's data has arrived; the file is stored by the save that first has it
  (D-022).
- **Frozen revisions.** `sceneBlob` is a complete standard `.excalidraw` JSON document without
  embedded file data (file data is re-attached from `blobs` on open and on export). `pdfBlob` is the
  PDF generated at issue time (REV-4). Both are write-once.
- **Blob garbage collection.** Mark-and-sweep over drafts, revisions, trashed items and the library.
  It runs only when the Trash is emptied or items expire, inside the transaction that removes
  them. A blob and the first record that refers to it are always written in one transaction, so
  the sweep cannot remove a blob that something is about to use (D-024).
- **Sheet order** is not a table. It lives on the sheet elements themselves (§6.2), so a frozen
  revision carries its own order.
- **Search (SRCH-1).** `boards.searchText` is refreshed from the draft's text elements on save.
  Search is a case-insensitive scan over title, number and `searchText`. Revisions are not searched.

### 5.3 Autosave

`onChange` from Excalidraw is debounced (about 500 ms) and also flushed on `visibilitychange` and
`pagehide`. One transaction writes the draft, any new blobs, the board's `searchText`, `draftHash`
and `updatedAt`. `draftHash` is computed over user content only (generated strip and stamp elements
are excluded, told by their `customData.triya.kind`), so "Draft – changes since Rev X" (REV-9) is
`draftHash !== issuedHash`. Values Excalidraw writes interchangeably are written one way first:
an empty `boundElements` list counts as `null`. A save keeps a hash in the form used before that
rule when it equals the board's `issuedHash`, so revisions issued earlier still match (D-046).
`searchText` leaves them out the same way: a strip's "TITLE" and
"NTS" are not what a board says.

Excalidraw's `onChange` also fires for things that are not stored, such as the selection. The
editor compares a cheap fingerprint of what would be stored with the last saved one and writes
only when it differs, so looking at a board never writes to it. The last save is also flushed when
the editor unmounts, before the board lock is released.

### 5.4 One editor per board (STO-6)

Opening a board requests the Web Lock `triya-board:<boardId>` with `ifAvailable`. If it is not
granted, the board opens in view mode with a "Take over editing here" button. Take-over posts a
message on a `BroadcastChannel`; the current holder flushes, releases the lock and drops to
read-only; the requester then acquires it. Different boards use different locks, so they can be
edited side by side.

A take-over waits two seconds for the holder to save and let go and then takes the lock anyway,
because the holder may be a frozen tab. After a take-over the canvas is reloaded from storage,
which then holds everything the other window drew.

### 5.5 Format upgrades (STO-7)

Two kinds of change:

- **Additive** (new optional field, new index, new table): a normal Dexie version bump inside the
  current generation.
- **Breaking** (anything that rewrites existing records): a new generation. The app copies
  `triya-g<N>` into `triya-g<N+1>` through a migration function, verifies the copy (record counts
  per table and a hash over every blob key and record id), switches the "current generation"
  pointer, and only then schedules the old database for deletion on the next successful start. If
  verification fails, the old generation and the pointer are left untouched, the failed copy is
  deleted, and the app shows a blocking error instead of opening data in a format it does not
  expect. The upgrade is tried again on the next start. Data written by a newer version of the
  app is refused in the same way.

The generation pointer lives in a tiny separate database, `triya-meta`. Phase 1 builds this
framework and tests it with a synthetic migration, before any real one is needed.

### 5.6 Storage meter and limits (STO-5)

`navigator.storage.estimate()` gives usage and quota. Constants in `core/limits.ts`:

- warning at **70 %** of quota
- critical at **90 %** of quota

At critical, new PDF inserts and new revisions are refused with a message whose first action is
"Empty Trash". Draft edits, exports and backups keep working.

Built in Phase 8 (D-036):

- `storage/storageGate.ts` has `readStorage()`, which asks the browser for a fresh estimate every
  time (Safari's quota changes over time, so nothing is cached), and `storageGate(write)`, which
  the issue flow and the PDF insert call before they write. It answers `allowed: false` only at the
  critical level, with the message the storage-full dialog shows. When the browser gives no
  estimate, or a quota of 0, the level is `unknown`: the meter shows the bytes used only and
  nothing is ever refused.
- `core/backup.ts` turns a reading into a level and the meter's words (`Storage 72 %`, or
  `Storage 35.2 MB used` without a quota).
- The storage-full dialog (`features/backup`) offers, in order: Empty Trash (opens the Trash),
  Back up everything, Close. The meter sits in the backup status control, which refreshes every
  minute, when the window comes back into view and after saves.

## 6. The smart layer (ANN-3, EXP-4)

### 6.1 Rule

Every Triya Board feature on the canvas is made of ordinary Excalidraw elements. Meaning is carried
in `customData.triya`. Opened in plain Excalidraw, a board is a normal drawing with normal shapes.

```ts
// element.customData.triya
type TriyaMeta =
  | { v: 1; kind: "sheet"; size: SheetSize; orientation: "portrait" | "landscape";
      order: number; paper?: { widthPt: number; heightPt: number }; source?: "pdf" }
  | { v: 1; kind: "sheetBackground"; sheetId: string }
  | { v: 1; kind: "titleStrip"; sheetId: string; part: string }   // part = "frame" | "field:revision" | …
  | { v: 1; kind: "stamp"; sheetId: string; part: string }
  | { v: 1; kind: "dimension" | "leader" | "revcloud" | "balloon"; role?: string; n?: number };
// Annotation roles (§6.5): dimension "line" | "label"; leader "arrow" | "note";
// balloon: the circle carries n, its text role "number", or "manual" once typed over.
```

The types and the reader that checks them (`readTriyaMeta`) are in `src/core/triyaMeta.ts`, so that
the pure geometry in `src/core/sheets.ts` can use them. Metadata of an unknown version or kind, or
with a field missing, reads as "not ours": the element is then an ordinary shape and is left alone.

### 6.2 Sheets (SHT-1 … SHT-6)

- A sheet is a native `frame` element with `kind: "sheet"`. In plain Excalidraw it is a named frame.
  Its name is written by the reconciler: "Sheet 2 — A3 landscape".
- **Units.** One scene unit is 1/96 inch on paper at sheet scale 1. An A3 landscape sheet is
  1587 × 1123 scene units, roughly one screenful, and default 20 px text prints at 15 pt.
- **Sheet scale.** A sheet frame may be larger than its paper size by a factor *k* ≥ 1. *k* is
  derived from the frame's width, never stored. The PDF maps the frame onto the paper, so content
  shrinks by 1/*k*. The reconciler forces the frame back to the paper's aspect ratio after a
  resize, never smaller than the paper and never rotated. The edge or corner that was not dragged
  stays where it is (D-026).
- **Order** is `customData.triya.order`, edited through the sheet list panel. It drives
  "Sheet X of Y" and PDF page order (SHT-4, OUT-2). A sheet's number is its rank by `order`;
  the values themselves are only rewritten when two sheets share one (D-026).
- **`listSheets(elements)`** in `src/core/sheets.ts` is the one answer to "which sheets are
  there, in which order, and what is on each": number, name, paper in points, scale, rectangle,
  the ids of what prints and of what crosses. The sheet list and the overlay use it; the issue
  preview and the PDF use it later. (The strip rule reads the sheets through `findSheets`, which
  is the same answer without the per-sheet contents it has no use for.)
- **What prints** is geometric, not membership-based: every non-deleted element whose bounds
  intersect the sheet rectangle prints, clipped to the rectangle (SHT-3, SHT-6). `frameId` is not
  consulted.
- **Crossing elements** intersect the rectangle without being contained in it, with half a unit
  of tolerance at the edge. Rotated elements are tested as the rotated box they are. Frame
  clipping is turned off on the canvas (`frameRendering.clip = false`, set again whenever
  Excalidraw resets it on loading a scene), and a transparent overlay canvas dims the part
  outside. The overlay is the adapter's canvas layer (§4.2): above the drawing, below the
  toolbars. It paints a wash of the canvas colour over the box of each crossing element and cuts
  the sheets out again. While something is dragged, a stroke drawn or the view panned (the
  pointer is down with any tool but selection), the overlay is off the screen and comes back on
  pointer-up (PERF-1, D-041). The same geometry produces the flags in the issue preview.
- **Fit** (SHT-5): for each of the ten size/orientation candidates compute
  *k* = max(1, content ÷ usable area), where the usable area is the paper less a 10 mm margin
  and, when the board's sheets carry a title strip, less the strip's room along the bottom (the
  strip, its inset and a 3 mm gap: 23 mm). The content is centred in the room above the strip.
  Pick the smallest *k*, then the paper family of the last chosen sheet (A sizes, or Letter and
  Tabloid), then the smallest paper, then the orientation that matches the content. Warn when the
  smallest text would print under 7 pt. It fits around the selection, or without one around
  everything that is on no sheet.
- **Placing** (SHT-1, SHT-2). A new sheet goes to the middle of the view, moved right until it is
  clear of the other sheets. Shapes that lie wholly inside it and are on no frame yet join it
  (`frameId`), so they move with it; printing does not depend on that. Removing a sheet from the
  list removes the frame only: what was on it stays on the canvas.

### 6.3 Title strip and stamp (TTL-1 … TTL-4)

- **What it is.** A group of locked rectangles, lines and text elements along the bottom edge
  inside the sheet: 5 mm in from the left, right and bottom edges, 15 mm high, in millimetres on
  paper. Every length is multiplied by the sheet scale *k*, so the strip prints at the same size
  whatever the sheet's size on the canvas. `titleStripElements()` in `src/smart/titleStrip.ts`
  is the pure generator: (sheet, field values, variant) → elements. Sizes are in
  `src/core/limits.ts`.
- **Elements.** One white-filled rectangle for the outline, one line between each two cells, and
  per cell a small label ("TITLE", 7 pt) and the value (9 pt), in the clean font (Nunito,
  Excalidraw's "Normal") whatever the board's drawing style. Each carries
  `{ kind: "titleStrip", sheetId, part }`, is `locked`, belongs to the group `<sheetId>:strip`
  and has the sheet as its `frameId`, so Excalidraw moves it with the sheet during a drag. Its id
  is derived, `<sheetId>:strip:<part>`, so a part keeps its identity across reconciles and the
  autosave does not churn. Part names: `frame`, `rule:<field>`, `label:<field>`, `field:<field>`,
  and `rev:…` for the revision table.
- **Fields** (TTL-2), left to right: project, title, number, revision, date, sheet ("2 of 3"),
  author ("DRAWN BY"), scale ("NTS"). Project is left out for a board in Unfiled, number when it
  is blank, author when none was given. A cell that is left out leaves no box: the cells to the
  right have fixed widths and stay at the right end, and project and title share what is left
  (35 % to the project). Field values come from the board and its project through the reconcile
  context (§6.4).
- **Long values.** Project, title, number and author wrap at spaces to a second line and are then
  cut with an ellipsis; the others are one line. The strip never grows. Wrapping uses measured
  widths (§4.2), so the text elements have the exact width and height Excalidraw would give them,
  which the PDF needs in Phase 6.
- **Variants** (TTL-1): none, minimal, minimal plus revision table. The table stands on the right
  end of the strip on Sheet 1 only: REV, DATE and DESCRIPTION, one row per revision, the latest at
  the bottom, at most the last 8, and one empty row while there are none. A board's variant is
  `boards.stripVariant`; `null` follows its project's `defaultStripVariant` (new projects:
  minimal). Both are chosen in the app: the board's in the sheet list, the project's in the
  project dialog.
- **Before a board is issued** the revision field shows "–" and the date field today's date
  (local, `YYYY-MM-DD`). Phase 5 supplies the issued label and date and the table's rows through
  the same context. At issue, the strip is reconciled with the new label and date *before* the
  snapshot is frozen.
- **Author** (TTL-3). `settings.authorName` is on the device only. The app asks for it once, in
  the step that puts the first strip that would show it on a board (a sheet placed, a board with
  sheets opened, or the strip switched on); the question can be skipped, and either answer is
  remembered. It can be given or changed later from the sheet list.
- **Kept in order by the strip rule** (`src/smart/stripRule.ts`, §6.4): a missing part is made, a
  part that was moved, unlocked, retyped or deleted is put back, a part that is no longer called
  for is removed, and a part whose sheet is gone or that is not where its metadata says (a pasted
  copy) is removed. A part that is right is not touched.
- **The stamp** (TTL-4). A sheet made from a PDF page (`source: "pdf"`, §9) carries a compact
  stamp instead of the strip, which would cover the page's own title block: cells for number,
  revision and date (label and value, as on the strip) and a last cell reading "MARKED-UP",
  11 mm high, sized on paper like the strip. Number is left out when blank. Parts are tagged
  `{ kind: "stamp", sheetId, part }`, ids `<sheetId>:stamp:<part>`, group `<sheetId>:stamp`,
  frame the sheet. Unlike the strip the parts are **not locked**, so the group can be dragged.
  The generator is `stampElements()` in `src/smart/stamp.ts`; it shares the box, line and text
  builders with the strip (`src/smart/titleStrip.ts`).
- **Kept in order by the stamp rule** (`src/smart/stampRule.ts`). The stamp is where its outline
  (`frame` part) is; a new one goes to the bottom-right corner, 5 mm in. An outline dragged partly
  or wholly off the sheet is moved back just far enough to lie on it. Every other part is laid out
  from the outline, so a part moved alone, retyped or deleted is put back. A stamp whose sheet is
  gone or is no longer a PDF sheet is removed. Such a sheet gets no strip, still counts in
  "X of Y", and issues like any other sheet: the stamp shows the issued revision and date, since
  it reads the same `context.strip.fields` as the strip.
- Both rules share the loop that keeps generated parts (`settleParts()` in `src/smart/parts.ts`).

### 6.4 The reconciler

One pure function:

```ts
reconcile(elements, context) → { elements, changed }
// context: the sheets as last settled, and `strip`: variant, field values, revisions, measure
```

It is a list of rules (`SMART_RULES` in `src/smart/reconcile.ts`), each a pure function from
elements to elements, run in order: the sheet rule (names, paper shape, order), the background
rule (§9), the strip rule (§6.3), which works from the sheets the first has just put in order, and
the stamp rule (§6.3), then the annotation rules (§6.5): revision-cloud scallops, balloon
numbers and leader notes.

What a rule cannot read off the canvas comes in through the context. `context.strip` holds the
board's strip variant, the field values, the revision rows and a `measure` function (the
adapter's `measureText`, §4.2). It is absent until the board's project and the author's name have
been read, and the strip rule then leaves the strips that are there exactly as they are; the same
when `measure` cannot answer yet. `context.measure` is the same function on its own, for the
balloon rule, which sizes the circle of a copied balloon for its new number. The sheets feature builds the context, runs the reconciler
again when the board's record, the author or the variant changes, and when text becomes
measurable.

Rules:

- **Idempotent.** Running it on its own output changes nothing. This is a property test.
- **Runs outside undo history.** Results are applied with `CaptureUpdateAction.NEVER`.
- **Runs on a settled scene.** The runner (`src/smart/runner.ts`) looks at the board one task
  after a change or a pointer-up, and not at all while the pointer is down or `isBusy()` says
  something is being dragged, resized, drawn or typed. Excalidraw reports pointer-up before it
  has finished the gesture, hence the task in between. It skips a scene it has already seen.
- **Never touches user elements** that have no `customData.triya`.
- **Only the editing window writes.** A read-only window (§5.4) runs the same code to show the
  sheet list and the overlay, and applies nothing.

The user's own sheet actions (place, reorder, change paper, remove, fit) are pure functions in
`src/smart/sheetOps.ts` that end with `reconcile`, given the same context. Each is applied as one
undoable step that is already in order, strips included, so one undo takes it back whole and the
reconciler has nothing to add.

### 6.5 Annotation tools (ANN-1, ANN-2)

| Tool | Built from |
| --- | --- |
| Dimension line | native arrow, arrowheads at both ends, bound text label holding the typed value |
| Leader | native arrow with its arrowhead at the target, grouped with a text element at the tail |
| Revision cloud | closed `line` element whose points are regenerated from its bounds on resize |
| Numbered balloon | ellipse with bound text; number assigned when it is placed |

The generators are pure functions in `src/smart/annotations.ts` (the cloud's geometry in
`src/core/revisionCloud.ts`); every element is in the clean style and the clean font, in the
board's current stroke colour, and on the sheet it is drawn on. The feature is
`src/features/annotations/`, loaded after the canvas is up like backup.

- **The strip.** Four tools, a grid and a snap toggle and "Renumber balloons", 44 px each, at the
  canvas's top right under Excalidraw's own menu, hidden while the library sidebar is open.
  Shortcuts Shift+D, Shift+L, Shift+C and Shift+B, which Excalidraw 0.18.1 leaves free; the same
  key again leaves the tool.
- **Driving a tool.** A tool is entered with `setActiveTool({ type: "custom", customType })`.
  Excalidraw then only reports the press (`onPointerDown`); the feature follows that pointer on
  `window` (move, up, cancel), draws the rubber band on its own layer over the canvas, and makes
  the elements on release, a task later, once Excalidraw has finished the gesture. A second
  pointer (a pinch) cancels the gesture and is left to Excalidraw. A drag shorter than 8 px does
  nothing, except for a balloon, which is placed by a tap. Excalidraw itself puts the tool back to
  selection after one use unless its tool lock is on. With the grid on, both ends snap to it.
- **Typing at once.** A dimension or leader is applied with `undoable: "with-next"`, and then
  `editText` opens its label or note. What is typed is submitted as an undo step of Excalidraw's,
  and the creation joins it: one undo removes both. A cloud or balloon is one undoable step.
- **Rules.** The revision-cloud rule reads the rectangle a cloud stands for off its points (their
  box less the bulge) and makes its scallops again when they no longer match, so a stretched cloud
  keeps scallops of 40 units. The balloon rule marks a balloon whose text is not its number as
  `role: "manual"` (and back when the number is typed again), and gives a copy of an automatic
  balloon the next number: of two balloons with the same automatic number, the later in z-order
  is the copy. The leader rule keeps a note beside its arrow's tail. None of them needs
  `onDuplicate`: a copy is recognised by what the board holds.
- **Numbers.** A new balloon takes the highest number on the board plus one; "Renumber balloons"
  numbers the automatic ones 1, 2, 3 … in the order of their numbers and leaves manual ones alone.
- **Grid and snap** (ANN-2) are Excalidraw's `gridModeEnabled` and `objectsSnapModeEnabled`,
  switched from the view group and kept per device in the settings `gridMode` and `snapMode`; a
  change made with Excalidraw's own shortcuts is kept too. Excalidraw snaps boxes that are moved,
  resized or drawn. On top of that (D-110), with Snap on, the ends of lines, arrows and the
  annotation tools catch on key points of the shapes nearby (corners, middles of sides, centres,
  line ends; `src/core/drawingAids.ts`) within 10 px on the screen, and the caught point is marked
  on the preview layer. For Excalidraw's own line and arrow tools the pointer is moved before
  Excalidraw sees it (`src/excalidraw/drawingInput.ts`); the annotation tools aim their points
  themselves. A key point wins over the grid in the annotation tools.
- **Shift** (D-111) holds a line, an arrow, a dimension or a leader exactly horizontal or
  vertical while it is drawn, in place of Excalidraw's 15° steps.

## 7. Documents and revisions

### 7.1 Identity (DOC-1 … DOC-3)

A board has one title, one optional number and one revision sequence. A project may define a number
prefix; the suggested number is the next free one under that prefix: one more than the highest in
use, boards in the Trash included (`core/numbering.ts`, D-025). Duplicate numbers warn, never
block, when a board is created, renumbered or moved into another project.

### 7.2 Revision schemes (REV-3, REV-10)

Pure functions in `core/revisions.ts`: `nextLabel(scheme, existingLabels)`. Schemes are A-B-C,
0-1-2, P1-P2 and custom. The suggestion continues the board's **own** sequence, so a board moved to
a project with a different scheme keeps its labels and its sequence. Duplicate labels on one board
are blocked.

### 7.3 Issue flow (REV-1, REV-2, REV-4)

```
Issue revision
 1. No sheet?  → offer "Fit a sheet around my content" (SHT-5)
 2. Collect label (suggested), date, description
 3. Reconcile strip/stamp with the new label and date on a working copy of the scene
 4. Generate the PDF from that copy
 5. Preview the generated PDF (rendered with pdf.js), with crossing elements flagged
 6. Confirm → one transaction:
      store sceneBlob + pdfBlob, add the revision row,
      replace the draft with the reconciled scene, set issuedHash = draftHash
```

The whole board is frozen, scratch space included (REV-1). Cancel at step 5 changes nothing.

Step 3 does not touch the canvas: `sceneForIssue()` of the sheets feature reconciles a copy with
the new label and date. After step 6 the canvas is told the board's revisions and its strips come
to say the same through the ordinary strip rule. Before step 6 the editor's autosave is flushed,
and if the canvas has changed since the PDF was made, nothing is stored and the preview is made
again. Details: D-029. The flow, the revision list and the read-only screen are
`src/features/revisions`, loaded on demand.

From Phase 20 (UI-15, D-085, D-086) one pure check, `outputReadiness()` in `src/core/readiness.ts`,
says what the board can give: `empty` (both PDF actions off, with the reason, and "Insert PDF…"
offered), `no-sheet` (a DRAFT casual export, and an issue that starts at step 1) or `ready`; a
read-only window and a critical storage level turn issuing off with their own reason. The PDF
menu, the Revisions tab and the main menu all read it. The board is measured after each save and
when an output surface opens, never on pointer move. Step 1 offers "Fit to drawing" and "Place
sheet…", and the issue goes on by itself to step 2 once the sheet is there. The review is three
steps (Details, Preview, Issue); the preview lists the sheet count, the file name and the content
outside every sheet ("Show outside content" lists it, the PDF is unchanged), and the confirm line
reads "Rev A · 1 page · file.pdf". "Download draft PDF" of a board with sheets shows the same
preview before handing the file out. Issuing ends in the toast "Rev A issued" with "Download
issued PDF".

### 7.4 After issue (REV-5 … REV-9)

- Content is immutable. Only `description` can be edited.
- Withdraw: latest revision only, after confirmation. The row goes to the Trash for 30 days and its
  label is free again.
- Old revisions open in view mode from `sceneBlob`. Their stored PDF can be exported as is.
- "Restore into this board": the current draft goes to the Trash, the revision's scene becomes the
  draft, the sequence continues. "Open as new board": a new board with a fresh history.
- A draft that differs from the last issue shows "Draft – changes since Rev X", and any PDF exported
  in that state carries a DRAFT mark. So does the PDF of a board that was never issued. A board
  with no changes since its latest revision exports that revision's stored PDF.
- Withdrawing sets the board's `issuedHash` to the `contentHash` of the revision before, or to
  null. A withdrawn revision can come back from the Trash only while its label is free and no
  later revision exists.
- The Revisions tab (UI-16, D-087, `RevisionsTab.tsx`) starts with the Working draft (state, the
  issue action and the download, from the readiness check), then the issued revisions newest
  first: label, date, sheet count (`revisions.sheetCount(id)`, read from the frozen scene), note,
  "Download issued PDF", Open, and "…" with the change note, the two restore choices and, on the
  latest only, Withdraw. Withdraw says the Trash keeps it for 30 days and offers Undo. The
  island's "Draft" word opens this tab.

### 7.5 Trash (TRASH-1, TRASH-2)

Deleting sets `trashedAt` and adds a `trash` row; trashed items disappear from every normal query.
A folder or project goes with everything in it as one entry, in one transaction, and comes back
the same way. Restore puts the item back, or into Unfiled if its parent is gone. Expiry is 30
days, checked at start-up and daily. Permanent deletion happens only through "Empty Trash" or
expiry, removes only records that are in the Trash at that moment, and is followed by blob
garbage collection in the same transaction. An entry of a kind the running version does not know
is listed and otherwise left alone. Details: D-024.

### 7.6 The Explorer (TREE-1 … TREE-15)

The folder tree on Home (REDESIGN.md §6), in `src/features/explorer/`; Phase 21 puts it in the
editor too. It replaced `features/projects` (D-065).

- **Pure first.** `core/tree.ts` builds the rows (order, filter, counts, latest change) and the
  move destinations; `core/explorer/` holds item keys, the selection, the keyboard reducer and
  the move and trash plans. The component turns their results into state and storage calls.
- **One transaction per action.** `organise.move` / `putBack` and `trash.trashMany` /
  `restoreMany` re-read and re-plan inside one read-write transaction and refuse with a typed
  error (D-066). Folder names are unique per place, without regard to case, checked in storage
  too (D-067). All go through `trackChanges`, so the backup status, the folder mirror and other
  windows follow.
- **Undo** keeps the session's last 20 inverses in memory; undoing a creation moves it to the
  Trash.
- **Live** (TREE-11): `useLibrary` re-reads on the `triya-changes` channel and on becoming
  visible, once per frame at most; folds, focus and selection are kept by id.
- **Scale** (TREE-12): rows are drawn in a window from 200 rows on; the keyboard's row is kept
  by key, so it survives rows being unmounted.
- **Drag and drop** (TREE-9, D-070): pointer events through a pure gesture machine
  (`dragGesture.ts`) and a hook (`dragTree.tsx`). Validity is `planMove`, the drop is the same
  `moveItems` as "Move to…". While a drag is under way its pointer events stop at the window, so
  nothing behind the Explorer sees them. Files dropped on a row go to that row's place
  (TREE-10, D-071), read from the row's `data-drop-*` attributes by the window drop listener.

- **Desktop rules** (D-048, gate U2 feedback): a click chooses a project or folder and opens it,
  only the chevron (or a double-click, ← / →) folds; New goes into the chosen place, which stays
  chosen after a folder is named, so New again makes a sibling; empty places have no chevron;
  rows carry indent guides; the empty space under the rows (`tree-tail`) chooses nothing, has a
  New menu and takes drops for the top of the items' project; what was made or moved is marked
  for a moment. A right-click opens menus at the pointer.
- **In the editor** (TREE-14, Phase 21, D-090 … D-093): `BoardScreen` keeps a side beside the
  per-board editor, with the Explorer panel (`features/board/ExplorerPanel.tsx`) and quick open
  (`features/quickopen/`, ranking in `core/quickOpen.ts`). Both are one lazy download on first
  use; their open state is `features/board/editorExplorer.ts`. Opening a board from them changes
  only the address, so the old editor saves and lets go of its lock as it does for Home (§5.4).

## 8. PDF output (OUT-1 … OUT-5)

This is the highest-risk part of the product. The design goal, in priority order: **match the
canvas, keep text real, stay vector.**

### 8.1 Pipeline

```
scene snapshot + sheet list + metadata
   └─ for each sheet, in order:
        page = paper size in points, white background, clip to page
        transform = scale(72/96 ÷ k) · translate(−sheet.x, −sheet.y)
        for each printing element, in z-order:
           text           → text emitter      (always real text)
           vector-safe    → vector emitter    (Excalidraw SVG for the element → svg2pdf.js)
           PNG, JPEG      → image emitter     (the file itself, once per document)
           everything else→ raster emitter    (exportToCanvas for the element → image in place)
   └─ document properties and file name from number, revision, title (OUT-3)
   └─ DRAFT mark when the board has unissued changes (REV-9)
```

- **Text emitter.** Draws each line of the element's already-wrapped `text` at the position
  Excalidraw computes (x, y, line height, alignment, angle, font metrics). Line breaks therefore
  come from the canvas (OUT-1). Each line is shaped with the font's own tables (kerning,
  ligatures) and checked against the width the canvas measures for it. A canvas that sets each
  glyph on a whole pixel is followed glyph by glyph, by the widths it measures, within limits
  (D-030). Fonts are embedded as subsets with a ToUnicode map, so the text can be selected,
  copied and searched.
- **Vector emitter.** Uses the library's own `exportToSvg`, so shape geometry is exactly what the
  canvas drew, including rough.js strokes for the hand-drawn style. One SVG per run of
  neighbouring vector elements, drawn into the page by svg2pdf.js at the run's place in the
  drawing order. Dark mode is never applied.
- **Image emitter.** A PNG or JPEG picture is embedded as the file it is, once per document, and
  placed with the element's crop, turn, mirroring and opacity.
- **Raster emitter.** Renders one element at 300 DPI on paper and places it at the same bounds.
- **Which emitter.** A table in `pdf/fidelity.ts` keyed on element type and properties, with the
  reason for every raster case written in it. A case is on text, vector or image only because
  its scenes in the fidelity corpus pass that way. This is how "match wins over vector, per
  element" (OUT-5) is made mechanical. As of `vector-1`: rectangle, diamond, ellipse, line,
  arrow and freehand stroke are vector in both styles; raster are an arrow with a label that is
  also half-clear, a picture with rounded corners or in a format a PDF cannot hold, and text
  that cannot be drawn (next point).
- **Text that cannot be drawn** (a character in none of the bundled fonts, such as an emoji;
  Arabic and Hebrew; marks that combine with other letters; a line the canvas sets at another
  width): the element is rasterised and the same text is added as an invisible text layer, in
  place and at size, so it stays searchable.

Details and reasons: D-030.

### 8.2 Fonts

The PDF is set from the same font files the canvas draws with. The engine asks the browser for
the font faces Excalidraw registered, reads those WOFF2 files from the app's own origin (they are
part of the build and precached), opens them with fontkit, and writes a small TrueType subset of
each face it used into the PDF. No second set of fonts is shipped, so there is nothing that could
differ from what the canvas shows. Helvetica is Liberation Sans, as in Excalidraw. Chinese text
is real text too: Xiaolai is one of the bundled families.

The font metric test (`src/pdf/text/subset.test.ts`, `textEmitter.test.ts`) reopens the embedded
form of every bundled font file and compares each glyph's outline and advance width with the
original; a mismatch fails the build, because it would shift text in the PDF.

### 8.3 Engines

Each stored revision records which engine produced its PDF in `revisions.pdfEngine`. Stored PDFs
are records and are never regenerated.

| Engine | From | Page content |
| --- | --- | --- |
| `raster-1` | Phase 5 | One JPEG of the whole sheet at 300 DPI, at most 4096 × 4096 pixels (D-029) |
| `vector-1` | Phase 6 | Text, vector shapes and embedded pictures as above (D-030) |

### 8.4 Casual export (OUT-4)

A board without sheets can export everything on it, or what is selected, onto a chosen paper size
and orientation. Same engine, with a sheet that exists only for the export: `core/casualExport.ts`
puts a frame with sheet metadata around the content, centred, at the content's drawn size or
reduced until it fits inside the margins (k ≥ 1, never enlarged). The frame is never put on the
canvas and nothing is stored. Never recorded as a revision; the PDF is marked DRAFT like any PDF
of unissued work. Details: D-032.

### 8.5 How fidelity is tested

`tests/golden` holds a corpus of 18 scenes. For each one the suite generates the PDF in the
browser, with the engine and the canvas wired as the app wires them, rasterises it with pdf.js,
renders the same sheet with `exportToCanvas`, and compares them: differing pixels, the largest
differing patch, and the amount drawn where each element is. It also extracts text with pdf.js
and asserts that every line of every text element is there as real text, broken where the canvas
breaks it and starting where the canvas draws it. A second spec feeds the same checks fifteen
deliberately wrong PDFs and expects each to fail. The limits are frozen in
`tests/golden/thresholds.ts` and written down in [TESTING.md](TESTING.md); D-031 says how they
were set.

## 9. PDF page insert (IN-1 … IN-7)

Built in Phase 7 (DECISIONS D-033). Code: `src/pdf-insert` (dialog, page pictures, placement),
`src/core/pdfInsert.ts` (sharpness policy, layout, paper of a page), `src/pdf/reader.ts` (pdf.js).

- **Loading.** The menu entry "Insert PDF pages…" imports `src/pdf-insert`, which imports the
  reader; pdf.js and its worker load only then (`scripts/check-size.ts` fails the build if pdf.js
  reaches the shell or the editor's chunks). Everything pdf.js may fetch for a PDF made elsewhere
  is copied from `pdfjs-dist` into `public/pdfjs/` at build time and precached: the packed
  character maps (`cmaps/`), the 14 standard fonts (`standard_fonts/`) and the image decoders
  (`wasm/`: JPEG 2000, JBIG2, colour profiles). A foreign PDF is opened with `useSystemFonts:
  false`, so nothing is looked up outside the app. Nothing is fetched from a CDN.
- **The dialog.** Pick a PDF with the file picker or by dropping it on the dialog. Thumbnails are
  drawn lazily (when a tile scrolls into view, one at a time, 150 px wide). Pages are chosen by
  tapping; "Select all". A password-protected or damaged file gives a clear message and the
  picker again. The mode (reference images or sheet backgrounds) is a two-button switch,
  remembered in `settings.lastInsertMode` when it is changed (IN-4).
- **Sharpness policy** (`core/limits.ts`, `renderPlan()`): render at **300 DPI**, limited by a
  pixel budget of **16.7 megapixels** per image (4096 × 4096, the classic iOS canvas ceiling
  **[assumption]**, verified on a real iPad at milestone M3). A3 lands at about 294 DPI, A2 at
  208, A1 at 147, A0 at 104. A canvas above the budget is never made. Whole pages of A2 or larger
  (by area, either orientation) show "small text may be soft" with a suggestion to crop (IN-7).
  A cropped region gets the full 300 DPI for its own area (IN-6).
- **Region crop** (IN-6). A crop button on each tile opens the page large; a rectangle is drawn
  with mouse, finger or pencil (pointer events, `touch-action: none` on the page only). Only the
  region is drawn, straight at its target size, by shifting pdf.js's viewport.
- **Pictures.** Each page or region is drawn on its own canvas, encoded as PNG, and the canvas and
  pdf.js page are freed before the next one. The file id is the SHA-256 of the PNG, so the same
  page at the same settings is stored once (IN-5). Files go in through the adapter's `addFiles`.
  The toast after an insert gives the count and the encoded size.
- **Reference image mode** (IN-2). Ordinary image elements, laid out in a row in page order,
  centred in the visible area, the row filling 65 % of the view along its tighter side
  (`referenceLayout()`), as one undoable step, then selected.
- **Sheet background mode** (IN-3). For each page: a sheet frame with the page's exact size
  (`paper.widthPt/heightPt`, `source: "pdf"`; `size`/`orientation` name the nearest paper, used
  only for labels), and a locked image element tagged `{ kind: "sheetBackground", sheetId }`,
  appended to the sheet order and laid out in a row like placed sheets (`addPdfSheets()` in
  `src/smart/sheetOps.ts`), one undoable step. The stamp (§6.3) follows from the reconciler. The
  **background rule** (`src/smart/backgroundRule.ts`) keeps the picture exactly on its sheet,
  upright and locked, so it moves and grows with the sheet. A PDF sheet's paper cannot be changed
  ("Paper…" is hidden for it, `changeSheetPaper` leaves it alone): its size is the page's.
- **PDF output.** The background is an ordinary image element: it is embedded as the stored PNG,
  at its stored resolution, once per document. Mark-up on top goes through the normal emitters.
  Two golden scenes cover the modes.
- Original vectors and text of the source PDF are not preserved (PRD non-goal), and the source PDF
  is not stored.

## 10. Open format, export, import, mirror

### 10.1 One format (EXP-1)

The zip and the mirror folder have the same layout. The full specification is
[DATA-FORMAT.md](DATA-FORMAT.md). In short:

```
Triya Board/
├─ triya.json                      format version, app version, written-at
├─ library.excalidrawlib           personal library (STO-4)
├─ Unfiled/
│  ├─ project.json
│  └─ <board folder>/ …
└─ <Project name>/
   ├─ project.json                 project settings, folder tree, board identity, revision records
   └─ <Folder>/<Sub-folder>/
      └─ <Number> <Title>/
         ├─ <Number> <Title>.excalidraw        the draft, a standard file with images embedded
         └─ revisions/
            └─ Rev <label>/
               ├─ <Number> Rev <label> <Title>.excalidraw   frozen
               └─ <Number> Rev <label> <Title>.pdf          stored at issue
```

Every `.excalidraw` file is standard and self-contained, so each one opens in plain Excalidraw
(EXP-4, "records outlive the tool"). The cost is that images are repeated across revision files on
disk; they are still stored once in the browser.

### 10.2 Export and import (EXP-2, EXP-3, EXP-5, EXP-6)

- Export at any level (everything, project, folder, board) walks the tree through one writer
  interface with two back ends: zip stream and directory handle. Built in Phase 8:
  - `core/dataFormat.ts` is pure: `planExport(records, scope)` decides every folder and file name
    (DATA-FORMAT.md, "Naming rules") and the JSON of `triya.json` and each `project.json`;
    `readExport(files)` checks a whole export and gives back what it holds, or throws an
    `ImportError` with the message the person sees.
  - `format/writer.ts` defines `TreeWriter` (`mkdir`, `writeFile`, `close`) with the zip back end
    on fflate's streaming `Zip` (and an in-memory back end for tests). Each file is fed in 1 MiB
    pieces and the compressed bytes go to a `ByteSink` as they come, so memory holds about one
    board at a time. Phase 9 adds the directory-handle back end behind the same interface.
  - `format/exportTree.ts` walks the plan board by board, reading drafts, frozen scenes, PDFs and
    pictures through an `ExportSource` (storage in the app), and embeds pictures as data URLs.
  - Where the browser has `showSaveFilePicker` (Chrome, Edge) the zip streams to the chosen file.
    Elsewhere (Safari, iPad) it is a download: the bytes are gathered into a `Blob` in 16 MB parts
    and the person is told where the file went ("in the Files app, under Downloads" on an iPad).
  - The whole export feature (`features/backup`, `format`, fflate) is loaded on demand; the size
    check fails if fflate reaches the shell or editor chunks.
- Import reads the same layout and **always creates copies with new ids**. It never merges. The
  zip is read whole (`unzipSync`), checked, shown as a summary, and written by
  `storage.imports.importExport()` in one transaction (D-035).
- A plain `.excalidraw` file, dropped or picked, becomes a new board in Unfiled (or, dropped on
  an Explorer row, in that row's project or folder: TREE-10, D-071) with no sheets, number or
  revisions, titled from the file's name and shown centred on its drawing. A file that
  is not a drawing is refused with a message and creates nothing. A drop is taken by a capture
  listener on `window` before the canvas sees it, because the canvas would load the file into the
  open board (D-023).
- Pasting elements copied in excalidraw.com works through the library's own clipboard handling.

### 10.3 Folder mirror (STO-2)

Chrome and Edge only (`showDirectoryPicker`). The directory handle is kept in `settings`. After each
save, a debounced job writes what changed. It is one-way: the app never reads the mirror back.
Revisions are immutable, so each is written once. If permission is lost, the backup status says so
and offers to re-link.

Built in Phase 9 (D-037):

- `core/mirror.ts` is pure: `mirrorTargets(plan)` lists the files and folders a full export plan
  holds, each file with a key and a stamp; `planMirrorRun(bookkeeping, targets, inTrash)` decides
  what a run moves to `_Trash`, writes and removes. The bookkeeping is `.triya-mirror.json` in the
  `Triya Board` folder: every file's path, key, stamp and SHA-256.
- `format/directoryWriter.ts` is the directory back end of `TreeWriter`, with `readFile`,
  `removeFile` and `removeEmptyDir` for the mirror. It refuses any path outside `Triya Board/`.
  Files are written with `createWritable` (put in place on close).
- `mirror/job.ts` runs one plan, recording each step once it has succeeded and saving the
  bookkeeping even after a failure. `mirror/runner.ts` takes the Web Lock `triya-mirror` (one
  writing window), listens for changes (`storage/changeSignal.ts`, a `BroadcastChannel` the
  storage layer announces on), runs 2 s after the last change and never while a pointer is down,
  checks permission before each run and records what it found in `settings.mirrorStatus`. The
  `mirror` chunk is loaded only when a folder is linked.
- `features/backup` shows it: the status ("Mirrored 10:42", "Mirroring…", "Mirror paused — click
  to resume", "Mirror problem") and a "Folder mirror" part of the backup dialog to link, resume,
  link again or unlink, and "Import a folder…" (`format/readFolder.ts`). None of it is shown where
  folders cannot be picked.

### 10.4 Backup status (STO-3)

Always visible next to the storage meter. "Backed up" means the mirror is current or a full export
has happened since the last change. After about seven days of changes with no backup a reminder
appears. On iPad the reminder is firmer and comes with an install prompt, because Safari may evict
data of sites that are not installed.

Built in Phase 8 (D-035):

- The record lives in `settings` under `backup`: `lastBackupAt`, `changedSince` (the oldest change
  not in a backup) and `reminderDismissedAt`.
- `storage/changeTracking.ts` wraps the repository methods that change a person's work (boards,
  drafts, folders, projects, revisions, Trash moves, imports) and notes the change after each
  succeeds. Opening a board, settings and emptying the Trash are not changes. As a fallback the
  report also looks for records changed after the last backup, so a change made in another window
  is seen too; boards never touched since they were made (the first-run sketch) do not count.
- Only a full export counts as a backup, and from Phase 9 a finished mirror run. Either records
  the time it started, and keeps `changedSince` only when a change came in while it was being
  written.
- The three states are `never` (no backup and nothing made yet), `changes` (with the age of the
  oldest change) and `backed-up`. The reminder is due seven days after the oldest unbacked change,
  and again a day after "Later". On a desktop it is a banner under the bar; on an iPad it is a
  dialog that also says how to add the app to the Home Screen when it is not installed
  (`display-mode: standalone` or `navigator.standalone`).

From Phase 20 (UI-17, D-088) the save status's popover holds the whole picture: saved in this
browser, then `BackupSummary` with the backup, the mirror and storage, each in a sentence
(`backupSentence`, `storageSentence` in `src/core/backup.ts`), "Download backup ZIP" (a full
export, so it counts as a backup) and "Backup and mirror…". A mirror that needs permission again
says "Mirror paused · Reconnect" and offers Reconnect there and in the dialog. The backup dialog
leads with the same summary; its footer is one row: "Import backup" (a menu: "ZIP file…" and,
where folders can be read, "Folder…"), Close, and the one primary "Download backup ZIP".

### 10.5 Library (LIB-1, LIB-2, STO-4)

Built in Phase 11 (D-040).

- **One library per device**, shared by every board: the `library` table. There are no project
  libraries (PRD non-goal). `storage/libraryRuntime.ts` adds (merging by id, starter ids refused,
  pictures stored in the same transaction), lists and renames; deleting is
  `trash.trashLibraryItem`, a Trash entry of kind `libraryItem`. Every change goes through
  `changeTracking`, so it counts for the backup status and wakes the mirror.
- **The starter library** (LIB-1) is `src/features/library/starter.excalidrawlib`, written by
  `npm run library:starter` from the shapes in `scripts/starter-library/items.ts`, laid out by
  Excalidraw itself like the fidelity corpus. Nine generic items in the clean style, each one
  group; the scale bar is a picture labelled "NTS". The golden scene `library-starter` places
  them all on a sheet.
- **The panel** (`src/features/library`, loaded after the canvas like the other feature tools) is
  a tab of Excalidraw's sidebar: "My library" (newest first) and "Starter". A tap on an item
  places it; its "…" button offers Rename and Delete, or for a starter item Copy to My library.
  "Add selection" adds the selected shapes, with their labels and the contents of a selected
  frame, named after their first line of text. Import and Export use standard `.excalidrawlib`
  files; export holds the personal library only.
- **Excalidraw reads the library too**: the controller hands it personal and starter items as a
  library file and shows what it restored (§4.2). `src/excalidraw/library.ts` (`LibraryHub`) tells
  the app's own loads apart from items Excalidraw adds by itself, keeps those until the panel is
  open, and opens it for them.
- **Backups** (STO-4): `library.excalidrawlib` at the root of every full export and of the
  mirror, with a `files` map for pictures; a full import merges it into the personal library.
  The mirror rewrites it only when an item was added, renamed or deleted.

## 11. App shell

- **Routes.** `/` home, `/b/<boardId>` editor, `/b/<boardId>/r/<revisionId>` read-only revision,
  `/trash`, `/settings`. `/?action=quick-sketch` backs the manifest shortcut (HOME-4).
- **Lazy screens.** The home screen, the Trash and the board's title dialog are separate chunks,
  downloaded when first shown and precached for offline use, so a start on a board loads the app
  shell and the canvas and nothing else (D-025).
- **First launch** goes straight to a blank canvas saved in Unfiled (HOME-3). The blank canvas is
  shown before storage is opened; the board is created under an id chosen up front (D-020).
- **Quick sketch** (HOME-2) is on the home screen, in the canvas menu, and on Alt+N everywhere.
- **Unknown addresses** lead to `/`. A board address that does not exist says so and links home
  and to the Trash.
- **Phone.** A viewport whose shorter side is under 600 CSS px gets a short notice pointing to
  desktop or tablet. No phone layout exists.
- **Tablet.** Every Triya Board screen works with finger or pencil and no keyboard: targets at
  least 44 px by touch (`pointer: coarse`), 36 px with a mouse and 40 px for text fields
  (D-050), no hover-only controls, no keyboard-only actions. Canvas input is whatever Excalidraw
  does.
- **Theme.** Dark mode affects the screen only. PDF output is always light on white (CAN-3). The
  remembered theme is on the first painted frame (`public/theme.js`, D-052), and the first frame
  shows a skeleton in the theme's colours, never a blank page.
- **Design system** (1.1, REDESIGN.md §5). `src/ui/tokens.css` is the only place look values are
  written (lint: `scripts/lint-css-tokens.ts`); its colours are Excalidraw's own and read its
  variables inside the canvas (D-051). Icons are `src/ui/icons.tsx` (24-unit grid, 1.5 stroke,
  shown at 20 px). The component kit is `src/ui/kit/`: Button, IconButton, Island, Menu,
  Popover, Tooltip, Tabs, RadioGroup and Segmented, Switch, Chip, Dialog, InlineEdit,
  EmptyState, Skeleton; `bench/gallery` shows them all (D-054). Every dialog is the kit's
  Dialog: × in the header, sticky footer, Escape from anywhere, focus in and back (D-053).
  Toasts are bottom-centre with an optional action (D-054). Layout tokens for the editor's zones
  (`--tb-dock-w`, `--tb-bar-h`, `--tb-safe-top`, `--tb-safe-bottom`) are checked by
  `tests/e2e/ui-zones.spec.ts`.
- **Home** (1.1, UI-18, D-080 to D-083). One header row (brand, search with Ctrl+K, Open file,
  Quick sketch, "…" with theme, About, Install, Feedback); a left pane with Recent, All boards,
  the Explorer, the Trash and the backup status (resizable 240–320 px; a push drawer below
  960 px); and one collection of boards on the right, from `src/core/collection.ts`, as cards
  with thumbnails or as the drawing register, with quick filters, orders and a breadcrumb. Home
  talks to the Explorer through `onPick` and the `triya:explorer-command` event. View, order and
  pane width are in `settings.homeView`; place, filter and scroll are kept in memory.
- **Style.** New elements default to roughness 0, sharp corners and the clean font (Nunito). One
  click switches to hand-drawn: roughness 1, round corners, Excalifont. Switching with shapes
  selected restyles them and their text too, as one undo step; the app's own elements stay clean
  (D-112). The last-used style is stored in `settings` (CAN-2).
- **Updates.** The service worker precaches every asset, including lazy chunks, fonts and the pdf.js
  worker (PRV-2). It is registered one second after the first screen is ready, so the precache
  download never competes with start-up, and it claims the page that installed it. A new version
  is offered through a "Reload to update" prompt, never applied in the middle of a drawing
  session. Before the reload, the prompt waits for every open editor to save (`saveBeforeReload`
  in `src/ui/beforeReload.ts`). If the new version has not taken over after a moment, the
  prompt asks it again and in the end reloads anyway, so the button never sticks (D-089).
- **Background services** (`src/app/background.tsx`): the update prompt, the About panel, the
  persistent-storage request and the daily Trash expiry. One lazy chunk, fetched once start-up has
  settled, or at once when About is opened (D-041).
- **About and Report bugs** (PRV-3). About (`src/features/about`) opens from the canvas menu, the
  help button and the home screen. "Report bugs" (named "Send feedback" before D-101) is a
  `mailto:` link to the address given at build time in `VITE_FEEDBACK_EMAIL`, opened through an
  anchor; without an address it is not shown.
- **Help** (HELP-1, HELP-2, D-100, D-101). Triya Board's own help is a second page of the build,
  `help/index.html` → `/help/`: plain HTML with `src/help/help.css` (from the tokens) and
  `public/help-theme.js`, no app code, precached with the app so it works offline. Its pictures
  are WebP files in `help/images/`, made by `npm run help:shots` (D-102). The app opens it in a
  new tab (`openHelp()` in `src/ui/help.ts`; section ids in `src/core/help.ts`). The editor's
  help button (`src/features/board/HelpButton.tsx`, in the bottom row after the view group)
  replaces Excalidraw's hidden "?" and offers the help page, "Keyboard shortcuts" (Excalidraw's
  own help dialog, `CanvasApi.openShortcuts()`), Report bugs and About; the canvas menu's Help
  group has the same items. A build-time plugin in `vite.config.ts` writes the Report bugs link
  into the page.
- **Install.** `src/ui/install.ts` keeps the browser's install offer from start-up and the home
  screen and About offer it; on an iPad About explains "Add to Home Screen". The manifest is
  `config/manifest.ts`: PNG icons from 48 to 512 px, maskable 192 and 512, Apple touch icons,
  and the "New quick sketch" shortcut.
- **Editor layout** (1.1, Phase 14, D-055 … D-059). Each part of the editor has one job.
  *Top-left*, after Excalidraw's menu button: the document island (`DocumentIsland.tsx`): Home,
  the project as a breadcrumb (none for Unfiled), number and title, and the save status as one
  word with a dot (Saving…, Saved, Could not save with Retry, Draft · since Rev X, Read-only with
  "Take over editing here"). The status opens a popover ("Saved in this browser" and the backup
  status). The island measures Excalidraw's menu button and toolbar (`src/excalidraw/topRow.ts`)
  so the title shortens before it reaches the toolbar; the number never shortens. *Top-right*:
  the PDF menu (Download draft PDF, Issue revision…, Sheets (n), Revisions) through Excalidraw's
  `renderTopRightUI`, beside the sidebar trigger. *Bottom row* (Excalidraw's footer): the
  compact backup status on the left (STO-3), the view group on the right (style as a Clean |
  Hand-drawn segmented control, Grid and Snap switches), then Excalidraw's help. *Right*: the
  annotation rail, Excalidraw's island look, `right: calc(var(--tb-dock-w) + 12px)`, with an
  instruction line above the bottom row while a tool is active. The main menu has an icon on
  every item and the groups Board, Insert, Output, View and Help; Excalidraw's "Reset the
  canvas" is not offered (Q7). A blank board shows a first-use cue under the toolbar until the
  first element or until dismissed (remembered per device in `settings`). The toolbar's More
  tools menu starts with the canvas menu's items marked `moreTools` (Insert PDF pages…), put
  there from outside while the menu is open (`src/excalidraw/MoreTools.tsx`, D-115).
- **Upright iPad.** Below 900 px wide in portrait, the document island and the PDF button sit in a
  row of their own under the canvas; Excalidraw's bottom row keeps the backup status and the
  view group. The dock carries its own copy of the backup status under every tab.
- **The dock** (1.1, Phase 15, UI-11 … UI-13, D-060 … D-064). Excalidraw's `DefaultSidebar` on
  the right, with the tabs Library, Sheets (n), Revisions and Excalidraw's own Find
  (`src/excalidraw/Dock.tsx`; rules in `dock.ts`). One body shows at a time; our tabs stay
  mounted, so each keeps its scroll and state. Pinned and with a canvas wider than
  `DOCK_MIN_CANVAS_WIDTH_PX`, it sits beside the canvas (`--tb-dock-w`, the rail 12 px to its
  left); otherwise it lies over the canvas, the rail goes under it, and Escape or a tap outside
  closes it. The last tab and the pin are in `settings.dock`. The canvas API has
  `openDock(tab)`, `closeDock()`, `dockTab()` and `dockMode()`; `tools.tsx` hands the tab bodies
  in as `dock` (`DockContent`). *Sheets*: Add sheet and Fit to drawing (disabled with a reason on
  a blank board), the list with a drag handle, up/down and a paper chip ("A3 · L") that opens
  the paper chooser (radio groups, a picture of the paper, live sizes), Insert PDF…, and the
  title strip as a radio group with its source and "Reset to project default", and the author
  line as it prints. *Library*: the starter grid leads while My library is empty; Add selection
  needs a selection. *Revisions*: the revision list (its content is Phase 20's).

## 12. Performance (PERF-1)

The claim to hold: start-up and drawing are never slower than excalidraw.com on the same machine.

- The editor route loads the app shell and Excalidraw and nothing else. PDF output (with
  fontkit and svg2pdf.js), pdf.js, zip and the mirror are dynamic imports.
- Start-up is parallel (D-016): a tiny entry script starts the app shell and the canvas chunk
  together, `index.html` carries preload hints for both, and the canvas is not wrapped in
  `React.lazy`/`<Suspense>`, whose fallback throttle costs about 300 ms.
- The canvas never waits for storage (D-020). The editor mounts it at once and supplies the stored
  drawing as a promise. The storage code is a separate chunk; a device that has used the app
  before opens it in parallel with the canvas, and a first launch opens it once the blank canvas
  is up.
- The reconciler and autosave run after pointer-up or on a debounce, never inside pointer-move.
- Board thumbnails (D-075) are made in an idle moment at least 2 s after the last pointer went
  up, never while one is down, at most once in 10 s per board, and from the board's tools chunk
  and Home only: nothing of them is in the app shell or on a board's start.
- The board tools (`src/features/board/tools.tsx`: sheets with the reconciler, revisions,
  annotations, PDF insert, the backup host and the library panel) are a chunk of their own,
  fetched two animation frames after the drawing has been handed to the canvas, which is after
  its first paint (D-041).
- The overlay canvas redraws only on scroll, zoom, or a change to a sheet or crossing element, at
  most once per frame, and not at all while nothing crosses a sheet's edge.
- `bench/` contains a page that mounts bare Excalidraw from the same package. A Playwright check
  compares time-to-interactive canvas between that page and Triya Board's editor and fails when
  Triya Board is more than 10 % slower. A second check does the same for a stored board with
  three sheets and 500 shapes, up to the moment the drawing is on the canvas; plain Excalidraw
  starts with the same drawing from local storage. A size budget (`npm run size`) guards the app
  shell and fails if Excalidraw ever becomes part of it.
- Drawing (Phase 12): on a stored board of 1,000 elements, a freehand stroke and a pan driven one
  pointer event per frame take at most 10 % more main-thread work per frame than the same drawing
  in plain Excalidraw (median of nine runs, D-041). The sheet-edge dimming is taken off the screen
  while a stroke is drawn or the view panned, and has a compositor layer of its own.
- The side-by-side check against excalidraw.com itself is manual, at milestone M4.

## 13. Build, deploy, environments

- `npm run build` produces a fully static `dist/`.
- GitHub Actions runs lint, type-check, unit tests, build and end-to-end tests on every PR that
  changes code. A PR that changes documentation only passes both checks without running them
  (D-045, `scripts/ci-changes.ts`).
- Hosting is Cloudflare Workers with static assets only (`wrangler.jsonc`, D-042): no Worker
  script, Workers Logs off, `public/_headers` read for the security headers, unknown paths
  answered with `index.html`. Setup and day-to-day use: `docs/DEPLOY.md`.
- Three environments, all deployed with `cloudflare/wrangler-action` and a pinned Wrangler:
  - **Staging** (`triya-board-staging.openengtools.com`, Worker `triya-board-staging`): every push
    to `main` that changes code runs the whole suite again on the merged commit and then deploys
    that build. A documentation-only push leaves staging as it is (D-045).
  - **PR previews**: a pull request from this repository uploads a version of the staging Worker
    with the alias `pr-<number>`, served on `workers.dev`. Staging itself is not changed.
  - **Production** (`triya-board.openengtools.com`, Worker `triya-board`): only the Release
    workflow, started by hand from a `v<version>` tag on a commit of `main` whose `package.json`
    carries that version. It runs the whole suite on that commit and deploys the tested build.
- Each environment and each preview is a separate origin, so none sees another's stored boards.
- The deploy job is skipped when the Cloudflare secrets are missing, so forks and early phases stay
  green.
- Self-hosting: copy `dist/` to any static host that serves `index.html` for unknown paths.

## 14. Risk register

| Risk | Where handled | Fallback (from PRD §5) |
| --- | --- | --- |
| Vector PDF does not match the canvas | Phase 6, golden tests | Rasterise that element in place; text stays real |
| A feature cannot be built from outside Excalidraw | Any phase; stop and report | Minimal fork, only with Shubham's approval |
| Sharp PDF images exhaust storage | Phase 7, Phase 8 | Crop at insert, pixel budget, storage meter and limits |
| iPad canvas input fails the acceptance test | Milestone M4 | Counts as evidence for the fork decision |
| Safari evicts data of non-installed sites | Phase 8 | `persist()`, firmer reminder and install prompt on iPad |
| Excalidraw frame behaviour fights the sheet model | Phase 3: it does not; native frames are used (D-026) | Sheets become plain rectangles with metadata instead of frames; record in DECISIONS.md |
| TTF metrics differ from the web fonts | Phase 6: no longer possible, the PDF is set from the canvas's own font files (D-030) | — |
