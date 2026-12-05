# Phase 7 — PDF page insert

**Goal.** Pull pages from existing PDFs onto the canvas, either as reference images or as sheet
backgrounds to mark up, sharp enough to read small text.

**Requirements.** IN-1 … IN-7, TTL-4.

**Depends on.** Phase 6 and gate M2.

**Read first.** ARCHITECTURE §5.2 (blobs), §6.3, §9.

## In scope

1. **pdf.js integration** (`src/pdf-insert`): `pdfjs-dist` with its worker, both bundled and
   precached, loaded only when the dialog opens. No CDN, no remote character maps or fonts: ship
   what pdf.js needs locally.
2. **Insert dialog** (IN-1): pick a PDF by file picker or drag-and-drop; thumbnails rendered
   lazily; multi-select; password-protected and damaged files give a clear message.
3. **Modes** (IN-2, IN-3, IN-4): "Reference image" (default) and "Sheet background". The dialog
   remembers the last mode.
4. **Region crop** (IN-6): open a page large, draw a rectangle by mouse, finger or pencil, insert
   only that region. The region is rendered at full sharpness for its own area.
5. **Sharpness policy** (IN-5, IN-7) in `core/limits.ts`: 300 DPI, limited by a 16.7-megapixel
   budget per image. Whole pages of A2 or larger are inserted at the capped sharpness with the
   warning "small text may be soft", in both modes, and the dialog suggests cropping a region.
6. **Reference image placement** (IN-2): centred in the current view, total size about 60–70 % of
   the visible area, several pages laid out in a row. After insert they are ordinary images.
7. **Sheet background placement** (IN-3): one new sheet per page, exact page size and orientation
   including non-standard sizes (`paper.widthPt/heightPt`, `source: "pdf"`), the page as a locked
   image tagged `sheetBackground`, sheets appended to the sheet order and laid out in a row.
8. **Stamp** (TTL-4): PDF-background sheets carry a compact stamp instead of the title strip:
   number, revision, date, "MARKED-UP". Default position is the bottom-right corner. The user can
   drag it anywhere on its sheet; if dropped outside, it snaps back inside. Its content is restored
   by the reconciler if edited. Number is omitted when blank.
9. **Storage:** rendered images go through the blob store. Inserting the same page at the same
   settings twice stores one blob (IN-5). Encode as PNG. Record the encoded size in the dialog's
   result toast.
10. **PDF output:** background images are embedded as images at their stored resolution. Mark-up
    drawn on top goes through the normal emitters. Add corpus scenes for both modes to the golden
    suite.
11. **Issue flow:** PDF-background sheets issue like any other sheet; the stamp shows the issued
    revision and date.

## Out of scope

Keeping the source PDF's vectors or text (PRD non-goal). Storing the source PDF itself. Storage
limits UI (Phase 8; keep calling `storageGate()` before inserting).

## Done when

- [ ] Unit: sharpness policy gives 300 DPI for A4, about 294 for A3, about 208 for A2, 147 for A1,
      104 for A0, and full 300 for a small cropped region of an A0 page.
- [ ] Unit: the A2-or-larger warning triggers on page size, in both modes, and not for crops.
- [ ] E2E: insert two pages as reference images → two image elements in a row, centred, within
      55–75 % of the viewport.
- [ ] E2E: insert a page as sheet background → a sheet whose paper size equals the page size to
      within 1 pt, a locked background image, and a stamp; no title strip on that sheet.
- [ ] E2E: a non-standard page size (fixture) produces a sheet of that exact size and a PDF page of
      that exact size on issue.
- [ ] E2E: crop a region → only that region is inserted; its pixel density is at least 290 DPI
      relative to the source page.
- [ ] E2E: the stamp can be dragged within the sheet, snaps back when dropped outside, and reverts
      edited text.
- [ ] E2E: the dialog reopens in the last-used mode.
- [ ] E2E: inserting the same page twice adds one blob.
- [ ] E2E: issuing a marked-up sheet gives a PDF page with the background and the mark-up, and the
      stamp shows the revision.
- [ ] Golden suite includes and passes the two new scenes.
- [ ] pdf.js is absent from the initial chunk; the egress test passes during an insert; insert
      works offline.
- [ ] All E2E flows pass on `webkit-ipad` by touch.

## Pitfalls

- Render large pages in tiles or directly at the target size, but never create a canvas above the
  pixel budget; iPad Safari fails silently and returns a blank image.
- Free pdf.js page objects and canvases after each render; a 40-page PDF must not hold 40 full
  bitmaps in memory.
- `locked` on the background keeps it from being dragged by accident, which is the point. The stamp
  is not `locked`, because it must be draggable.
- Fixture PDFs must be created for this repo (generated in a script or drawn by us). Do not commit
  third-party documents.
