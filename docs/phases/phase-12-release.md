# Phase 12 — Tablet, performance, release readiness

**Goal.** Prove the whole of PRD section 4 is met, close the gaps, and hand Shubham a build that is
ready for the colleague trial on the final URL.

**Requirements.** Tablet acceptance test (PRD §2), PERF-1, PRV-3, and a full audit of every
requirement ID.

**Depends on.** Phase 11.

**Read first.** The whole PRD. REQUIREMENTS.md. ARCHITECTURE §11, §12. TESTING.md.

## In scope

1. **Requirement audit.** Walk every ID in REQUIREMENTS.md. For each: confirm the named test
   exists, passes, and really exercises the requirement as the PRD words it. Fix gaps. Where a
   requirement can only be judged by a person, make sure it is on the M4 checklist. The PR
   description contains the audit table.
2. **Tablet five flows** (PRD §2) as one end-to-end spec on the `webkit-ipad` project, touch only,
   no keyboard events at all: quick sketch, place a sheet, issue a revision, export the PDF, insert
   a PDF page. The test fails if any step needs a hover or a key press.
3. **Touch audit of Triya Board's own screens:** project tree, sheet placement, issue dialog, PDF
   page picker, stamp, sheet list, trash, backup status, library. Every interactive target is at
   least 44 × 44 CSS px (automated check over the rendered screens), no control is reachable only
   by hover, and every dialog fits and scrolls on a 768 × 1024 viewport in both orientations.
4. **Performance** (PERF-1): the Phase 0 check still passes on the finished app. Add a drawing
   responsiveness check: scripted pointer strokes on a 1 000-element board, frame times compared
   with the bare Excalidraw bench page, failing above +10 %. Review the initial chunk and remove
   anything that is not needed for first paint of the editor.
5. **Feedback link** (PRV-3): a "Send feedback" item that opens a `mailto:` link with a subject
   line and the app version. The address comes from a build-time constant, `VITE_FEEDBACK_EMAIL`,
   and the item is hidden when it is not set. No form, no request.
6. **About and help:** a short About panel with version, licence (MIT), the privacy statement
   ("your data never leaves your device"), the honest-limits statement from PRD principle 6
   ("discipline, not security; no approval features"), and a link to the source repository.
7. **Phone notice** re-check: wording, and that it does not appear on tablets in either
   orientation.
8. **Install and update:** install prompt handling on Chrome/Edge, install guidance on iPad, and
   the "Reload to update" path tested across two builds, with an open board that has unsaved
   changes.
9. **Upgrade safety rehearsal** (STO-7): a test that loads a database captured from the Phase 2
   build (commit a fixture when Phase 2 lands, or reconstruct it) and opens it in the final build
   with nothing lost.
10. **Final icons and manifest:** proper app icons at all sizes, maskable icon, theme colours,
    and the shortcut from HOME-4.
11. **Docs:** README with what the app is, privacy model, browser support, how to self-host, how to
    back up and restore, and known limits. `CONTRIBUTING.md` with how to run and test.
12. **Dependency and licence check:** list every runtime dependency and its licence in
    `THIRD-PARTY-NOTICES.md`, including the fonts.

## Out of scope

New features. Anything in PRD §7. Running the colleague trial.

## Done when

- [ ] Every row in REQUIREMENTS.md is "done" with a test reference, or "manual" with an M4 line.
- [ ] The five-flow tablet spec passes on `webkit-ipad` with keyboard input disabled.
- [ ] The 44 px target check passes for every Triya Board screen.
- [ ] Start-up and drawing checks pass against the bench page within +10 %.
- [ ] The egress test passes across the whole suite; a grep of the built bundle for `http://` and
      `https://` URLs is reviewed and the result listed in the PR (remaining strings are inert
      library text, not request targets).
- [ ] Feedback opens a `mailto:` link and makes no request.
- [ ] The update test passes: new build offered, unsaved changes kept.
- [ ] The Phase 2 database fixture opens in the final build with all boards intact.
- [ ] README, CONTRIBUTING and THIRD-PARTY-NOTICES are complete.
- [ ] Lighthouse PWA installability checks pass on the production build. (Lighthouse 12 dropped its
      PWA audits; Chrome's own installability report is checked instead, D-041.)

## Gate

This phase ends at **M4**, the last gate. Open the gate issue and stop. After M4, release steps are
Shubham's (PRD §8).

## Pitfalls

- Playwright's WebKit is close to Safari but is not an iPad. Its passing is necessary, not
  sufficient; that is why M4 exists.
- Do not "fix" a failing audit row by rewording the requirement. If the product does not do what
  the PRD says, build it or stop and ask.
