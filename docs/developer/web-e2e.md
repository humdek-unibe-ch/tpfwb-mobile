/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
# Web end-to-end specs (Playwright on the web build)

Audience: Mobile developers and testers.
Status: active.
Applies to: TPF Workbench mobile app (`tpfwb-mobile`), the web build only.
Last verified: 2026-12-24 (accessibility spec, captions journey, GitHub workflow `e2e-web.yml`, static export for CI); 2026-12-14 (rebrand close-out: old short names renamed, D296); 2026-12-07.
Source of truth: `scripts/test-dev.mjs`, `scripts/web-app-process.mjs`, `playwright.config.ts`, `e2e/web/`, `e2e/web/utils/shots.ts`, `e2e/web/utils/stack.ts`, `e2e/web/utils/signIn.ts`, `e2e/web/utils/nested.ts`, `e2e/web/utils/a11y.ts`, `e2e/web/a11y.spec.ts`, `.github/workflows/e2e-web.yml`, `package.json`, `tpfwb-backend/docker-compose.test.yml`.

A quick proof of a screen you changed: Playwright drives the app's **web build** (React Native Web, in Chromium at phone size) against the **kept-alive QA stack** of the web frontend, and can save a picture of every state. Running one spec takes well under a minute, against minutes for the native Maestro flows. The native flows in `e2e/golden/*.yaml` (see [development.md](development.md)) are unchanged; this is a second, faster layer, not a replacement.

## Run a spec

1. Start the QA stack once, in the frontend repository: `npm run e2e:up` (backend on 8100, web on 3100; see `tpfwb-frontend/docs/developer/e2e-profiles.md`). It writes `.e2e-stack/state.json`.
2. In this repository: `npm run test:dev -- e2e/web/sign-in.spec.ts` (or `-- --grep "<title>"`). With pictures: `TPFWB_E2E_SHOTS=<folder> npm run test:dev -- e2e/web/sign-in.spec.ts`.
3. When you are done: `npm run test:dev:stop` stops the web app this script started, and `npm run e2e:down` in the frontend stops the stack. The stop acts on the recorded pid only while that process is positively the app the script started (its command line runs this checkout's Expo CLI and it started no later than recorded); a pid the system reused for another program is reported and left alone, the stale record is removed. It waits until the process is gone and fails when it is not.

`test:dev` does three things, in order:

- **Finds the stack.** It reads the frontend's state file (`../tpfwb-frontend/.e2e-stack/state.json`; `TPFWB_FRONTEND_DIR` moves the frontend checkout, `TPFWB_E2E_STATE_FILE` the file itself). Without it, or when the stack's backend does not answer, it exits 1 with "start the QA stack: `npm run e2e:up` in tpfwb-frontend".
- **Serves the app.** It reuses the web app only when **this checkout's own** runs on `TPFWB_E2E_MOBILE_PORT` (default 8190): the listener of the port must be a node process running this checkout's Expo CLI with `start` (`scripts/web-app-process.mjs`; an HTTP answer alone is not enough). Any other program on the port, or a program of this checkout that holds the port without answering, is an error that names the program and what to do (stop it, or set another port); it is raised before a journey runs, and nothing is started, reused or stopped. When the port is free it starts `expo start --localhost --port 8190` (Metro) detached, waits until the web bundle is built and leaves it running for the next run. Its record (`web.json`: pid, port, start time) and log are in `node_modules/.cache/tpfwb-e2e-web/`. Metro serves the sources directly, so an edit of a component shows in the next run without a rebuild (checked 2026-12-07: a changed title appeared in the next picture). Locally a static `expo export -p web` is not used, because every edit would need a rebuild. When `TPFWB_MOBILE_WEB_DIST` names the folder of `npm run web:build`, the launcher serves that export on the same port and stops it when Playwright ends: the GitHub workflow uses this path, because a cold runner is slow to bundle.
- **Runs Playwright** (Chromium only, `e2e/web/**/*.spec.ts`, one worker on Windows because the stack's `php -S` backend answers one request at a time) with the app's address, the stack's backend and the QA persona credentials in the environment. It resets nothing and the specs never reset the stack.

`npx playwright test --list` lists the specs without a stack.

## How the app finds the QA backend

A dev build of the app asks for a backend in the server picker and keeps the choice in `localStorage` under `tpfwb.server_url` on the web (`providers/ServerProvider.tsx`, `services/secureStore.ts`). `playwright.config.ts` gives every browser context that storage (`serverStorageState()` in `e2e/web/utils/stack.ts`) with the stack's `backendUrl`, so the picker never shows and no manual step is needed. It also sets `tpfwb.dev_mode` to `{"deviceFrameEnabled":false}`: the dev build otherwise draws the app inside a phone bezel, which takes room from the 375 × 812 window. A context you open yourself with `browser.newContext()` has to pass `storageState: serverStorageState()`.

The QA persona `qa.user` signs in with `QA_USER_EMAIL` and `QA_USER_PASSWORD` from the environment. When they are not set, `test:dev` takes the defaults from the frontend harness (`QA_DEFAULTS` in `tpfwb-frontend/scripts/e2e-stack-shared.mjs`), so no password is written into this repository. A sign-in journey run without the backend or the credentials (for example `npx playwright test` without `test:dev`) **fails** and names what is missing and how to supply it (`requireSignInPreconditions()` in `e2e/web/utils/stack.ts`); it does not skip, because a skipped journey looks like a pass. `e2e/web/credentials-required.spec.ts` runs `sign-in.spec.ts` with those variables removed and checks the failure and its message.

## Pictures and the console-error rule

`e2e/web/utils/shots.ts` is the mobile copy of the frontend helper (`tpfwb-frontend/e2e/utils/shots.ts`); the two must match in API, sizes, file names and rule, with one deliberate difference: here the expected console messages are named per test (see below), there is one global list. Import `test` and `expect` from it, not from `@playwright/test`:

```ts
import { expect, pageShots, test } from './utils/shots';

test('a visitor sees the sign-in form', async ({ page }) => {
    const shots = pageShots(page);              // before the page is opened
    await page.goto('/login');
    await shots.take('mobile-sign-in', 'phone', 'empty');
});
```

- `take(checkId, size, state)` sets the window to the size (`desktop` 1440 × 900 or `phone` 375 × 812; the mobile specs use `phone`), waits until the app has no `/cms-api/v1/` request in flight and none started for 1.2 s, and saves `<TPFWB_E2E_SHOTS>/<checkid>-<size>-<state>.png` (lower case, letters and digits joined by dashes) only when `TPFWB_E2E_SHOTS` names a folder. Without the variable nothing is written. Pictures are not committed.
- A console error or an uncaught page error of a page that has `pageShots` fails the test when it ends and names the message, unless the test declared it: `pageShots(page, { allow: ['signed-out-visitor'] })`. The allowances are named in `CONSOLE_ALLOWANCES`, each with its reason and limited to one message and one backend route: `signed-out-visitor` (the 401 of the user-data read and the token renewal of a visitor who is not signed in) and `refused-sign-in` (the 401 of the sign-in call after a wrong password). A test that does not declare one fails on that message; a 401 of any other call fails whatever was declared. There is no allowance for the live-notice stream: the QA hub lists the app's origin, so the stream works and an error about it is a defect.
- `e2e/web/shots-helper.spec.ts` tests the helper itself and needs only a browser. It starts the inner tests of `console-rule.fixture.ts` in their own Playwright process (`e2e/web/utils/nested.ts`, config `console-rule.fixture.config.ts`) and reads their JSON report: a console error, a page error and an undeclared, wrongly scoped or another route's 401 must fail with the rule's message, a declared allowance and a clean page must pass, and an unrelated failure must not be blamed on the rule. The outer test is red when capture, enforcement or the allowance scope breaks (each was turned off once to check it).

`e2e/web/sign-in.spec.ts` takes three pictures (empty sign-in, refused sign-in, the start page after `qa.user` signs in). Its checks are positive: a refused sign-in shows the status 401 **and** an alert on the screen and the sign-in form stays; a successful sign-in leaves `/login`, the form is gone and the account menu names `qa.user` and offers "Log out" (`e2e/web/utils/signIn.ts`).

## Accessibility

`e2e/web/a11y.spec.ts` runs axe-core (`e2e/web/utils/a11y.ts`) over the whole page and fails on any `serious` or `critical` finding. It checks the empty sign-in form in light mode, the home page, the `qa-entries` list, the add form of that list, and the Impressum. A second test publishes a page with a video, a captions file and a transcript, then checks that the caption "Caption at the start" is on screen and that opening the transcript shows both paragraphs. `qa-feedback` is web-only, so the app answers 404 for it; the form screen is the add sheet of `qa-entries`. HeroUI Native's Switch sets `aria-valuetext` on `role="switch"`, which axe rejects; that control is excluded by `.switch__root`, with the reason in the helper.

## Journeys on GitHub

`.github/workflows/e2e-web.yml` runs on every pull request of this repository and on demand. One job, 30 minutes: MySQL 8.4, Redis 8 and Mercure 1.1.9; checkouts of the app, the backend, the web and shared (same branch, else `main`); PHP 8.5 and Node 26; `npm run e2e:up` in the web; `npm run web:build`; then `npm run test:dev -- e2e/web` with `TPFWB_MOBILE_WEB_DIST=dist`. On failure the Playwright results and the stack logs are kept for 7 days.

## Live notices on the QA stack

The web build subscribes to the live-notice stream with a credentialed `EventSource` (the hub cookie, `hooks/useAclEventStream.ts`), which a browser only accepts when the hub answers with the app's own origin, not `*`. The test hub of the QA stack (`tpfwb-backend/docker-compose.test.yml`, host port 3002) therefore lists `cors_origins` explicitly: the frontend (`localhost`/`127.0.0.1` on 3000 and 3100) and the mobile web app (8190). `MERCURE_TEST_CORS_ORIGINS` (space separated) replaces the list when a port is moved, for the `docker compose` run that starts the hub (the quick stack's `npm run e2e:up` does it). `e2e/web/live-notice.spec.ts` shows it works: after `qa.user` signs in, the app's stream opens on the hub with credentials and without a console error, then `qa.user` saves a record into the seeded `qa-feedback` form with a run-unique value and the page receives a `changed` notice (`{"v":1,"tags":["table:<id>"]}`). Checked once with the old `cors_origins *`: the stream does not open and the test fails on the browser's CORS error.

## What the web build cannot prove

React Native Web draws the same components, so layout, text, forms and navigation are proven here. These stay checks on a device or in the mobile preview (the browser log): camera and microphone, push notifications, secure storage (the web falls back to `localStorage`), haptics, the image cache, and a plugin's WebView bridge (the SurveyJS runtime). A web pass is no proof for them.

## Gates

`playwright.config.ts` and `e2e/web/` are part of `npm run lint -- --max-warnings=0`, `npm run typecheck` and `npm run headers:check`. `npm test` (the Node test runner over `__tests__/**/*.test.mjs`) does not pick up the Playwright specs, but it does run `__tests__/unit/webAppProcess.test.mjs`: the launcher's decisions (reuse, refuse an unrelated listener, stop only the identified process, a reused pid is foreign) checked with disposable processes and a disposable HTTP listener. The Playwright specs run on a pull request through `.github/workflows/e2e-web.yml`.
