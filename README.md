# Triya Board

**Fast engineering whiteboards. Revisioned, offline, not to scale.**

Triya Board is a whiteboard built on [Excalidraw](https://github.com/excalidraw/excalidraw) for
engineers. Sketch freely, place the result on a sheet, freeze it as a revision, and issue it as a
clean PDF. Pull in pages from existing PDFs as references or as backgrounds to mark up. Your data
never leaves your device.

- No login, no accounts, no tracking
- Works offline as an installable web app
- Open formats: standard `.excalidraw` files and PDFs
- MIT licence, self-hostable

Home: https://triya-board.openengtools.com (an Open Engineering Tools app)

## Status

Release candidate 1.0.0-rc.1. Every phase of the development plan has landed; the last hands-on
check before release (milestone gate M4) is under way. See [docs/STATUS.md](docs/STATUS.md).

## Browser support

| Where | Support |
| --- | --- |
| Chrome and Edge on a desktop or laptop | The full experience, folder mirror included |
| Safari, Firefox and other current browsers on a desktop or laptop | Everything except the folder mirror (back up to a zip instead) |
| iPad (Safari, or added to the Home Screen) with Apple Pencil or a finger | Everything except the folder mirror. The app's own screens work by touch with no keyboard |
| Phones | Not supported. The app shows a short notice pointing to a computer or tablet |

**Installing.** In Chrome and Edge, use the install button in the address bar, or "Install the
app" on the home screen or in About. On an iPad, tap Share, then "Add to Home Screen". The
installed app works offline and offers "New quick sketch" from its icon.

**Updates.** When a new version is available, the app says so and offers "Reload to update". Your
open board is saved before the reload.

## Privacy

Nothing you make leaves your device. There are no accounts, no analytics, no error reporting and no
remote fonts. The app talks to no server except the one it is loaded from, and once loaded it
does not need that either. A Content Security Policy enforces this in the browser, and a test
fails if any request leaves the app's own origin. "Report bugs" opens your own email program
with an empty message; the app sends nothing itself.

## Known limits

- **Discipline, not security.** Revisions are frozen inside the app, but anyone with the device
  can delete them through the Trash, and a PDF can be edited outside it. There are no approval or
  signature features.
- **Not to scale.** It is a sketch tool, not CAD. Dimension values are typed, not measured.
- **One device.** Data lives in this browser on this device. Move it with a backup zip or the
  folder mirror; there is no sync.
- **Browser storage can be cleared.** Browsers may clear a site's storage under pressure, or
  when you clear browsing data. The app asks the browser to keep it, and reminds you to back up
  when there has been no backup for a week. Back up regularly.
- **Storage is limited by the browser.** The storage meter shows how full it is. The app warns
  at 70%; at 90% it refuses to insert PDF pages or issue revisions until space is freed, while
  drawing, export and backup keep working.
- **The canvas is Excalidraw's.** Pen and touch behaviour on the canvas is Excalidraw's own.

## Run it locally

You need Node.js 22 (see `.nvmrc`) and npm.

```
npm ci             install the pinned dependencies
npm run dev        start the dev server at http://localhost:5173
npm run check      lint, type check, unit tests, production build and size budget
npm run e2e        end-to-end tests in Chromium and iPad WebKit, plus the start-up check
```

`npm run e2e` needs the Playwright browsers once: `npx playwright install chromium webkit`.
How to work on the code and run the tests is in [CONTRIBUTING.md](CONTRIBUTING.md).

## Your data: backups, the folder mirror and restoring

Everything you make lives in your browser's storage on this device. The backup status, always on
screen, says whether it is backed up.

- **Back up everything** (in the backup dialog) writes a zip of every project, board, revision,
  PDF and your personal library in an open format: real folders, standard `.excalidraw` files and the PDFs as they were
  issued. See [docs/DATA-FORMAT.md](docs/DATA-FORMAT.md).
- **The folder mirror** (Chrome and Edge): link a folder once and the app keeps a copy of
  everything in a `Triya Board` folder inside it, written a moment after each change. The copy has
  the same layout as the zip. Boards you delete go to `Triya Board/_Trash` and leave it when the
  app's Trash is emptied; nothing outside `Triya Board` is ever touched. The mirror is one-way: the
  app never reads it back or syncs from it.
- **Restoring.** In the backup dialog, "Import a zip…" takes a backup zip, and "Import a folder…"
  (Chrome and Edge) takes a mirror folder: pick the `Triya Board` folder or the folder it is in.
  Anywhere else, zip the `Triya Board` folder and import the zip. An import always adds copies; it
  never merges with or overwrites what is on the device. `_Trash` and the mirror's bookkeeping file
  `.triya-mirror.json` are left out.

## Build and self-host

Triya Board is a static site. There is no server and no database.

```
npm ci
npm run build      writes the site to dist/
npm run preview    serves dist/ at http://localhost:4173 to try it
```

Copy `dist/` to any static host. Three things matter:

- **HTTPS.** Browsers only allow the offline service worker on HTTPS (or `localhost`).
- **Serve it at the root of a domain or subdomain.** Paths in the build are absolute.
- **Unknown paths fall back to `/index.html`.** The app handles its own routes.

`dist/_headers` holds the security headers, including the Content Security Policy that stops the
page from talking to any other origin. Cloudflare Workers, Cloudflare Pages and Netlify read that
file as it is. On
another host, set the same headers in its own configuration. The policy is also in the page as a
`<meta>` tag, so the app stays locked down even if the headers are missing.

Nothing in the build calls home. The app makes no request to any origin but the one it is served
from, and a test in this repository fails if that ever changes.

**Feedback address (optional).** Set `VITE_FEEDBACK_EMAIL` to one plain email address when you
build, and the app and its help page offer "Report bugs", which opens the user's own email
program. Without it, no Report bugs control is shown.

## Documentation

| Document | What it is |
| --- | --- |
| [Help for users](help/index.html) | Triya Board's own help page, served at `/help/` by the app (the help button in the editor's bottom right corner) |
| [Product requirements](<Triya Board — Product Requirements Document (v0.2) (export).md>) | What is being built, and why |
| [Architecture](docs/ARCHITECTURE.md) | How it is built |
| [Development plan](docs/PLAN.md) | Thirteen phases, with one file each in [docs/phases](docs/phases) |
| [Status](docs/STATUS.md) | Where development stands |
| [Requirement traceability](docs/REQUIREMENTS.md) | Every requirement, its phase and its test |
| [Decisions](docs/DECISIONS.md) | Why things are the way they are |
| [Testing](docs/TESTING.md) | How correctness is checked |
| [Open data format](docs/DATA-FORMAT.md) | The export and mirror layout |
| [Milestone gates](docs/MILESTONES.md) | Hands-on checks between phases |
| [Autodrive](docs/AUTODRIVE.md) | How a Claude session runs a phase |
| [Repository setup](docs/REPO-SETUP.md) | GitHub and Cloudflare settings |
| [Deploying](docs/DEPLOY.md) | Staging, PR previews and the release button on Cloudflare Workers |
| [Contributing](CONTRIBUTING.md) | How to run, test and change the code |
| [Third-party notices](THIRD-PARTY-NOTICES.md) | Dependencies, fonts and their licences |
| [CLAUDE.md](CLAUDE.md) | Working rules for Claude sessions |

## Licence

[MIT](LICENSE). The open-source work Triya Board is built from, fonts included, is listed with
its licences in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
