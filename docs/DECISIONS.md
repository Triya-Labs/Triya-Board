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

| Package | Version seen on 2026-12-05 | Pinned in Phase 0 |
| --- | --- | --- |
| @excalidraw/excalidraw | 0.18.1 | |
| react / react-dom | 19.3.1 | |
| vite | 8.4.1 | |
| vite-plugin-pwa | 2.0.0 | |
| typescript | 7.0.2 | |
| dexie | 4.4.7 | |
| jspdf | 4.2.1 | |
| svg2pdf.js | 2.9.0 | |
| pdfjs-dist | 6.5.438 | |
| fflate | 0.8.3 | |
| zustand | 5.1.0 | |
| wouter | 3.13.0 | |
| vitest | 5.1.2 | |
| @playwright/test | 1.65.2 | |
| @biomejs/biome | 2.6.10 | |
| fake-indexeddb | 6.2.9 | |
| pixelmatch | 8.0.0 | |
