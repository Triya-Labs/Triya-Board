# Requirement traceability

Every requirement ID in PRD section 4, the phase that delivers it, and how it is verified. The
wording here is a short reminder only. **The PRD text is what counts.**

Status values: `planned`, `done` (with the test that proves it), `manual` (checked at a gate).
A phase PR changes `planned` to `done` and fills in "Verified by" with the test file or spec name.

## 4.1 Home and navigation

| ID | Summary | Phase | Status | Verified by |
| --- | --- | --- | --- | --- |
| HOME-1 | Home: recent boards, project tree, Quick sketch with shortcut | 2 | done | `tests/e2e/home-1-home.spec.ts`, `tests/e2e/org-1-tree.spec.ts`, `src/core/tree.test.ts`; Quick sketch and its shortcut: `tests/e2e/home-launch.spec.ts` |
| HOME-2 | Quick sketch opens a blank board at once, saved to Unfiled | 1 | done | `tests/e2e/home-launch.spec.ts` (home button, Alt+N, canvas menu), `src/storage/storageRuntime.test.ts` |
| HOME-3 | First launch opens a blank canvas | 1 | done | `tests/e2e/home-launch.spec.ts`, `src/storage/storageRuntime.test.ts` ("first start") |
| HOME-4 | App icon shortcut "New quick sketch" | 2 | done | `tests/e2e/home-1-home.spec.ts` ("HOME-4"), offline: `tests/e2e/prv-2-offline.spec.ts`. The shortcut on a real installed app is checked at gate M1 |

## 4.2 Projects, folders, boards

| ID | Summary | Phase | Status | Verified by |
| --- | --- | --- | --- | --- |
| ORG-1 | Projects → folders (any depth) → boards | 2 | done | `tests/e2e/org-1-tree.spec.ts`, `src/core/tree.test.ts`, `src/storage/organise.test.ts` |
| ORG-2 | Boards move between folders, projects, Unfiled | 2 | done | `tests/e2e/org-2-move.spec.ts`, `src/storage/organise.test.ts`, `src/core/tree.test.ts` (`moveDestinations`) |
| ORG-3 | Moved board keeps title, number, history; clash warns only | 2, 5 | done | Phase 2: title, number and the clash warning, `tests/e2e/org-2-move.spec.ts` ("ORG-3"), `src/core/numbering.test.ts`. Revision history travelling with the board (Phase 5): `tests/e2e/rev-3-labels.spec.ts` ("REV-10"), `src/storage/revisionsRuntime.test.ts` ("a board that moves") |
| ORG-4 | Unfiled is a built-in project (A-B-C, no prefix); boards there can be issued | 1, 2, 5 | done | Phase 1: the built-in project exists, `src/storage/storageRuntime.test.ts` ("first start"). Phase 2: it cannot be renamed, changed or deleted and boards move in and out of it, `tests/e2e/org-1-tree.spec.ts` ("ORG-4"), `tests/e2e/org-2-move.spec.ts`, `src/storage/organise.test.ts`. Issuing (Phase 5): every spec in `tests/e2e/rev-*.spec.ts` but the project ones issues a board in Unfiled |

## 4.3 Canvas and style

| ID | Summary | Phase | Status | Verified by |
| --- | --- | --- | --- | --- |
| CAN-1 | Infinite canvas with Excalidraw's tools | 0 | done | `tests/e2e/can-1-draw.spec.ts` |
| CAN-2 | Clean style by default, hand-drawn one click away, last style remembered | 1 | done | `tests/e2e/can-2-style.spec.ts` (also: sharp vs round corners; switching restyles the selection and its text, one undo step, D-112), `src/core/style.test.ts`, `src/core/restyle.test.ts` |
| CAN-3 | Dark mode on screen, never in PDFs | 0, 5 | done | On screen (Phase 0): `tests/e2e/can-3-theme.spec.ts`, `src/core/theme.test.ts`. PDFs (Phase 5): `tests/e2e/rev-1-issue.spec.ts` ("CAN-3": the pixels of the generated page with the screen in dark mode), `src/excalidraw/canvasApi.test.ts` (`renderSheetImage`) |

## 4.4 Sheets

| ID | Summary | Phase | Status | Verified by |
| --- | --- | --- | --- | --- |
| SHT-1 | Sheet frames: A4, A3, A2, Letter, Tabloid; portrait or landscape | 3 | done | `tests/e2e/sht-1-place.spec.ts` (all ten, aspect kept on resize, never smaller than the paper), `src/core/sheets.test.ts` (paper sizes), `src/smart/reconcile.test.ts` |
| SHT-2 | First sheet A3 landscape, then last choice | 3 | done | `tests/e2e/sht-1-place.spec.ts` (also after a reload), `src/features/sheets/controller.test.ts` |
| SHT-3 | Inside a sheet is issued content; outside never prints | 3, 5 | done | Canvas side (Phase 3): `listSheets()` in `src/core/sheets.ts` says what prints on each sheet, by geometry (`src/core/sheets.test.ts`). The PDF (Phase 5/6): `src/pdf/document.test.ts` ("puts on each page what prints on its sheet … and nothing else"), `tests/e2e/rev-2-preview.spec.ts` (a crossing element is cut off on the page). Confirmed in the Phase 12 audit |
| SHT-4 | Reorderable sheet list drives "Sheet X of Y" | 3, 4 | done | List, order, names (Phase 3): `tests/e2e/sht-4-list.spec.ts`, `src/smart/sheetOps.test.ts`. "Sheet X of Y" follows the order (Phase 4): `tests/e2e/ttl-1-title-strip.spec.ts` ("1 of 3" … after reordering). Confirmed in the Phase 12 audit |
| SHT-5 | Fit a sheet around content; warn on very small text | 3 | done | `tests/e2e/sht-5-fit.spec.ts`, `src/core/sheets.test.ts` (`fitSheet`, 7 pt threshold), `src/features/sheets/controller.test.ts`. Since Phase 4 the fit leaves room for the title strip along the bottom |
| SHT-6 | Crossing elements: clipped in PDF, dimmed on canvas, flagged in preview | 3, 5 | done | Dimmed on the canvas and reported in the sheet list (Phase 3): `tests/e2e/sht-6-crossing.spec.ts` (overlay pixels), `src/core/sheets.test.ts` (inside, outside, straddling, rotated). PDF clipping and the preview flags (Phase 5): `tests/e2e/rev-2-preview.spec.ts` (listed, outlined, cut off at the page's edge, "Show on canvas"), `src/pdf/geometry.test.ts`, `src/features/revisions/controller.test.ts` ("lists what crosses") |

## 4.5 Title strip and stamp

| ID | Summary | Phase | Status | Verified by |
| --- | --- | --- | --- | --- |
| TTL-1 | Locked auto-filled strip: none, minimal, minimal + revision table | 4 | done | `tests/e2e/ttl-1-title-strip.spec.ts` (placed, moved and resized with the sheet, cannot be selected or moved, put back when changed, variants, project default), `src/smart/titleStrip.test.ts`, `src/smart/stripRule.test.ts` (idempotence as a property test), `src/core/strip.test.ts`. In plain Excalidraw: `tests/e2e/exp-4-plain-excalidraw.spec.ts`. Real rows in the revision table: Phase 5 |
| TTL-2 | Fields; number omitted if blank; project omitted in Unfiled | 4 | done | `tests/e2e/ttl-1-title-strip.spec.ts` ("filled in from the board", "renaming the board", "X of Y", "project and number", "long title"), `src/smart/titleStrip.test.ts` (omitted fields close up, wrapping and cutting). Revision and date show "–" and today's date until Phase 5 supplies the issued values |
| TTL-3 | Author asked once, optional, device only | 4 | done | `tests/e2e/ttl-3-author.spec.ts`, `src/features/sheets/controller.test.ts`, `src/core/strip.test.ts` (`normaliseAuthor`). Device only: the name is a `settings` row and the egress guard is on for every spec |
| TTL-4 | Compact movable stamp on PDF-background sheets | 7 | done | `tests/e2e/in-3-background.spec.ts` (a stamp and no strip; dragged within its sheet, snaps back when dropped outside, edited text put back; issued page shows the revision), `src/smart/stampRule.test.ts` (place, clamp, number left out when blank, idempotence) |

## 4.6 Document identity

| ID | Summary | Phase | Status | Verified by |
| --- | --- | --- | --- | --- |
| DOC-1 | One title, one optional number, one revision sequence per board | 1, 2, 5 | done | Phase 1: the title, `tests/e2e/sto-1-persistence.spec.ts` ("DOC-1: a board has a title"). Phase 2: the number, `tests/e2e/doc-1-identity.spec.ts` ("DOC-1"). Revision sequence (Phase 5): `tests/e2e/rev-3-labels.spec.ts` (labels unique per board; a moved board keeps its own sequence). Confirmed in the Phase 12 audit |
| DOC-2 | Project number prefix; next free number suggested | 2 | done | `tests/e2e/doc-1-identity.spec.ts` ("DOC-2"), `src/core/numbering.test.ts` |
| DOC-3 | Duplicate number warns, does not block | 2 | done | `tests/e2e/doc-1-identity.spec.ts` ("DOC-3"), `tests/e2e/org-2-move.spec.ts` ("ORG-3"), `src/core/numbering.test.ts` |

## 4.7 Revisions

| ID | Summary | Phase | Status | Verified by |
| --- | --- | --- | --- | --- |
| REV-1 | Live draft; issue freezes the whole board | 5 | done | `tests/e2e/rev-1-issue.spec.ts` (the frozen board is a whole drawing file; cancelling stores nothing), `src/storage/revisionsRuntime.test.ts` ("issuing a revision", atomic under failure), `src/features/revisions/controller.test.ts` |
| REV-2 | Needs a sheet; preview of the generated PDF with crossings flagged | 5, 6 | done | Phase 5: `tests/e2e/rev-1-issue.spec.ts` (no sheet offers Fit; the preview has one page per sheet), `tests/e2e/rev-2-preview.spec.ts`, `src/features/revisions/controller.test.ts` ("the preview"). Phase 6: the page content is vector and text, and the preview has page navigation and zoom with 44 px targets (`tests/e2e/rev-2-preview.spec.ts` "goes from page to page and enlarges", `src/features/revisions/previewZoom.test.ts`) |
| REV-3 | Schemes A-B-C, 0-1-2, P1-P2, custom; duplicates blocked | 2, 5 | done | Phase 2: the scheme functions and the project setting, `src/core/revisions.test.ts`, `tests/e2e/org-1-tree.spec.ts` ("a project's settings"). Used when issuing (Phase 5): `tests/e2e/rev-3-labels.spec.ts` (suggested, editable, duplicate and blank refused), `src/core/revisions.test.ts` (`labelProblem`, `normaliseLabel`), `src/storage/revisionsRuntime.test.ts` (duplicate refused in storage) |
| REV-4 | Label, date, description; PDF generated and stored at issue | 5 | done | `tests/e2e/rev-1-issue.spec.ts` (the stored PDF opens in pdf.js; one image is one `blobs` row across draft and revisions), `src/storage/revisionsRuntime.test.ts`, `src/core/revisions.test.ts` (`isRevisionDate`) |
| REV-5 | Issued content immutable; description editable | 5 | done | `tests/e2e/rev-3-labels.spec.ts` ("the description can be corrected"), `tests/e2e/rev-7-read-only.spec.ts` (nothing is written from the read-only view), `src/storage/revisionsRuntime.test.ts` |
| REV-6 | Withdraw latest only; to Trash 30 days; label freed | 5 | done | `tests/e2e/rev-6-withdraw.spec.ts`, `src/storage/revisionsRuntime.test.ts` ("withdrawing"), `src/core/revisions.test.ts` (`withdrawnRestoreProblem`) |
| REV-7 | Old revisions open read-only; stored PDF exportable | 5 | done | `tests/e2e/rev-7-read-only.spec.ts` (cannot be edited; exported bytes equal the stored PDF), `src/features/revisions/controller.test.ts` ("byte for byte") |
| REV-8 | Restore into this board; open as new board | 5 | done | `tests/e2e/rev-8-restore.spec.ts`, `src/storage/revisionsRuntime.test.ts` ("restoring an old revision") |
| REV-9 | "Draft – changes since Rev X"; DRAFT mark on PDFs | 5 | done | `tests/e2e/rev-1-issue.spec.ts` (no banner after issue or reload, banner after a change, DRAFT text on every exported page), `src/pdf/document.test.ts` ("DRAFT"), `src/features/revisions/controller.test.ts` ("Export PDF"); an empty list of bound elements is not a change, and revisions hashed before that rule still match (D-046, `src/storage/revisionsRuntime.test.ts`, `src/core/draftContent.test.ts`) |
| REV-10 | Moved board keeps labels and its own sequence | 5 | done | `tests/e2e/rev-3-labels.spec.ts` ("REV-10"), `src/core/revisions.test.ts`, `src/storage/revisionsRuntime.test.ts` ("a board that moves") |

## 4.8 PDF export

| ID | Summary | Phase | Status | Verified by |
| --- | --- | --- | --- | --- |
| OUT-1 | Vector where it matches; raster per element otherwise; text always real | 6 | done | `tests/golden/golden.spec.ts` (18 scenes: every line of text is real text with the canvas's line breaks; pictures only where `src/pdf/fidelity.ts` says why), `src/pdf/document.test.ts` (a raster element leaves its neighbours vector, by the operator stream; pictures embedded once per document; text under a picture), `src/pdf/fidelity.test.ts`, `src/pdf/text/subset.test.ts` and `textEmitter.test.ts` (font metric test, every bundled font file), `tests/e2e/out-1-vector-pdf.spec.ts` (issued PDF: `vector-1`, lines extracted with pdf.js, no picture; emoji text is one picture with its text), `tests/e2e/prv-2-offline.spec.ts` (PDF with text made offline), `tests/e2e/perf.spec.ts` (3 sheets and 500 shapes within 5 s) |
| OUT-2 | One page per sheet, in order, on white | 5 | done | `src/pdf/document.test.ts` (pages, order, exact sizes in points, sheets at a scale other than 1), `tests/e2e/rev-1-issue.spec.ts` (two sheets, two pages at their paper sizes; white page) |
| OUT-3 | File name and PDF properties from number, revision, title | 5 | done | `src/core/fileName.test.ts` (with and without number, characters Windows forbids, a very long title), `src/pdf/document.test.ts` ("properties"), `tests/e2e/rev-1-issue.spec.ts` (the name the file is saved under, the Title property) |
| OUT-4 | Casual export for boards without sheets | 6 | done | `src/core/casualExport.test.ts` (what prints for each scope, the page around it), `src/features/revisions/controller.test.ts` ("casual export"), `tests/e2e/out-4-casual-export.spec.ts` (fit everything, the selection alone, a sketch larger than the paper, "Fit a sheet instead", nothing stored) |
| OUT-5 | PDF closely matches the canvas; match wins over vector | 6 | done | `tests/golden/golden.spec.ts` with the frozen limits of `tests/golden/thresholds.ts` (differing pixels, largest patch, amount drawn per element, text origin within 0.5 pt), `tests/golden/defects.spec.ts` (the suite fails for fifteen seeded defects), `tests/golden/compare.test.ts`, `tests/e2e/out-1-vector-pdf.spec.ts` (text where the canvas has it, on both browsers) |

## 4.9 PDF page insert

| ID | Summary | Phase | Status | Verified by |
| --- | --- | --- | --- | --- |
| IN-1 | Pick a PDF, rendered on device, choose pages from thumbnails | 7 | done | `tests/e2e/in-1-insert.spec.ts` (picker, drop, password and damaged files; opened from the toolbar's More tools menu, D-115), `src/excalidraw/moreToolsMenu.test.ts`, `tests/e2e/prv-1-egress.spec.ts` (no off-origin request during an insert, pdf.js reads only the app's files), `tests/e2e/prv-2-offline.spec.ts` (insert offline, pdf.js assets precached), `scripts/check-size.ts` (pdf.js not in the shell or editor chunks) |
| IN-2 | Reference image mode (default), centred, 60–70 % of view, in a row | 7 | done | `tests/e2e/in-1-insert.spec.ts` (two images in a row, centred, 55–75 % of the view), `src/core/pdfInsert.test.ts` (reference layout), `tests/golden/golden.spec.ts` (scene `pdf-reference-images`) |
| IN-3 | Sheet background mode, exact page size, locked background, stamp | 7 | done | `tests/e2e/in-3-background.spec.ts` (paper within 1 pt of the page, locked background, stamp, no strip; a page of no named size gives a sheet and an issued PDF page of exactly that size; issued page holds background and mark-up), `src/smart/sheetOps.test.ts`, `src/smart/stampRule.test.ts` (background rule), `tests/golden/golden.spec.ts` (scene `pdf-sheet-background`) |
| IN-4 | Dialog remembers last mode | 7 | done | `tests/e2e/in-1-insert.spec.ts` ("the dialog reopens in the last-used mode"), `src/core/pdfInsert.test.ts` (`parseInsertMode`) |
| IN-5 | Sharp up to A3 and for crops; identical images stored once | 1, 7 | done | Phase 1: stored once, `tests/e2e/sto-1-persistence.spec.ts`, `src/storage/storageRuntime.test.ts`. Phase 7: `src/core/pdfInsert.test.ts` (300 DPI for A4, about 294 for A3), `tests/e2e/in-1-insert.spec.ts` (a page goes in as a PNG at 300 DPI), `tests/e2e/in-3-background.spec.ts` (the same page twice stores one picture) |
| IN-6 | Draw a region; only it is inserted, sharp | 7 | done | `tests/e2e/in-6-crop.spec.ts` (only the region, at no less than 290 DPI; a region of A0 as sharp as one of A4, no warning; a region as a sheet background), `src/core/pdfInsert.test.ts` |
| IN-7 | A2 and larger whole pages at capped sharpness, with warning | 7 | done | `src/core/pdfInsert.test.ts` (208/147/104 DPI for A2/A1/A0; warning by page size in either orientation, in both modes, not for crops; never over the pixel budget), `tests/e2e/in-6-crop.spec.ts` (warning shown for an A1 page, not for its region) |

## 4.10 Annotation tools and libraries

| ID | Summary | Phase | Status | Verified by |
| --- | --- | --- | --- | --- |
| ANN-1 | Dimension line, leader, revision cloud, numbered balloon | 10 | done | `src/smart/annotations.test.ts` (cloud: closed, constant scallop size, count in proportion, stable, regenerated on a stretch; balloon numbering: sequence, gap, renumber, manual override, paste; dimension, leader), `tests/e2e/ann-1-annotations.spec.ts` (dimension "1200" bound and moving with its arrow; leader grouped and moving together; cloud at double width keeps its scallop size; balloons 1, 2, 3 → 1, 3, 4 → Renumber 1, 2, 3; typed-over number kept; copies; one undo step each; shortcuts and tool lock; touch; 44 px buttons), golden scenes `annotations-clean` and `annotations-hand-drawn` (dimension and leader text found as text) |
| ANN-2 | Grid and snap | 10 | done | `tests/e2e/ann-1-annotations.spec.ts` ("ANN-2: grid and snap": toggles on Excalidraw's grid and snapping, kept per device across a reload; a cloud drawn on the grid lands on it), `tests/e2e/ann-2-drawing-aids.spec.ts` (D-110, D-111: line, arrow and dimension ends catch on a box's corners and middles and on a line's end, with a mark; Shift holds lines, arrows, dimensions and leaders level or upright; both together), `src/core/drawingAids.test.ts` |
| ANN-3 | Custom features are ordinary shapes with metadata | 3, 4, 7, 10 | done | Framework and sheets (Phase 3): `src/core/triyaMeta.test.ts`, `src/smart/reconcile.test.ts` (idempotent, leaves other elements alone), `src/smart/runner.test.ts`, `tests/e2e/sht-1-place.spec.ts` (nothing of the reconciler in the undo history), `tests/e2e/exp-4-plain-excalidraw.spec.ts`. Annotations (Phase 10): `src/smart/annotations.test.ts` (reconcile idempotent with all four kinds, 300 random boards), `tests/e2e/ann-3-plain-excalidraw.spec.ts` (all four open in bare Excalidraw as arrows, a line, ellipses and text, nothing locked, metadata kept, no errors) |
| LIB-1 | Bundled generic starter library | 11 | done | `scripts/starter-library/starter.test.ts` (the bundled file holds the nine items of `items.ts`, named, clean style, one group each, no pictures), `tests/e2e/lib-1-starter.spec.ts` (Excalidraw's own reader takes the file: nine named items; Starter shows nine, the north arrow is placed as a grouped copy; a starter item can be copied, not deleted or renamed; 44 px targets), golden scene `library-starter` |
| LIB-2 | Personal library; import/export; Excalidraw libraries importable | 11 | done | `tests/e2e/lib-2-personal.spec.ts` (Add selection → My library, after a reload and on another board; named after its text; delete → Trash → restore; export → import in a fresh profile, same items; an Excalidraw-made fixture adds its items, again adds nothing; a drawing is refused; a library file dropped on the board and Excalidraw's own "Add to library" land in My library), `src/core/library.test.ts`, `src/storage/libraryRuntime.test.ts`, `src/features/library/controller.test.ts`, `src/excalidraw/library.test.ts`, lockdown in `tests/e2e/prv-1-lockdown.spec.ts` (no browse or publish, stock panel never shown) and `tests/e2e/prv-1-egress.spec.ts` (library open, an item placed) |

## 4.11 Storage and backup

| ID | Summary | Phase | Status | Verified by |
| --- | --- | --- | --- | --- |
| STO-1 | Browser storage is the single source of truth | 1 | done | `tests/e2e/sto-1-persistence.spec.ts`, `src/storage/storageRuntime.test.ts`, `src/features/board/draftSaver.test.ts`, `src/core/autosave.test.ts`, `src/core/draftContent.test.ts` |
| STO-2 | Optional linked folder with one-way mirror (Chrome, Edge) | 9 | done | `tests/e2e/sto-2-mirror.spec.ts` (first write equals a zip of everything; an edit, a revision, a rename and move, a delete and Empty Trash; paused and refused permission; two windows; nothing while a pointer is down; import from a folder; absent on `webkit-ipad`), `src/mirror/job.test.ts` (incl. a failure mid-run and repair), `src/core/mirror.test.ts`, `src/format/directoryWriter.test.ts`, `src/format/readFolder.test.ts`, start-up with a mirror linked in `tests/e2e/perf.spec.ts` |
| STO-3 | Backup status always visible; reminder; firmer on iPad | 8, 9 | done | Phase 8 (zip backups): `tests/e2e/sto-3-backup.spec.ts` (never → changes → backed up → changes; reminder after seven days with a mocked clock, daily after "Later", install guidance on `webkit-ipad`), `src/core/backup.test.ts`, `src/storage/backupRuntime.test.ts`. The mirror's part of the status (Phase 9): `tests/e2e/sto-2-mirror.spec.ts` (backed up after each run, paused, problem, iPad without a mirror) |
| STO-4 | Personal library in mirrors and backups | 11 | done | `tests/e2e/sto-4-library-backup.spec.ts` (a library change flips the backup status; a full backup holds `library.excalidrawlib`; a full import in a fresh profile merges it, twice adds nothing; the mirror rewrites `library.excalidrawlib`), `src/format/roundTrip.test.ts` ("the personal library in backups"), `src/mirror/job.test.ts` (a library change writes only the library file), `src/format/dataFormatDoc.test.ts`, `src/storage/trashRuntime.test.ts` (a blob used only by a library item survives garbage collection) |
| STO-5 | Storage meter; warning and critical levels | 8 | done | `tests/e2e/sto-5-storage.spec.ts` (mocked estimate: warning at 70 %; at 90 % PDF insert and issue refused with "Empty Trash" first while drawing, export and backup work; no quota never blocks), `src/core/backup.test.ts` (levels, wording), `src/storage/backupRuntime.test.ts` (`storageGate`) |
| STO-6 | One editor per board; read-only second window; take over | 1 | done | `tests/e2e/sto-6-one-editor.spec.ts`, `src/storage/boardLock.test.ts` |
| STO-7 | Format upgrade keeps old data until the new copy is verified | 1, 12 | done | Phase 1: the framework, proven with a synthetic upgrade, `src/storage/migrate.test.ts`. Rehearsal on real data (Phase 12): `tests/e2e/sto-7-upgrade.spec.ts` loads storage captured from the Phase 2 build (`tests/fixtures/phase-2-database/`) and opens it in this build: every record unchanged, tree and folds as left, boards with their picture open and take edits, the Trash entry restores |

## 4.12 Export and import

| ID | Summary | Phase | Status | Verified by |
| --- | --- | --- | --- | --- |
| EXP-1 | Zip and mirror share one open format | 8, 9 | done | Phase 8 (the format and the zip): `src/format/dataFormatDoc.test.ts` (the writer's tree and every JSON file match DATA-FORMAT.md), `src/core/dataFormat.test.ts` (naming, plans, version check). The mirror (Phase 9): `tests/e2e/sto-2-mirror.spec.ts` ("the first full write holds the same files as a zip of everything"). Confirmed in the Phase 12 audit |
| EXP-2 | Export at any level | 8 | done | `tests/e2e/exp-2-export.spec.ts` (board, folder, project and everything each give exactly their subtree; save picker), `src/core/dataFormat.test.ts` (plans per scope), `src/format/streaming.test.ts` (300 MB export under a fixed memory ceiling) |
| EXP-3 | Import always copies, never merges | 8 | done | `tests/e2e/exp-3-import.spec.ts` (summary, then a copy beside the original; foreign and newer zips refused, nothing changes), `src/format/roundTrip.test.ts` (round trip with new ids and byte-identical PDFs, two imports give two copies, newer version, partial and damaged zips, a failed write leaves nothing) |
| EXP-4 | Boards open sensibly in plain Excalidraw | 3, 4, 8, 10 | done | Sheets (Phase 3): `tests/e2e/exp-4-plain-excalidraw.spec.ts` (named frames, all content, metadata kept, no errors in the bench page). Exports (Phase 8): the same spec loads every `.excalidraw` of an export, draft and frozen revision, in the bench page and checks its picture is drawn. Annotations (Phase 10): `tests/e2e/ann-3-plain-excalidraw.spec.ts`. Confirmed in the Phase 12 audit |
| EXP-5 | Plain `.excalidraw` opens as a new board in Unfiled | 2 | done | `tests/e2e/exp-5-open-file.spec.ts`, `src/core/drawingFile.test.ts`, `src/storage/organise.test.ts` (`importScene`) |
| EXP-6 | Paste from excalidraw.com | 2 | done | `tests/e2e/exp-6-clipboard.spec.ts`. A paste from the real site is checked at gate M1 |

## 4.13 – 4.16

| ID | Summary | Phase | Status | Verified by |
| --- | --- | --- | --- | --- |
| SRCH-1 | Search titles, numbers, canvas text of current drafts | 2 | done | `tests/e2e/srch-1-search.spec.ts`, `src/core/search.test.ts` |
| TRASH-1 | Deleted items recoverable for 30 days | 2, 5 | done | Phase 2: boards, folders and projects, `tests/e2e/trash-1-trash.spec.ts` ("TRASH-1"), `src/storage/trashRuntime.test.ts`, `src/core/trash.test.ts`. Replaced drafts and withdrawn revisions (Phase 5): `tests/e2e/rev-6-withdraw.spec.ts`, `tests/e2e/rev-8-restore.spec.ts`, `src/storage/revisionsRuntime.test.ts`, `src/storage/trashRuntime.test.ts` |
| TRASH-2 | Permanent deletion only by emptying Trash or expiry | 2 | done | `tests/e2e/trash-1-trash.spec.ts` ("TRASH-2", and Empty Trash under "TRASH-1"), `src/storage/trashRuntime.test.ts` (expiry, blob garbage collection, failure in mid-purge), `src/core/trash.test.ts` |
| PRV-1 | No user content over the network; removed features | 0 | done | `tests/e2e/prv-1-egress.spec.ts`, `tests/e2e/prv-1-lockdown.spec.ts`, the egress guard in `tests/e2e/fixtures.ts` (on for every spec), `config/csp.test.ts`, `src/excalidraw/lockdown.test.ts`, `src/excalidraw/fontSources.test.ts` |
| PRV-2 | Installable, fully usable offline after first load | 0, 12 | done | `tests/e2e/prv-2-offline.spec.ts`, `tests/e2e/update-prompt.spec.ts` ("Reload to update" across two builds keeps a change made a moment before), `tests/e2e/prv-2-installable.spec.ts` (Chrome reports no installability errors; Phase 12, in place of the Lighthouse PWA audit, D-041), `config/manifest.test.ts`, install offer and iPad guidance in `tests/e2e/prv-3-about.spec.ts` |
| PRV-3 | Feedback through the user's own email | 12 | done | `tests/e2e/prv-3-about.spec.ts` (canvas menu, home and About hand a `mailto:` link to the email program and make no request; a build without `VITE_FEEDBACK_EMAIL` shows no feedback anywhere), `src/core/feedback.test.ts`. The address itself is an Actions variable set by Shubham (M4) |
| PERF-1 | Never slower than excalidraw.com | 0, 12 | done | Harness (Phase 0): `tests/e2e/perf.spec.ts`, `scripts/check-size.ts`; still passing with storage on (Phase 1). A second check opens a stored board with three sheets and 500 shapes against the same drawing in plain Excalidraw (Phase 3). Phase 12: drawing and panning on a board of 1,000 elements, frame time against plain Excalidraw within 10 % (`tests/e2e/perf.spec.ts`, `MAX_DRAWING_WORK_RATIO_VS_PLAIN_EXCALIDRAW`), measured once the app's offline copy is saved (D-043); app shell 83.6 of 85 kB after moving the board tools out of it |

## Outside section 4

| Source | Summary | Phase | Status | Verified by |
| --- | --- | --- | --- | --- |
| PRD §2 | Tablet five-flow acceptance test | 12 | done | `tests/e2e/tablet-five-flows.spec.ts` (iPad WebKit, finger and pen, any key press fails the test), `tests/e2e/tablet-touch-audit.spec.ts` (44 px targets, dialogs fit 768×1024 both ways). On a real iPad with a pencil: M4 |
| PRD §2 | Phone shows a notice; no phone layout | 0, 12 | done | Notice (Phase 0): `tests/e2e/phone-notice.spec.ts`, `src/core/viewport.test.ts`. Phase 12: every iPad size in both orientations gets the app, the notice is short and has no controls (same spec) |
| PRD §2 | English only | all | done | No translation layer; every string is English (Phase 12 audit) |
| PRD §8 | MIT licence, open source, self-hostable | 0, 12 | done | `LICENSE`, About shows "MIT licence" and the source link (`tests/e2e/prv-3-about.spec.ts`), `README.md` (self-host, browsers, privacy, limits), `CONTRIBUTING.md`, `THIRD-PARTY-NOTICES.md` kept current by `scripts/notices.test.ts`. Installable: `tests/e2e/prv-2-installable.spec.ts` |
| PRD §9 | Zero unrecoverable data-loss incidents | all | manual | Storage, Trash and migration tests, `tests/e2e/sto-7-upgrade.spec.ts`, "Reload to update" saves first (`tests/e2e/update-prompt.spec.ts`). An outcome measured after release |

## Beyond the PRD: 1.1

Work Shubham asked for on 2026-12-14 that the PRD does not list. Defined in
[REDESIGN.md](REDESIGN.md) §8; the PRD stays as it is and wins where the two touch.

| ID | Summary | Phase | Status | Verified by |
| --- | --- | --- | --- | --- |
| UI-1 | One token set bound to Excalidraw's variables; no look values outside it | 13 | done | `scripts/lint-css-tokens.ts` + `scripts/cssTokens.test.ts`, `src/ui/tokens.test.ts`, `tests/e2e/ui-tokens.spec.ts` (D-051) |
| UI-2 | Shared component kit used by every Triya Board screen | 13 | in progress | Phase 13: the kit (`src/ui/kit/`), `src/ui/kit/logic.test.ts`, `src/ui/kit/layers.test.ts`, `src/ui/icons.test.ts`, the gallery `tests/e2e/ui-gallery.spec.ts` (touch sizes, keys, menu, toasts). Screens adopt it in Phases 14–21 |
| UI-3 | 36 px controls with a mouse, 40 px fields, 44 px by touch (Q1) | 13 | done | `tests/e2e/ui-tokens.spec.ts` ("UI-3", both projects), `src/ui/tokens.test.ts`, `minTarget` in `tests/e2e/touchAudit.ts` (D-050) |
| UI-4 | No overlap between surfaces at the seven viewports, any panel state, long titles | 13, 14, 15, 21 | done | Phase 13: toasts against Excalidraw's toolbar, menu, bottom row, the board bar and the annotation tools, 70-character title, `tests/e2e/ui-zones.spec.ts`; layout tokens in `src/ui/tokens.css`. Phase 14: the document island, PDF menu, view group, rail, first-use cue and instruction line against Excalidraw's controls at the seven viewports, with the sidebar open and docked (`tests/e2e/ui-zones.spec.ts`, D-055). Phase 15: the dock on every tab, over the canvas and pinned, the rail 12 px left of a docked dock at the seven viewports (`tests/e2e/ui-zones.spec.ts`, D-061). Phase 21: the Explorer beside the canvas at the seven viewports, with a toast and Excalidraw's shape properties (D-090) |
| UI-5 | Document island: Home, breadcrumb, number and title, status with save popover | 14 | done | `tests/e2e/ui-5-document-island.spec.ts`, `tests/e2e/sto-6-one-editor.spec.ts` (D-055, D-056) |
| UI-6 | PDF output menu top-right; view group bottom-right | 14 | done | `tests/e2e/ui-6-output-view.spec.ts` (also: each control's tooltip says what it does, D-113), `tests/e2e/can-2-style.spec.ts`, `tests/e2e/tablet-touch-audit.spec.ts` (D-055) |
| UI-7 | Annotation rail: Excalidraw look, one active tool, tooltips, instruction line | 14 | done | `tests/e2e/ui-7-rail.spec.ts`, `tests/e2e/ui-tokens.spec.ts`, `src/smart/annotations.test.ts` (`renumberCount`) (D-058) |
| UI-8 | Main menu: icons, groups, named; "Reset the canvas" removed (Q7) | 14 | done | `tests/e2e/ui-8-menu.spec.ts`, `tests/e2e/prv-1-lockdown.spec.ts` (D-057) |
| UI-9 | Toasts bottom-centre, with action and Undo | 13, 14 | in progress | Phase 13: bottom-centre toasts with an action, polite live region, errors stay (`tests/e2e/ui-zones.spec.ts`, `tests/e2e/ui-gallery.spec.ts`). Phase 14: editor toasts move above the annotation instruction line (`tests/e2e/ui-zones.spec.ts`). Undo on tree changes: Phase 16 |
| UI-10 | First-use cue on a blank board | 14 | done | `tests/e2e/ui-10-first-use.spec.ts` (D-059) |
| UI-11 | One dock with one active view; pin; Escape order and focus | 15 | done | `src/excalidraw/Dock.tsx`, `dock.ts` (`dock.test.ts`), `tests/e2e/ui-11-dock.spec.ts` (the cycle pinned and unpinned, Escape order, focus back to the launcher, scroll kept), D-060, D-062, D-064 |
| UI-12 | Sheets tab: one entry, paper chips with picture, strip inheritance | 15 | done | `src/features/sheets/SheetsTab.tsx`, `StripSection.tsx`, `src/ui/PaperFields.tsx`, `labels.ts` (`labels.test.ts`), `tests/e2e/ui-12-sheets-tab.spec.ts`, `sht-5-fit.spec.ts`, `ttl-1-title-strip.spec.ts`, D-063 |
| UI-13 | Library tab: starter first when empty; Add selection needs a selection | 15 | done | `src/features/library/LibraryUi.tsx`, `tests/e2e/ui-11-dock.spec.ts` (UI-13) |
| UI-14 | One dialog layout; accessible roles; nothing truncated | 13, 15 | done | Phase 13: every dialog (`src/ui/kit/Dialog.tsx`), `tests/e2e/ui-dialogs.spec.ts` (Move dialog regression), radio groups in the kit (`tests/e2e/ui-gallery.spec.ts`), D-053. Phase 15: paper, orientation, strip and PDF insert mode as radio groups by role, and no label cut off in the dock or its dialogs at the seven viewports (`tests/e2e/ui-12-sheets-tab.spec.ts`); the paper, author and PDF insert dialogs on the kit |
| UI-15 | Output readiness: one check, Download draft PDF vs Issue revision…, issue review | 20 | planned | |
| UI-16 | Revisions tab: history rows, Working draft, Download issued PDF | 20 | planned | |
| UI-17 | Save and backup popover; backup dialog; Import menu; Reconnect | 20 | planned | |
| UI-15 | Output readiness: one check, Download draft PDF vs Issue revision…, issue review | 20 | done | `src/core/readiness.test.ts`, `src/features/revisions/controller.test.ts` (no-sheet issue continues, draft preview, toasts), `tests/e2e/ui-15-output.spec.ts`, `tests/e2e/ui-6-output-view.spec.ts`, `tests/e2e/rev-1-issue.spec.ts`, `tests/e2e/out-4-casual-export.spec.ts`, `tests/e2e/sto-5-storage.spec.ts` (D-085, D-086) |
| UI-16 | Revisions tab: history rows, Working draft, Download issued PDF | 20 | done | `tests/e2e/ui-16-revisions.spec.ts`, `tests/e2e/rev-6-withdraw.spec.ts`, `tests/e2e/rev-7-read-only.spec.ts`, `src/storage/revisionsRuntime.test.ts` (sheet count) (D-087) |
| UI-17 | Save and backup popover; backup dialog; Import menu; Reconnect | 20 | done | `tests/e2e/ui-17-backup.spec.ts`, `tests/e2e/ui-5-document-island.spec.ts`, `tests/e2e/sto-2-mirror.spec.ts`, `src/core/backup.test.ts` (sentences) (D-088) |
| UI-18 | Home: header, two panes, one collection with views, cards and register, search detail, filters, theme switch | 19 | done | `tests/e2e/ui-18-home.spec.ts`, `src/core/collection.test.ts`, `src/core/theme.test.ts`, `src/storage/explorer.test.ts` (latest issues); HOME-1, SRCH-1, TRASH and PRV-3 specs updated (D-080 to D-083) |
| UI-19 | Board thumbnails stored on the device only (Q6) | 18 | done | Phase 18 makes and stores them: `tests/e2e/ui-19-thumbnails.spec.ts`, `src/storage/thumbnailsRuntime.test.ts`, `src/format/thumbnailsExcluded.test.ts`, `src/features/thumbnails/*.test.ts`, `src/core/thumbnails.test.ts` (D-075). Home shows them from Phase 19 |
| UI-20 | No blank screen and no theme flash at start-up | 13 | done | `tests/e2e/ui-startup.spec.ts`, `src/ui/themeCopy.test.ts` (D-052) |
| UI-21 | Light and dark parity, AA contrast, 200 % zoom, reduced motion | 13, 22 | in progress | Phase 13: tokens for both themes, AA checked in `src/ui/tokens.test.ts`, reduced motion zeroes the motion tokens, dark islands in `tests/e2e/ui-tokens.spec.ts`. 200 % zoom: Phase 22 |
| UI-22 | Keyboard shortcuts panel, including the annotation tools | 22 | planned | |
| TREE-1 | Explorer rows, chips, counts, highlight, sort switch | 16 | done | `src/core/explorer/explorer.test.ts` (sort, filter), `src/core/tree.test.ts` (empty places), `tests/e2e/tree-6-keyboard.spec.ts` ("TREE-1"), `tests/e2e/tree-desktop.spec.ts` ("TREE-1": a click chooses, the chevron folds; empty folders, indent guides), chips by `revisions.latestLabels()` (`src/storage/explorer.test.ts`), D-065, D-069, D-048 |
| TREE-2 | Inline create and rename; visible New board per project | 16 | done | `tests/e2e/tree-2-inline.spec.ts` (keyboard only, touch only, rename, New board per project), `tests/e2e/tree-desktop.spec.ts` ("TREE-2": New folder twice makes siblings, on Home and beside the canvas), D-068, D-048 |
| TREE-3 | Multi-select by mouse, keyboard and touch | 16 | done | `src/core/explorer/explorer.test.ts` (selection), `tests/e2e/tree-3-select-move.spec.ts` (Ctrl-click; select mode on the iPad) |
| TREE-4 | Move many in one transaction, clash warning, Undo | 16 | done | `src/storage/explorer.test.ts` (one transaction, failure half-way, stale target, put back), `src/core/explorer/explorer.test.ts` (move plans), `tests/e2e/tree-3-select-move.spec.ts`, D-066 |
| TREE-5 | Move many to the Trash in one transaction, Undo, the 30-day period stated | 16 | done | `src/storage/explorer.test.ts` (trashMany, restoreMany), `tests/e2e/tree-5-trash.spec.ts`, `tests/e2e/tree-6-keyboard.spec.ts` (Delete, Ctrl+Z), D-066 |
| TREE-6 | Keyboard: ARIA tree pattern, cut and paste | 16 | done | `src/core/explorer/explorer.test.ts` (keyboard reducer), `tests/e2e/tree-6-keyboard.spec.ts`, `tests/e2e/tree-3-select-move.spec.ts` (Ctrl+X, Ctrl+V) |
| TREE-7 | Row menu by right-click, "…" and long-press | 16 | done | `tests/e2e/tree-2-inline.spec.ts` ("TREE-7": right-click, long press on the iPad), Shift+F10 in `tree-6-keyboard.spec.ts`, touch audit in `tablet-touch-audit.spec.ts`, `tests/e2e/tree-desktop.spec.ts` ("TREE-7": the menu at the pointer, the empty space's New menu), D-048 |
| TREE-8 | Filter and type-ahead | 16 | done | `src/core/explorer/explorer.test.ts` (filter, type-ahead), `tests/e2e/tree-6-keyboard.spec.ts` |
| TREE-9 | Drag and drop by mouse, finger and pencil | 17 | done | `src/features/explorer/dragGesture.test.ts` (thresholds, long press, cancel paths, edge scrolling), `tests/e2e/tree-9-drag.spec.ts` (mouse on the desktop, finger only on the iPad: into another project with the clash warning and Undo, a folder with its contents, into its own child refused, hover to open, edge scrolling, Esc and drops outside), `tests/e2e/tree-desktop.spec.ts` ("TREE-9": onto the empty space to the top of the project, onto its own row quietly), D-070, D-048 |
| TREE-10 | Drop a `.excalidraw` file on a folder to import it there | 17 | done | `tests/e2e/tree-9-drag.spec.ts` ("TREE-10": on a folder, then beside the tree to Unfiled), `src/storage/organise.test.ts` (import into a place; a place gone is refused), D-071 |
| TREE-11 | Live tree across windows | 16 | done | `tests/e2e/tree-11-live.spec.ts`, D-069 |
| TREE-12 | 5 000 boards stay responsive | 16 | done | `src/core/explorer/explorer.test.ts` ("scale": 5 000 boards, 1 000 folders, 20 deep), virtual rows from 200 (D-065) |
| TREE-13 | Duplicate board (Q4) | 16 | done | `src/storage/explorer.test.ts` (duplicate), `tests/e2e/tree-3-select-move.spec.ts` ("TREE-13"), D-068 |
| TREE-14 | Explorer in the editor, breadcrumb reveal, quick open (Q5) | 21 | done | `tests/e2e/tree-14-explorer-editor.spec.ts`, `tests/e2e/ui-zones.spec.ts` ("the Explorer beside the canvas"), `src/core/quickOpen.test.ts`, D-090 … D-093 |
| TREE-15 | New project: name first, drawing defaults with a live sample; Move dialog fixed and offers New folder | 16 | done | `tests/e2e/tree-2-inline.spec.ts` (project dialog), `tests/e2e/tree-3-select-move.spec.ts` ("TREE-15"), `tests/e2e/ui-dialogs.spec.ts` (Move dialog regression) |
| HELP-1 | Triya Board's own help page at `/help/`, opened in a new tab, with pictures; works offline; requests nothing from another origin | help | done | `src/ui/helpPage.test.ts` (sections, contents, links, pictures, no off-origin loads), `src/core/help.test.ts`, `tests/e2e/help-1-page.spec.ts` (every section and picture, a section by address, theme, offline after one visit; egress guard on the new tab) (D-100) |
| HELP-2 | One help button in the editor (Excalidraw's "?" hidden): Triya Board help, Keyboard shortcuts (Excalidraw's own help, for reference), Report bugs, About; also in the canvas menu, Home and About | help | done | `tests/e2e/help-1-page.spec.ts` (HELP-2), `tests/e2e/ui-8-menu.spec.ts`, `tests/e2e/prv-1-lockdown.spec.ts`, `tests/e2e/prv-1-egress.spec.ts`, `tests/e2e/ui-zones.spec.ts`, `tests/e2e/ui-6-output-view.spec.ts`, `tests/e2e/tablet-touch-audit.spec.ts` (D-101) |
| HELP-3 | "Send feedback" is "Report bugs", in the app and on the help page; subject "Triya Board bug report" | help | done | `tests/e2e/prv-3-about.spec.ts`, `src/core/feedback.test.ts`, `tests/e2e/help-1-page.spec.ts` (the page's link matches the build's address) (D-100, D-101) |
| HELP-4 | The help page's pictures are made by a script from the app itself | help | done | `npm run help:shots` (`tests/help/shots.spec.ts`, not in CI), sizes checked by `src/ui/helpPage.test.ts` (D-102) |
