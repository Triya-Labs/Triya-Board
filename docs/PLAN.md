# Triya Board — Development Plan

The PRD ships everything in section 4 in a single release with no cut line. This plan gets there in
thirteen phases. Each phase is one pull request, sized for one autonomous Claude session, and
leaves `main` deployable and usable.

- How a session runs a phase: [AUTODRIVE.md](AUTODRIVE.md)
- Where things stand right now: [STATUS.md](STATUS.md)
- What each requirement maps to: [REQUIREMENTS.md](REQUIREMENTS.md)
- What Shubham checks by hand: [MILESTONES.md](MILESTONES.md)

## Phases

The order follows the PRD's build order (§8): storage and projects, sheets and title strip,
revisions, PDF export, PDF insert, folder mirror, annotation tools, library.

| # | Phase | PRD build step | Main requirements | Gate after |
| --- | --- | --- | --- | --- |
| 0 | [Foundation](phases/phase-00-foundation.md) | — | CAN-1, CAN-3, PRV-1, PRV-2, PERF-1 harness | |
| 1 | [Storage core](phases/phase-01-storage-core.md) | 1 | STO-1, STO-6, STO-7, HOME-2, HOME-3, CAN-2, DOC-1 | |
| 2 | [Projects, home, trash, search](phases/phase-02-projects-home.md) | 1 | HOME-1, HOME-4, ORG-1…4, DOC-2, DOC-3, TRASH-1, TRASH-2, SRCH-1, EXP-5, EXP-6 | **M1** |
| 3 | [Sheets](phases/phase-03-sheets.md) | 2 | SHT-1…6, ANN-3 framework | |
| 4 | [Title strip](phases/phase-04-title-strip.md) | 2 | TTL-1, TTL-2, TTL-3 | |
| 5 | [Revisions](phases/phase-05-revisions.md) | 3 | REV-1…10, OUT-2, OUT-3 | |
| 6 | [PDF export](phases/phase-06-pdf-export.md) | 4 | OUT-1, OUT-4, OUT-5 | **M2** |
| 7 | [PDF page insert](phases/phase-07-pdf-insert.md) | 5 | IN-1…7, TTL-4 | |
| 8 | [Open format, backup, storage status](phases/phase-08-format-backup.md) | 6 | EXP-1…4, STO-3, STO-5 | |
| 9 | [Folder mirror](phases/phase-09-folder-mirror.md) | 6 | STO-2 | **M3** |
| 10 | [Annotation tools](phases/phase-10-annotations.md) | 7 | ANN-1, ANN-2, ANN-3 | |
| 11 | [Library](phases/phase-11-library.md) | 8 | LIB-1, LIB-2, STO-4 | |
| 12 | [Tablet, performance, release readiness](phases/phase-12-release.md) | — | Tablet test, PERF-1, PRV-3, full audit | **M4** |

Phases 0–12 ran strictly in order. Phases 13–22 follow the waves in REDESIGN.md §7.

## Milestone gates

Phase PRs merge themselves when checks pass. Development then continues to the next phase without
waiting, except at four gates where Shubham checks things only a person with real devices and real
drawings can judge. Checklists are in [MILESTONES.md](MILESTONES.md).

| Gate | After phase | What is checked | Why here |
| --- | --- | --- | --- |
| M1 | 2 | The live site works for daily sketching; data survives reloads, updates and reinstall | Everything later builds on this storage format |
| M2 | 6 | Issued PDFs are good enough to send: fidelity, text, print | The primary job of the product |
| M3 | 9 | Real PDFs insert sharply; backup and mirror work on a real machine and a real iPad | Data safety and device limits cannot be emulated |
| M4 | 12 | Five-flow iPad test, side-by-side speed check, go-ahead for the colleague trial | PRD success criteria |

## What every phase must do

These apply to all phases and are not repeated in each phase file.

1. Stay inside the phase's scope. Later-phase work is not pulled forward.
2. Keep every earlier requirement working. The whole test suite passes.
3. Add tests for every requirement the phase covers: unit tests for logic, an end-to-end test for
   each user flow, run on Chromium and on the WebKit iPad profile.
4. Build Triya Board's own screens for touch: 44 px targets, nothing hover-only, nothing
   keyboard-only.
5. Keep the egress test green. No new network destinations, ever.
6. Update [REQUIREMENTS.md](REQUIREMENTS.md), [STATUS.md](STATUS.md) and, when a design choice was
   made or changed, [DECISIONS.md](DECISIONS.md) and [ARCHITECTURE.md](ARCHITECTURE.md), in the
   same PR.
7. Data written by an earlier phase stays readable. From Phase 1 on, real boards exist on the live
   site, so any stored-format change follows ARCHITECTURE §5.5.

## Definition of done for a phase

- Every "Done when" item in the phase file is met and backed by a named test or check.
- `npm run check` (lint, type-check, unit tests, build) and `npm run e2e` pass locally and in CI.
- The docs listed in point 6 above are updated.
- The PR is open with the template filled in and auto-merge enabled.
- If the phase ends at a gate, the gate issue is open and assigned to Shubham.

## After Phase 12

Release steps in PRD §8 (private trial with about five colleagues on the final URL, then public)
are Shubham's. Items in PRD §7 "Future scope" are out of this plan.

## Second cycle: UI redesign and Explorer (phases 13–22)

Planned 2026-12-14 in [REDESIGN.md](REDESIGN.md) (D-044), from two third-party UI audits and
Claude's own review: one visual language bound to Excalidraw's, an editor where each area has one
job and nothing collides, one dock, predictable PDF output and backup wording, a workspace Home,
and an IDE-style Explorer with inline editing, multi-select, drag and drop and Undo. Unlike phases
0–12, these phases run **in parallel threads** where they do not share code; REDESIGN.md §7 has
the waves, the ownership rules and gates U1–U3.

| # | Phase | Depends on | Gate after |
| --- | --- | --- | --- |
| 13 | [Design foundation](phases/phase-13-design-foundation.md) | — | **U1** |
| 14 | [Editor layout](phases/phase-14-editor-layout.md) | 13 | |
| 15 | [The dock: Sheets and Library](phases/phase-15-dock.md) | 14 | **U2** (with 17) |
| 16 | [Explorer core](phases/phase-16-explorer-core.md) | 13 | |
| 17 | [Explorer drag and drop](phases/phase-17-explorer-drag-drop.md) | 16 | **U2** (with 15) |
| 18 | [Board thumbnails](phases/phase-18-thumbnails.md) | 13 | |
| 19 | [Home workspace](phases/phase-19-home-workspace.md) | 16, 18 | |
| 20 | [Output and safety](phases/phase-20-output-and-safety.md) | 15 | |
| 21 | [Explorer in the editor, quick open](phases/phase-21-explorer-in-editor.md) | 15, 16 | |
| 22 | [Consistency pass and 1.1 readiness](phases/phase-22-polish.md) | all | **U3** |
