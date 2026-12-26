# Deploying Triya Board

Triya Board is served by Cloudflare Workers as static files: no Worker script, no server code, no
logs (DECISIONS D-042). Three kinds of address come out of this repository:

| What | Address | When it updates | Workflow |
| --- | --- | --- | --- |
| **Production** | https://triya-board.openengtools.com | Only when someone runs **Release** from a `v*` tag | `.github/workflows/release.yml` |
| **Staging** | https://triya-board-staging.openengtools.com | Every push to `main` that changes the app, after the whole suite passed | `.github/workflows/deploy.yml`, job `staging` |
| **PR preview** | `https://pr-<number>-triya-board-staging.<your-subdomain>.workers.dev` | Every push to a pull request from this repository that changes the app | `.github/workflows/deploy.yml`, job `preview` |

Each address is its own origin, so boards stored on one are never seen by another. Keep real work
on production only: staging and previews are for trying builds.

The configuration is in [`wrangler.jsonc`](../wrangler.jsonc), checked by
`config/wrangler.test.ts`. The security headers come from `public/_headers`, which Workers reads
exactly as Cloudflare Pages did.

Contents: [1. What you need](#1-what-you-need) ·
[2. Cloudflare dashboard](#2-cloudflare-dashboard) · [3. API token](#3-api-token) ·
[4. GitHub settings](#4-github-settings) · [5. First staging deploy](#5-first-staging-deploy) ·
[6. Releasing to production](#6-releasing-to-production) · [7. Rolling back](#7-rolling-back) ·
[8. Troubleshooting](#8-troubleshooting) · [9. Why Workers and not Pages](#9-why-workers-and-not-pages)

---

## 1. What you need

- A Cloudflare account (the free plan is enough).
- **`openengtools.com` as an active zone in that Cloudflare account.** Workers custom domains only
  work on a zone whose DNS Cloudflare runs. If the domain's DNS is somewhere else, move it first
  (Cloudflare dashboard → **Add a domain** → Free plan → change the nameservers at the registrar to
  the two Cloudflare gives you → wait until the zone shows **Active**).
- Admin access to the GitHub repository `Triya-Labs/Triya-Board`.

Nothing needs to be installed on your computer. Everything below happens in the two dashboards.

## 2. Cloudflare dashboard

### 2.1 Note your Account ID

Cloudflare dashboard → **Workers & Pages** → the Account ID is on the right-hand side of the
overview (also under any zone's **Overview** → API). Copy it; it goes into GitHub in step 4.

### 2.2 Clear the way for the two hostnames

A custom domain cannot be attached to a hostname that already has a DNS record.

- [ ] Zone `openengtools.com` → **DNS → Records**. If a record named `triya-board` or
      `triya-board-staging` exists (for example a CNAME to `triya-board.pages.dev` from the
      earlier Pages plan), delete it.
- [ ] If you created a Pages project called `triya-board` earlier: **Workers & Pages →
      triya-board (Pages) → Custom domains** → remove `triya-board.openengtools.com`, then
      **Settings → Delete project**. Nothing was ever deployed to it, so nothing is lost.

You do **not** create the Workers by hand. The first deploy creates `triya-board-staging`, and the
first release creates `triya-board`, each with its custom domain, its DNS record and its
certificate.

### 2.3 workers.dev subdomain (for PR previews)

**Workers & Pages → Overview** (or **Account settings → Workers**) shows your `workers.dev`
subdomain, for example `shubham.workers.dev`. If there is none yet, pick one. Pull request previews
appear under it as `pr-<number>-triya-board-staging.<subdomain>.workers.dev`. Production and
staging themselves are not served on `workers.dev` (`workers_dev: false`).

### 2.4 Keep injected scripts and tracking off (PRV-1)

In zone `openengtools.com`, make sure none of these is on for the two hostnames:

- [ ] **Analytics & Logs → Web Analytics**: off (or excluded for both hostnames).
- [ ] **Speed → Optimization → Rocket Loader**: off.
- [ ] **Scrape Shield → Email Address Obfuscation**: off.
- [ ] **Zaraz**: not set up.
- [ ] **Security → Bots → Bot Fight Mode / JavaScript detections**: off.
- [ ] **SSL/TLS → Edge Certificates → Always Use HTTPS**: on.

The app's content security policy blocks injected scripts anyway, but they would show up as errors
and the product promises no tracking. Workers Logs are switched off in `wrangler.jsonc`.

### 2.5 Staging hostname

The suggested name is **`triya-board-staging.openengtools.com`**. A two-level name such as
`staging.triya-board.openengtools.com` also works (Workers custom domains issue their own
certificate), but a one-level name is simpler to read and to type on an iPad. To use another name,
change the `env.staging.routes` pattern in `wrangler.jsonc` and the `url:` of the staging job in
`deploy.yml` in a pull request.

## 3. API token

Cloudflare dashboard → your profile icon → **My Profile → API Tokens → Create Token**.

1. Choose the template **Edit Cloudflare Workers** → **Use template**.
2. **Token name**: `triya-board GitHub Actions`.
3. **Permissions**: the template's list. The two that matter are
   - **Account · Workers Scripts · Edit** (upload the Workers, attach the custom domains), and
   - **Zone · Workers Routes · Edit** (routes on `openengtools.com`).
   You may delete the template's KV, R2 and Tail lines; Triya Board uses none of them. Keep the
   read-only Account Settings, User Details and Memberships lines.
4. **Account Resources**: *Include* → your account only.
5. **Zone Resources**: *Include* → *Specific zone* → `openengtools.com`.
6. **Client IP filtering**: leave empty (GitHub's runners have changing addresses).
7. **TTL**: optional. If you set an end date, put a reminder in your calendar to renew it.
8. **Continue to summary → Create Token**. Copy the token now; Cloudflare shows it only once.

Do not use the Global API Key.

## 4. GitHub settings

Repository → **Settings**.

### 4.1 Secrets (Secrets and variables → Actions → **Secrets** → New repository secret)

| Name | Value |
| --- | --- |
| `CLOUDFLARE_API_TOKEN` | The token from step 3 |
| `CLOUDFLARE_ACCOUNT_ID` | The Account ID from step 2.1 |

### 4.2 Variable (Secrets and variables → Actions → **Variables** → New repository variable)

| Name | Value |
| --- | --- |
| `VITE_FEEDBACK_EMAIL` | The address "Report bugs" opens (PRV-3), in the app and on the help page. Without it the app hides Report bugs. |

### 4.3 Environments (Settings → **Environments**)

The workflows use two environments, `staging` and `production`. GitHub creates them on their first
run; create them now to add the protection:

- [ ] **New environment → `production`**:
  - **Deployment branches and tags** → *Selected branches and tags* → **Add deployment branch or
    tag rule** → *Ref type*: **Tag** → pattern `v*`. (Not `main`: releases run from tags, and a
    `main` rule would block them.)
  - Optional: **Required reviewers** → yourself. Every release then waits for you to press
    **Approve and deploy** after you clicked Run, a second "are you sure".
- [ ] **New environment → `staging`**: **Deployment branches and tags** → *Selected* → `main`.

### 4.4 Actions (Settings → Actions → General)

- [ ] If "Allow select actions" is chosen, `cloudflare/wrangler-action@*` must be on the list
      (it already is from REPO-SETUP.md §4).
- [ ] **Workflow permissions** can stay at "Read repository contents". No workflow writes to the
      repository.

### 4.5 Who may make release tags (optional)

Anyone who can push to the repository can create a tag. To keep `v*` tags to admins:
Settings → **Rules → Rulesets → New ruleset → New tag ruleset** → name `release tags`,
enforcement **Active**, bypass list **Repository admin**, target **Include by pattern** `v*`, and
tick **Restrict creations**, **Restrict updates** and **Restrict deletions**.

## 5. First staging deploy

Staging deploys itself on the next push to `main`, for example when this pull request merges.
To deploy `main` to staging by hand (for example after adding the secrets): **Actions → Deploy →
Run workflow** (on the right, above the list of runs) → leave *Use workflow from* on `main` →
**Run workflow**. Re-running an earlier run (open it → **Re-run jobs**) works too.

The `staging` job takes about 30–40 minutes: it runs `npm run check`, the end-to-end tests and the
PDF fidelity suite against the build, then uploads that build. Its summary names the address. On
the very first deploy the certificate for the new hostname can take a few minutes; until then the
browser may show a certificate error.

Check it:

- [ ] https://triya-board-staging.openengtools.com opens the app.
- [ ] A deep link such as `/b/anything` opens the app too (not a Cloudflare 404).
- [ ] DevTools → Network → the document's response headers include `content-security-policy`.
- [ ] DevTools → Application → Service workers shows one activated worker; reload with the
      network offline and the app still opens.

Pull request previews start working on the next pull request: its `preview` job summary has the
address.

## 6. Releasing to production

Production is deployed only from a tag named `v<version>`, such as `v1.0.0` or `v1.0.0-rc.1`.
Staging follows `main`; production follows tags.

1. **Choose the version.** `package.json` on `main` carries the version (now `1.0.0`). For a new
   version, change it in a pull request and merge it. Staging then shows exactly what will be
   released.
2. **Check staging.** Staging is `main` after the full suite passed.
3. **Make the tag.** GitHub → the repository's **Releases** (right-hand column) → **Draft a new
   release** → **Choose a tag** → type `v1.0.0` → **Create new tag on publish** → *Target*:
   `main` → **Generate release notes** → tick **Set as a pre-release** only for versions such as
   `1.1.0-rc.1` → **Publish release**. (Or from a terminal: `git tag v1.0.0 origin/main && git
   push origin v1.0.0`.)
4. **Run Release from the tag.** **Actions → Release → Run workflow** → *Use workflow from* →
   **Tags** tab → `v1.0.0` → **Run workflow**. (If you added yourself as a required reviewer,
   open the run and press **Review deployments → Approve and deploy**.)
5. The run takes about 30–40 minutes:
   - `prepare` refuses to go on unless it was started from a `v*` tag, `package.json` at that tag
     says the same version, and the tagged commit is on `main`.
   - `release` builds the tagged commit, runs the whole suite against the build, and uploads that
     very build to the production Worker.
6. https://triya-board.openengtools.com serves the new version. People who have it open get the
   app's "Reload to update" prompt.

The first release also creates the `triya-board` Worker and its custom domain. The Release
workflow fails loudly when the Cloudflare secrets are missing, unlike the Deploy workflow, which
skips quietly.

A tag runs the Release workflow as it was at that tag, so a tag must be made on a commit that
already has this tag-only workflow: `main` from 2026-12-26 on, when it landed. There are no older
`v*` tags.

## 7. Rolling back

- **Fast (seconds):** Cloudflare dashboard → **Workers & Pages → triya-board → Deployments** →
  the previous deployment → **Rollback**. Each deployment's message names its release tag. Then
  fix forward on `main`.
- **Through GitHub (about 35 minutes):** Actions → Release → Run workflow from the earlier tag,
  for example `v1.0.0`. That commit is rebuilt, tested and deployed again.

Either way, stored boards are untouched: they live in each user's browser, not on Cloudflare.
One caution: if the release being undone changed the stored format, the older build refuses data
written by the newer one (ARCHITECTURE §5.5) and shows an error instead of opening it. Roll back
across a format change only to a build that can read it.

## 8. Troubleshooting

| Symptom | Cause and fix |
| --- | --- |
| Deploy job summary says "skipped: secrets not configured" | Add the two secrets (step 4.1), then re-run the job. |
| `Authentication error [code: 10000]` | The token lacks a permission or is scoped to the wrong account or zone. Check step 3, or create a fresh token from the template. |
| `Hostname ... already has externally managed DNS records` or a CNAME conflict | Delete the old DNS record for that hostname (step 2.2) and re-run. |
| `Could not find zone for openengtools.com` | The zone is not on Cloudflare, not active, or not in the token's zone resources (steps 1 and 3.5). |
| Release `prepare` fails: "Releases run only from a tag" | *Use workflow from* was a branch. Pick the tag in its **Tags** tab. |
| Release `prepare` fails: "package.json at v… says …" | The tag is on a commit with another version. Delete the tag (and its draft release), merge the version change, tag again. |
| Release `prepare` fails: "is not on main" | The tag points at a commit that never reached `main`. Releases only ship merged code. |
| Release waits forever or says the environment's rules block it | Settings → Environments → production allows `main` instead of the tag pattern `v*` (step 4.3). |
| PR preview summary says "skipped: staging has not been deployed yet" | Previews are versions of the staging Worker. Let the Deploy run on `main` finish once (section 5), then push to the PR again. |
| PR preview summary says "see the log of this step" | The preview address could not be read from Wrangler's output; it is printed in the step's log. Check that a `workers.dev` subdomain exists (step 2.3). |
| Staging shows a certificate error | First deploy only: wait a few minutes for the certificate. |

To deploy by hand from a computer (not normally needed): `npm ci && npm run build`, then
`npx wrangler@4.173.1 login` and `npx wrangler@4.173.1 deploy --env staging`. Do not deploy
production by hand: the Release workflow is what guarantees the tested build is the shipped one.

## 9. Why Workers and not Pages

The plan of 2026-12-05 named Cloudflare Pages (D-003). Nothing was ever deployed there, because the
secrets were never set, so moving costs nothing. Cloudflare now points new static sites to Workers
with static assets, and Workers gives this project what it needs in one file: two named
environments (staging and production), preview addresses per pull request, versioned deployments
with one-click rollback, and the same `_headers` file. Checked locally with Wrangler 4.173.1
against this repository's build: the content security policy and the other headers arrive on every
path, including app routes such as `/b/…`, unknown paths get `index.html`, `_headers` itself is
not served, and the service worker precaches the whole app and opens it offline.
