# Repository and hosting setup

One-time settings Shubham makes so that phased, mostly unattended development can run. State of the
repository on 2026-12-05: public, owned by the Triya-Labs organisation, default branch `main`, no
branch protection, auto-merge off.

Do sections 1–4 before Phase 0 starts. Section 5 can wait a little: until it is done the deploy
job reports "skipped". It must be done by the end of Phase 2, because milestone M1 is checked on the
live site.

## 1. Merge this documentation PR first

The rules below would otherwise block it, because the checks they require do not exist yet.

## 2. GitHub → Settings → General

Under **Pull Requests**:

- [ ] **Allow squash merging**: on. Default commit message: "Pull request title and description".
- [ ] **Allow merge commits**: off.
- [ ] **Allow rebase merging**: off.
- [ ] **Allow auto-merge**: **on**. This is what lets a phase PR merge itself when checks pass.
- [ ] **Automatically delete head branches**: on.
- [ ] **Always suggest updating pull request branches**: on.

Under **Features**:

- [ ] **Issues**: on (already on). Milestone gates are tracked as issues.
- [ ] Wikis, Discussions, Projects: off. Documentation lives in `docs/`.

## 3. GitHub → Settings → Rules → Rulesets → New branch ruleset

- [ ] Name: `main`. Enforcement: **Active**. Target: **Default branch**.
- [ ] Bypass list: leave empty, or add only yourself (Repository admin) for emergencies.
- [ ] **Restrict deletions**: on.
- [ ] **Block force pushes**: on.
- [ ] **Require linear history**: on.
- [ ] **Require a pull request before merging**: on, with **Required approvals: 0**.
      With approvals at 0, green checks are the merge condition, which is the auto-merge decision.
- [ ] **Require status checks to pass**: on. Add two checks by typing their names: **`verify`** and
      **`e2e`**. They will not appear in the search list until Phase 0 has run once; typing the
      names is enough. Leave "Require branches to be up to date" off.

Without required checks, auto-merge would merge a PR the moment it is opened, so this ruleset is
what makes auto-merge safe.

## 4. GitHub → Settings → Actions → General

- [ ] **Actions permissions**: "Allow all actions and reusable workflows", or "Allow select
      actions" with GitHub-authored actions plus `cloudflare/wrangler-action@*`.
- [ ] **Approval for running fork pull request workflows**: "Require approval for all external
      contributors". The repository is public; this keeps strangers' PRs from running CI unreviewed.
- [ ] **Workflow permissions**: "Read repository contents and packages permissions". Workflows
      request anything more themselves.

And under **Settings → Advanced Security** (or "Code security"):

- [ ] **Dependabot alerts**: on.
- [ ] **Secret scanning** and **Push protection**: on.
- [ ] **Dependabot version updates**: leave off until after release. Dependency bumps during the
      build, Excalidraw above all, are deliberate PRs.

### Claude's access

- [ ] The Claude GitHub App is installed on `Triya-Labs/Triya-Board` with read and write access to
      code, pull requests and issues, **and to workflows**. Phase 0 adds files under
      `.github/workflows/`; without workflow access that push is refused. Check under
      Organisation settings → GitHub Apps → Claude → Configure.

## 5. Cloudflare (staging, previews and the release button)

Hosting moved from Cloudflare Pages to Cloudflare Workers on 2026-12-13 (DECISIONS D-042). The
full step-by-step guide is [DEPLOY.md](DEPLOY.md). In short:

- [ ] `openengtools.com` is an active zone in your Cloudflare account.
- [ ] No DNS record exists yet for `triya-board` or `triya-board-staging`, and no Pages project
      holds `triya-board.openengtools.com`.
- [ ] An API token from the **Edit Cloudflare Workers** template, limited to your account and the
      `openengtools.com` zone.
- [ ] GitHub secrets **`CLOUDFLARE_API_TOKEN`** and **`CLOUDFLARE_ACCOUNT_ID`**.
- [ ] Optional: GitHub environment `production` limited to `main`, with yourself as a required
      reviewer.

Staging then deploys on every push to `main`; production deploys when you run **Actions →
Release** from a `v*` tag.

## 6. Later, not needed to start

- [ ] Before Phase 12: Settings → Secrets and variables → Actions → **Variables** →
      `VITE_FEEDBACK_EMAIL`, the address the "Send feedback" link should open (PRV-3).
- [ ] Repository "About": description, website `https://triya-board.openengtools.com`, topics.

## How to check it worked

After Phase 0's PR opens you should see: two checks named `verify` and `e2e` running, a preview
link from Cloudflare in the Deploy run's summary (if section 5 is done), "Auto-merge enabled" on
the PR, and the PR merging by itself once both checks are green.
