# Plan Reconciliation

A monday board view that compares a project board with the project's MS Project XML file and lists every
difference: names, start and finish dates, durations, % complete, parent tasks, dependencies, scheduling mode
and constraints. It reads the XML file attached to the project's item on the Projects board, or a file chosen
from your computer, and can download the differences as a CSV report. It saves the last comparison and shows it
when the view opens, reading the board again only on Refresh or when a newer XML file is attached.

## Status

- Code taken from **v5 - build 2026-12-09b** (received 14 Dec 2026) and split into the files below. The code
  is unchanged: checked side by side against the original with a test board and plan file, every screen,
  sorting and filters, saved data, the CSV report and the comparison results were identical.
- **Known issue seen in the live app (v1):** on load it stopped with "Reading the board columns failed. Graphql
  validation errors". monday rejected the first query (`fetchBoardMeta` in `js/prc-board.js`). That query is
  the same in v5. This repository now sends a fixed API version (2026-07), so check whether the error remains
  after the first deploy. The full monday error is under *Details* on that screen or in
  *Download log*; that text is needed to fix it. The live app sent no API version, so it used the account default.
- Repository changes on top of that version (build **v5 - build 2026-12-14a**): the API version is fixed to
  2026-07 and errors are reported through `js/monitoring.js` (both below).

## Files

| File | What it holds |
|---|---|
| `index.html` | Page shell; loads the files below in order |
| `css/prc-styles.css` | All styles |
| `js/vendor/monday-sdk-js-0.5.9.min.js` | The monday SDK, exactly as bundled in the deployed app |
| `js/prc-core.js` | App name and version, screen state, small helpers |
| `js/monitoring.js` | Error monitoring (loaded first) |
| `js/prc-monday-api.js` | monday API calls (fixed API version, retries) and saved settings |
| `js/prc-cache.js` | Saved data: the last comparison, compressed, kept in monday storage |
| `js/prc-settings.js` | Column mapping, what to compare, column auto-detection |
| `js/prc-board.js` | Board and items, the linked Projects item, downloading the XML file |
| `js/prc-plan-xml.js` | Reading the MS Project XML export |
| `js/prc-reconcile.js` | The comparison itself |
| `js/prc-load.js` | Start-up, check for a newer file, refresh, choosing a file, saving settings |
| `js/prc-views.js` | Every screen |
| `js/prc-export.js` | CSV report and downloads |
| `js/prc-app.js` | Clicks, inputs, drag and drop, test hook, start-up (loaded last) |

The load order in `index.html` matters. All files share one scope, so a new top-level name must not reuse one
from another file. Set `window.__mondayStub` before the scripts load to run the app against a fake monday.

## monday.com API version

All monday.com calls use API version **2026-07**, the same as the n8n workflows (handover document, Section 9.1).
It is set in `js/prc-monday-api.js` (`const API_VERSION = '2026-07';`) and sent on every call. There is no
fallback to older versions: if monday refuses the version, the error is shown instead of the app quietly
switching versions.

To move to a newer API version, change `API_VERSION` in `js/prc-monday-api.js`, test on a test board, and release.

## Error monitoring

`js/monitoring.js` is loaded first (same file as the Leadership report). Failed monday calls are reported once
after their retries are used up, and load failures are reported with a short label. If the file fails to load,
do-nothing stand-ins in the app keep it working.

## Deploying

Every push to `main` deploys automatically through `.github/workflows/deploy.yml`, which uses Holden's shared
monday deploy workflow (`Holden-Installations/shared-workflows`). Pull requests into `main` run the same checks.
It can also be started by hand from the Actions tab.

- `app_id` in `deploy.yml` must be the Plan Reconciliation app id from the monday developer centre.
- The `MONDAY_API_TOKEN` organisation secret is used; its monday user must be a collaborator on the app.

When you change a file, bump `APP_VERSION` in `js/prc-core.js` and the `?v=` stamp in `index.html` (currently `20261214`) so browsers fetch the new copy.
