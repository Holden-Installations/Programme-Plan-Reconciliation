# Plan Reconciliation

A monday board view that compares a project board with the project's MS Project XML file and lists every
difference: names, start and finish dates, durations, % complete, parent tasks, dependencies, scheduling mode
and constraints. It reads the XML file attached to the project's item on the Projects board, or a file chosen
from your computer, and can download the differences as a CSV report.

## Status

- Code taken from the deployed app (**v1 - build 2026-12-07a**) on 10 Dec 2026 and split into the files below.
  The code is unchanged: checked side by side against the original with a test board and plan file, every
  screen, the CSV report and the comparison results were identical.
- **Known issue in the live app:** on load it stops with "Reading the board columns failed. Graphql validation
  errors". monday rejects the first query (`fetchBoardMeta` in `js/prc-board.js`). The full monday error is
  under *Details* on that screen or in *Download log*; that text is needed to fix it. The live app sends no API
  version, so it uses the account default; a change to that default is the most likely cause. This repository
  now sends a fixed version (2026-07, see below), so check whether the error remains after the next deploy.
- Not deployed from this repo yet: waiting for collaborator access to the monday app.

## Files

| File | What it holds |
|---|---|
| `index.html` | Page shell; loads the files below in order |
| `css/prc-styles.css` | All styles |
| `js/vendor/monday-sdk-js-0.5.9.min.js` | The monday SDK, exactly as bundled in the deployed app |
| `js/prc-core.js` | App name and version, screen state, small helpers |
| `js/prc-monday-api.js` | monday API calls (fixed API version, retries) and saved settings |
| `js/prc-settings.js` | Column mapping, what to compare, column auto-detection |
| `js/prc-board.js` | Board and items, the linked Projects item, downloading the XML file |
| `js/prc-plan-xml.js` | Reading the MS Project XML export |
| `js/prc-reconcile.js` | The comparison itself |
| `js/prc-load.js` | Start-up, refresh, choosing a file, saving settings |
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

## Deploying

`.github/workflows/deploy.yml` uses Holden's shared monday deploy workflow, but **only runs when started by
hand** (Actions tab > Plan Reconciliation CI/CD > Run workflow). Pushes to `main` do not deploy.

Before the first deploy:
1. Set `app_id` in `deploy.yml` to the Plan Reconciliation app id from the monday developer centre.
2. The `MONDAY_API_TOKEN` organisation secret's user must be a collaborator on the app.
3. To deploy on every push, add the `push` and `pull_request` triggers described at the top of `deploy.yml`.

When you change a file, bump `APP_VERSION` in `js/prc-core.js` and the `?v=` stamp in `index.html`
(currently `20261210`) so browsers fetch the new copy.
