# Triya Board — Product Requirements Document (v0.2)

Dec 1, 2026 · @Shubham

**Tagline:** Fast engineering whiteboards. Revisioned, offline, not to scale.

**Description:** Triya Board is a whiteboard built on Excalidraw for engineers. Sketch freely, place the result on a sheet, freeze it as a revision, and issue it as a clean PDF. Pull in pages from existing PDFs as references or as backgrounds to mark up. Your data never leaves your device.

This version replaces v0.1 ("EngDraw"). Section 10 lists every change.

## 1. Purpose

- **Problem.** Informal engineering sketches are too small or too early for CAD and too important for Paint. Today they live as loose files and screenshots with no identity, no revision, and no way to tell what was sent to whom.
- **Primary job.** Create original sketches, keep them under revision control, and issue them as semi-formal PDFs (e.g., "SK-001 Rev B" attached to an email, RFI, or MoM).
- **Secondary job.** Mark up pages from existing PDFs and send them back.
- **Also supported.** Personal brainstorming and live sketching in online meetings.

## 2. Users and devices

- **Users.** Engineers of any discipline. One user per device, with no accounts.
- **Desktop and laptop.** The full experience and the primary target.
- **Tablet with stylus.** All core flows work. Pen and touch behaviour on the canvas is inherited from Excalidraw, with no custom input handling. Triya Board's own screens (project tree, sheet placement, issue dialog, PDF page picker, stamp) are usable by finger and pen without a keyboard.
- **Tablet acceptance test.** Five flows are completed on an iPad with a pencil and no keyboard: quick sketch, place a sheet, issue a revision, export the PDF, insert a PDF page.
- **Phone.** Not a target. The app shows a short notice pointing to desktop or tablet. No phone layouts are built or tested.
- **Language.** English only.

## 3. Product principles

1. **Speed first.** Formality is earned by a sketch and never demanded up front.
2. **Nothing leaves the device.**
3. **Nothing is destroyed without passing through the Trash.**
4. **Records outlive the tool.** Open formats and stored PDFs.
5. **Not to scale.** This is a sketch tool, not CAD.
6. **Honest about limits.** It provides discipline, not security, and has no approval features.
7. **Sensible defaults, light configurability.**

## 4. Requirements

Requirement IDs from v0.1 are kept. New IDs continue each series.

### 4.1 Home and navigation

- **HOME-1.** Home shows recent boards, the project tree, and a prominent "Quick sketch" action with a keyboard shortcut.
- **HOME-2.** Quick sketch opens a blank board instantly and saves it to "Unfiled".
- **HOME-3.** The very first launch opens a blank canvas instead of an empty home.
- **HOME-4.** The installed app icon offers a "New quick sketch" shortcut.

### 4.2 Projects, folders, boards

- **ORG-1.** Projects contain folders nested to any depth, which contain boards.
- **ORG-2.** Boards can be moved between folders, projects, and Unfiled.
- **ORG-3.** A moved board keeps its title, number, and full revision history. A number clash gives a warning only.
- **ORG-4.** Unfiled acts as a built-in project with its own default settings: the A-B-C revision scheme and no number prefix. Boards in Unfiled can be issued like any other board.

### 4.3 Canvas and style

- **CAN-1.** The canvas is infinite, with Excalidraw's drawing tools.
- **CAN-2.** The default style is clean (straight lines, clean font). Hand-drawn is one click away, and the last-used style is remembered.
- **CAN-3.** Dark mode is available on screen and never affects PDFs.

### 4.4 Sheets

- **SHT-1.** Users place sheet frames on the canvas. Sizes are A4, A3, A2, Letter, and Tabloid, in portrait or landscape.
- **SHT-2.** The first sheet defaults to A3 landscape, and after that the last choice is remembered.
- **SHT-3.** Content inside a sheet is issued content. Content outside is scratch space and never prints.
- **SHT-4.** Sheet order comes from a list the user can reorder and drives "Sheet X of Y".
- **SHT-5.** "Fit a sheet around my content" picks the best size and orientation for everything on the canvas, or for the selection if one exists. It warns when text would print very small.
- **SHT-6.** An element that crosses a sheet boundary is clipped at the boundary in the PDF. On the canvas, the part outside the sheet is dimmed. The issue preview flags every crossing element, and the user can fix it or continue.

### 4.5 Title strip and stamp

- **TTL-1.** Each sheet has an auto-filled, locked strip. The variants are none, minimal, and minimal plus revision table (on Sheet 1).
- **TTL-2.** Fields are project, title, document number (omitted if blank), revision, date, Sheet X of Y, optional author, and "NTS". The project field is omitted for boards in Unfiled.
- **TTL-3.** The author name is asked once, is optional, and is stored only on the device.
- **TTL-4.** A sheet made from a PDF page (IN-3) carries a compact stamp instead of the strip. The stamp shows number, revision, date, and "MARKED-UP". It is placed in a corner by default, and the user can drag it to a clear area. Its content is locked.

### 4.6 Document identity

- **DOC-1.** A board is one document, with one title, one optional number, and one revision sequence.
- **DOC-2.** A project may set a number prefix. New boards get a suggestion of the next free number, which is editable.
- **DOC-3.** A duplicate number within a project produces a warning, not a block.

### 4.7 Revisions

- **REV-1.** The user always works in a live draft. "Issue revision" freezes the whole board, including scratch space.
- **REV-2.** Issuing requires at least one sheet (SHT-5 is offered if there is none). Before freezing, it shows a preview of the generated PDF itself, not the canvas, with crossing elements flagged (SHT-6).
- **REV-3.** Each project chooses a revision scheme: A-B-C, 0-1-2, P1-P2, or custom. The next label is suggested and editable. Duplicate labels on one board are blocked.
- **REV-4.** A revision records its label, date, and description. Its PDF is generated and stored at issue time.
- **REV-5.** The content of an issued revision is never editable. Description typos can be corrected, but the label and date cannot.
- **REV-6.** Only the latest revision can be withdrawn, after confirmation. A withdrawn revision goes to the Trash for 30 days, and its label becomes available again.
- **REV-7.** Old revisions open read-only and their stored PDF can be exported.
- **REV-8.** There are two restore choices. "Restore into this board" moves the replaced draft to the Trash and continues the sequence. "Open as new board" starts a fresh history.
- **REV-9.** A board with unissued changes shows "Draft – changes since Rev X". PDFs exported in that state are marked DRAFT.
- **REV-10.** When a board with issued revisions moves to a project with a different scheme, its existing labels stay unchanged. The next suggested label continues the board's own sequence.

### 4.8 PDF export

- **OUT-1.** Output is a vector PDF wherever vector output matches the canvas. An element that cannot be matched in vector is rasterised in place, and only that element. Text is always real, searchable text, with line breaks taken from the canvas. Images are embedded.
- **OUT-2.** Each sheet is one page, in sheet order, always on white paper.
- **OUT-3.** The file name is built automatically from number, revision, and title. The same data is written to the PDF properties.
- **OUT-4.** A board without sheets can be exported casually (fit everything or a selected area, with a chosen paper size). This is not an issued revision.
- **OUT-5.** The PDF must closely match the canvas, especially text position and wrapping. Where match and vector output conflict for an element, match wins.

### 4.9 PDF page insert

- **IN-1.** The user picks a PDF. It is rendered on the device, and the user selects pages from thumbnails.
- **IN-2.** The default mode is reference image. Pages are placed at the center of the current view at about 60–70% of the visible area, with multiple pages in a row. They behave as normal images.
- **IN-3.** The other mode is sheet background. Each page becomes a new sheet that matches the page's exact size and orientation, including non-standard sizes, with the page as a locked background. The sheet carries the stamp in TTL-4.
- **IN-4.** The dialog remembers the last mode.
- **IN-5.** Pages up to A3 and cropped regions are sharp enough to zoom into and read small text. Identical images are stored once across revisions.
- **IN-6.** The insert dialog lets the user draw a region on a page. Only that region is inserted, rendered sharp.
- **IN-7.** A whole page of A2 size or larger is inserted at capped sharpness, in either mode, with a warning that small text may be soft.

### 4.10 Annotation tools and libraries

- **ANN-1.** Built-in tools are dimension line (typed value, not measured), leader, revision cloud, and numbered balloon.
- **ANN-2.** Grid and snap are available.
- **ANN-3.** Every custom feature is built from ordinary Excalidraw shapes that carry metadata. Inside Triya Board these shapes behave smartly: a revision cloud redraws its scallops on resize, balloons number themselves, and the title strip stays locked and auto-filled. In plain Excalidraw they are ordinary editable shapes.
- **LIB-1.** A small generic starter library is bundled (north arrow, section and detail markers, centerline, break line, flow arrow, scale bar, HOLD and PRELIMINARY stamps).
- **LIB-2.** The user has a personal library, with library file import and export. Excalidraw library files can be imported.

### 4.11 Storage and backup

- **STO-1.** Browser storage is the single source of truth.
- **STO-2.** On Chrome and Edge, the user can optionally link a folder, which receives an automatic one-way mirror.
- **STO-3.** A backup status is always visible. A reminder appears after about a week of changes with no backup, and it is firmer on iPad along with an install prompt.
- **STO-4.** The personal library is included in mirrors and backups.
- **STO-5.** A storage meter sits beside the backup status and warns at a set level. At a critical level, new PDF inserts and new revisions are paused. Draft edits, exports, and backups always keep working. The critical message offers "Empty Trash" as the first remedy, because trashed items still occupy space.
- **STO-6.** A board has one editor at a time on a device. A second window opens that board read-only with a "Take over editing here" button. Different boards can be edited in different windows.
- **STO-7.** When an app update changes the stored data format, the old data is kept until the new copy has been verified.

### 4.12 Export and import

- **EXP-1.** The zip and the mirror share one open format: real folders, a standard `.excalidraw` file per draft, a frozen file plus stored PDF per revision, and a metadata file per project.
- **EXP-2.** Export works at any level: everything, a project, a folder, or a board.
- **EXP-3.** Import always creates a copy and never merges.
- **EXP-4.** Boards must open sensibly in plain Excalidraw, with custom features degrading gracefully (see ANN-3).
- **EXP-5.** A plain `.excalidraw` file opens as a new board in Unfiled, by drag-and-drop or a file picker. It has no sheets, number, or revisions until the user adds them.
- **EXP-6.** Elements copied in excalidraw.com can be pasted straight into a Triya Board canvas.

### 4.13 Search

- **SRCH-1.** Search covers board titles, document numbers, and on-canvas text across all projects. It looks at current drafts, not at the content of old revisions.

### 4.14 Trash

- **TRASH-1.** Deleted boards, folders, projects, replaced drafts, and withdrawn revisions are recoverable for 30 days.
- **TRASH-2.** Permanent deletion happens only by emptying the Trash or by expiry.

### 4.15 Privacy and offline

- **PRV-1.** No user content is ever sent over the network. Share links, live rooms, AI features, the online library browser, and analytics are removed.
- **PRV-2.** The app is installable and fully usable offline after first load.
- **PRV-3.** Feedback goes through a link that opens the user's own email.

### 4.16 Performance

- **PERF-1.** App start-up and drawing are never slower than excalidraw.com on the same machine, measured side by side.

## 5. Technical decisions and fallbacks

The three provisional decisions in v0.1 are now firm. No separate risk experiments are run. Each fallback is adopted if the problem appears during the build.

| Area | Decision | Fallback |
| --- | --- | --- |
| PDF fidelity (OUT-1, OUT-5) | Vector output that matches the canvas | Rasterise the specific element in place; text stays real text |
| Relationship to Excalidraw (EXP-4, ANN-3) | Excalidraw is used as a library and not modified; custom features are native shapes with metadata | A minimal fork, only for a required feature that cannot be built from outside |
| Storage with sharp PDF images (IN-5, STO-1) | Crop at insert, capped sharpness for large whole pages, identical images stored once | The storage meter and limits in STO-5 |

If the inherited canvas input fails the tablet acceptance test in section 2 on a real device, that result counts as evidence for the fork decision.

## 6. Non-goals

- login, collaboration, cloud sync, share links
- AI features and analytics
- true scale, measured dimensions, CAD features
- title block editor, logos, approval or signature boxes
- per-sheet revisions and enforced numbering
- import merging and two-way folder sync
- discipline symbol libraries and project-level libraries
- phone support of any kind
- custom pen or touch input rules on the canvas
- preserving the original vectors and text of inserted PDF pages

## 7. Future scope

- Revision compare overlay, board templates, links between boards, and automatic checkpoints.
- A one-step "Archive project" that exports a zip, confirms it, and removes the project from the device.
- A self-restoring PDF that carries the board source, limited to sheet content so scratch notes are not sent to recipients.
- Registering the installed app as the handler for `.excalidraw` files.

## 8. Delivery

- **Home.** Triya Board is an Open Engineering Tools app at triya-board.openengtools.com, under the MIT licence, with the same no-login and no-tracking rules as the rest of OET. It is open source and self-hostable.
- **Release.** Everything in section 4 ships in a single release, with no cut line. It goes first privately to about five colleagues, then public.
- **Trial.** The colleague trial runs on the final URL, so installed apps and stored boards carry over to the public release. It is informal and at each colleague's discretion, with no approval step. Where a work laptop blocks installation or folder linking, the colleague uses the app without those.
- **Daily use.** The author uses it daily from the earliest working point.

**Build order.** There are no risk experiments ahead of the build.

1. Storage and projects
2. Sheets and title strip
3. Revisions
4. PDF export
5. PDF insert
6. Folder mirror
7. Annotation tools
8. Library

## 9. Success criteria

- **Gate.** The author prefers it over Excalidraw for all sketching.
- **Primary.** Within six weeks of handover, at least 3 of 5 colleagues have, unprompted, issued a sketch that went into real correspondence without the output being questioned.
- **Guard.** Zero unrecoverable data-loss incidents.
- **Speed.** PERF-1 holds in a side-by-side check against excalidraw.com.
- **Tablet.** The five-flow acceptance test in section 2 passes on an iPad with a pencil.
- **Measurement.** A direct check-in with each tester.

## 10. Changes from v0.1

The v0.1 section 10 (assumptions) is removed because all four are resolved.

| Section | Change |
| --- | --- |
| Name | "EngDraw" is replaced by "Triya Board" |
| 2 | Phone removed as a target; the tablet commitment is defined with a five-flow acceptance test |
| 4.2 | ORG-4 added: Unfiled is a built-in project |
| 4.4 | SHT-6 added: clip at the sheet edge, dim on canvas, flag in the issue preview |
| 4.5 | TTL-4 added: compact movable stamp on PDF-background sheets; TTL-2 omits the project field in Unfiled |
| 4.7 | REV-2 previews the generated PDF; REV-6 sends a withdrawn revision to the Trash and frees its label; REV-10 added for moved boards |
| 4.8 | OUT-1 and OUT-5: match wins per element, text is always real text |
| 4.9 | IN-6 added: crop at insert; IN-7 added: capped sharpness for large whole pages; IN-3 keeps the exact source page size |
| 4.10 | ANN-3 added: native shapes with metadata, smart only inside Triya Board |
| 4.11 | STO-5 (storage meter and limits), STO-6 (one editor per board), STO-7 (safe data-format upgrade) added |
| 4.12 | EXP-5 and EXP-6 added: plain Excalidraw files and clipboard paste |
| 4.13 | SRCH-1 confirmed as current drafts only |
| 4.14 | TRASH-1 now includes withdrawn revisions |
| 4.16 | New section; PERF-1 added |
| 5 | Provisional decisions made firm with fallbacks; risk experiments dropped |
| 6, 7 | Non-goals and future scope updated to match |
| 8 | Hosting, licence, trial terms, and build order set |
| 9 | Speed and tablet criteria added |

**Open items**

- STO-7 was proposed as a default at the end of the interview and not discussed further. Confirm or remove it.
- STO-5 needs numbers for the warning level and the critical level.
- IN-7 needs a number for the sharpness cap on large pages.
