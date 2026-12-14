# Autodrive — how a session runs a phase

This is the protocol for building Triya Board phase by phase with little supervision. It assumes a
fresh Claude session that knows nothing except what is in this repository.

Standing decisions by Shubham (2026-12-05, DECISIONS D-002):

- **Phase PRs auto-merge when required checks pass.** Never merge by hand or past a failing check.
- **The milestone gates M1–M4 do not pause development.** The gate issue is opened with its
  checklist and the next phase starts anyway.
- **A missing or skipped deploy does not hold up a phase.**
- **One phase, one session.** A session finishes its phase through merge and stops. The next
  phase starts in a new session.

## 1. Start of session

Read, in this order:

1. `CLAUDE.md`
2. `docs/STATUS.md` — find the next phase and whether a gate is open
3. The phase file in `docs/phases/`
4. The sections of `docs/ARCHITECTURE.md` the phase file lists under "Read first"
5. The PRD requirements the phase covers, word for word

Then check three things before writing code:

- **Previous phase merged?** Its PR is merged into `main` and `main` is green.
- **Gate open?** A gate that is still `waiting` in STATUS.md does not stop the phase. Read its
  issue: if Shubham reported a problem there, fix it first in a small PR of its own.
- **Clean start.** `npm ci && npm run check` passes on `main` (from Phase 1 onward).

## 2. During the phase

- Work on one branch for the phase. Use the branch your session was assigned; if none was assigned,
  use `phase/NN-short-name`.
- Mark the phase "in progress" in STATUS.md in your first commit.
- Build in small commits. Each commit keeps `npm run check` green.
- Write the test with the feature, not at the end.
- Stay in scope. If you find a defect from an earlier phase, fix it in this PR only when it blocks
  you; otherwise add it to "Known issues" in STATUS.md.
- When you make a design choice the architecture did not make, or change one it did, add an entry
  to DECISIONS.md and correct ARCHITECTURE.md in the same PR.

## 3. End of the phase

1. Run `npm run check` and `npm run e2e`. Both pass.
2. Walk the phase's "Done when" list. For each item, name the test or check that proves it in the
   PR description.
3. Update REQUIREMENTS.md (status and test reference for each covered requirement).
4. Update STATUS.md: phase "done", PR link, date, and the "Next" line.
5. Open the PR using the template. Enable auto-merge (squash).
6. If the phase ends at a gate: open an issue from the "Milestone gate" template, paste the
   checklist from MILESTONES.md, assign it to `shubhs650`, label it `milestone-gate` (create the
   label if it does not exist), and set the gate to "waiting" in STATUS.md. Do not wait for it.
7. Watch CI. Fix real failures. When the PR has merged, confirm that `main` is green. The staging
   deploy reports "skipped: secrets not configured" until the Cloudflare secrets are set, which is
   fine. Never run the Release workflow: production releases are Shubham's click (docs/DEPLOY.md).
8. Stop. Do not start the next phase in the same session.

Enable auto-merge only after the last push: a push to the branch turns auto-merge off again, and
it cannot be turned back on once the checks have already passed.

## 4. When to stop and ask

Stop, write down what you found in the PR (or in STATUS.md under "Blocked"), and tell Shubham, when:

- A requirement cannot be met as written, or two requirements conflict.
- A "Done when" item cannot be met after a serious attempt and its listed fallback.
- The only way forward is to fork, patch or deep-import Excalidraw (PRD §5 makes this Shubham's
  call).
- A stored-format change would break data already on the live site and cannot follow
  ARCHITECTURE §5.5.
- A new runtime dependency would make network requests.
- Anything needs a secret, a setting, or an account that only Shubham has.

Give the options and a recommendation. Do not guess past a blocker.

## 5. Never

- Never edit the PRD.
- Never skip, delete, loosen or mark-as-expected-failure a test to get a green build. Fix the code,
  or stop and ask.
- Never raise a pixel-diff threshold or shrink the golden corpus without a DECISIONS.md entry that
  explains the specific case.
- Never add analytics, telemetry, error reporting, remote fonts, CDNs or any third-party request.
- Never delete user data outside the Trash flow, including in migrations.
- Never start the next phase in the same PR.
- Never merge a PR by hand or bypass required checks. Auto-merge on green is the only path.

## 6. Small fixes between phases

Bugs Shubham reports from daily use are fixed in separate small PRs (`fix/short-name`) with a
regression test, following the same rules. They do not change phase status.

## 7. Parallel phases (13–21)

The second cycle runs some phases at the same time in separate threads (REDESIGN.md §6). On top
of everything above:

- The coordinator starts a phase thread when the phases it depends on have merged. A thread never
  starts another phase.
- Stay inside the folders the phase file lists under "Owns".
- Use only the decision numbers reserved for the phase (REDESIGN.md §6.1).
- In STATUS.md and REQUIREMENTS.md change only your phase's rows and your own known-issue lines.
- Before the last push, merge the latest `main` into the branch (no rebase, no force-push), run
  `npm run check` and the e2e specs of what you touched, then push and enable auto-merge.
- Save screenshots of what changed in `/mnt/project-files/redesign-screenshots/phase-NN/` and
  share them in the thread.
