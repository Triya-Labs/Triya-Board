# Status

The single place that says where development stands. Every phase PR updates this file.

**Next:** Phase 1 — Storage core. Starts when the Phase 0 pull request has merged and `main` is green.

## Phases

Status values: `not started`, `in progress`, `done`, `blocked`.

| # | Phase | Status | PR | Merged |
| --- | --- | --- | --- | --- |
| 0 | [Foundation](phases/phase-00-foundation.md) | done | [#2](https://github.com/Triya-Labs/Triya-Board/pull/2) | 2026-12-05 |
| 1 | [Storage core](phases/phase-01-storage-core.md) | not started | | |
| 2 | [Projects, home, trash, search](phases/phase-02-projects-home.md) | not started | | |
| 3 | [Sheets](phases/phase-03-sheets.md) | not started | | |
| 4 | [Title strip](phases/phase-04-title-strip.md) | not started | | |
| 5 | [Revisions](phases/phase-05-revisions.md) | not started | | |
| 6 | [PDF export](phases/phase-06-pdf-export.md) | not started | | |
| 7 | [PDF page insert](phases/phase-07-pdf-insert.md) | not started | | |
| 8 | [Open format, backup, storage status](phases/phase-08-format-backup.md) | not started | | |
| 9 | [Folder mirror](phases/phase-09-folder-mirror.md) | not started | | |
| 10 | [Annotation tools](phases/phase-10-annotations.md) | not started | | |
| 11 | [Library](phases/phase-11-library.md) | not started | | |
| 12 | [Tablet, performance, release readiness](phases/phase-12-release.md) | not started | | |

## Milestone gates

Status values: `not reached`, `waiting` (issue open, Shubham to check), `passed`.

| Gate | After phase | Status | Issue | Passed on |
| --- | --- | --- | --- | --- |
| M1 | 2 | not reached | | |
| M2 | 6 | not reached | | |
| M3 | 9 | not reached | | |
| M4 | 12 | not reached | | |

## Deploys

- Preview deploys: **skipped: secrets not configured** on the Phase 0 pull request (#2). The
  Deploy workflow is in place and green; it publishes nothing until `CLOUDFLARE_API_TOKEN` and
  `CLOUDFLARE_ACCOUNT_ID` are set ([REPO-SETUP.md](REPO-SETUP.md) §5).
- Production: not deployed yet, for the same reason. The secrets are needed before gate M1, which
  is checked on the live site.

## Blocked

Nothing.

## Known issues

Defects found but not yet fixed. One line each, with the phase that found it.

- The empty library panel still shows Excalidraw's own hint text that mentions its public library
  repository. The link and the "Browse libraries" button are gone, so nothing can be reached from
  it. Phase 11 replaces the panel. (Phase 0)
- `npm audit` lists advisories in packages that Excalidraw 0.18.1 depends on (Mermaid, nanoid).
  They cannot be changed without altering the pinned library. The Mermaid dialog is hidden and the
  CSP blocks any off-origin request. Review when Excalidraw is next upgraded. (Phase 0)
- Drawings are held in memory only and are lost on reload. This is by design until Phase 1.
  (Phase 0)
