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

In development. The foundation is in place: a locked-down Excalidraw canvas that installs and works
offline. Drawings are not saved yet; storage arrives in Phase 1. See
[docs/STATUS.md](docs/STATUS.md).

## Run it locally

You need Node.js 22 (see `.nvmrc`) and npm.

```
npm ci             install the pinned dependencies
npm run dev        start the dev server at http://localhost:5173
npm run check      lint, type check, unit tests, production build and size budget
npm run e2e        end-to-end tests in Chromium and iPad WebKit, plus the start-up check
```

`npm run e2e` needs the Playwright browsers once: `npx playwright install chromium webkit`.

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
page from talking to any other origin. Cloudflare Pages and Netlify read that file as it is. On
another host, set the same headers in its own configuration. The policy is also in the page as a
`<meta>` tag, so the app stays locked down even if the headers are missing.

Nothing in the build calls home. The app makes no request to any origin but the one it is served
from, and a test in this repository fails if that ever changes.

## Documentation

| Document | What it is |
| --- | --- |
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
| [CLAUDE.md](CLAUDE.md) | Working rules for Claude sessions |

## Licence

[MIT](LICENSE)
