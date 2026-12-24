#!/usr/bin/env node
/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * `npm run test:dev -- <spec files or --grep ...>`: run Playwright specs of `e2e/web/` against the mobile
 * app's web build, which talks to the kept-alive QA stack of `tpfwb-frontend` (`npm run e2e:up`).
 *
 *   npm run test:dev -- e2e/web/sign-in.spec.ts
 *   TPFWB_E2E_SHOTS=<folder> npm run test:dev -- e2e/web/sign-in.spec.ts
 *   npm run test:dev:stop                      stop the web app this script started
 *
 * What it does, in order:
 *   1. reads the state file of the QA stack (`TPFWB_E2E_STATE_FILE`, default
 *      `<frontend>/.e2e-stack/state.json`; the frontend is `TPFWB_FRONTEND_DIR`, else the sibling
 *      checkout) and refuses to run without it;
 *   2. uses the web app when THIS checkout's own already runs on `TPFWB_E2E_MOBILE_PORT` (default 8190:
 *      a node process running its Expo CLI), else starts `expo start` (Metro, so an edit of a component
 *      shows in the next run without a rebuild) detached and waits until its web bundle is built (the first
 *      start takes minutes, later ones seconds). Any other program on the port is an error that names it,
 *      before a journey runs (`scripts/web-app-process.mjs`). When `TPFWB_MOBILE_WEB_DIST` names the
 *      folder of `npm run web:build`, that export is served on the same port instead of Metro: a cold
 *      GitHub runner is slow to bundle, and CI already has the export;
 *   3. runs Playwright (Chromium, phone size) on the named specs with the app's address, the stack's backend
 *      and the QA persona credentials in the environment. It resets nothing.
 *
 * The web app is left running for the next run; `npm run test:dev:stop` (or `--stop`) ends it, and only it:
 * the recorded pid is stopped only while it is positively the app this script started (command line and start
 * time), so a pid the system reused for another program is never touched. Docs:
 * `docs/developer/web-e2e.md`.
 */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { classifyRecorded, decideWebApp, describeProcess, listenerPid, processInfo } from './web-app-process.mjs';

const MOBILE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const IS_WIN = process.platform === 'win32';
const requireFromHere = createRequire(import.meta.url);

// Pid file and log live in the package cache: git and the header check ignore it.
const WORK_DIR = path.join(MOBILE_ROOT, 'node_modules', '.cache', 'tpfwb-e2e-web');
const WEB_FILE = path.join(WORK_DIR, 'web.json');
const WEB_LOG = path.join(WORK_DIR, 'web.log');

const FRONTEND_DIR = path.resolve(process.env.TPFWB_FRONTEND_DIR || path.join(MOBILE_ROOT, '..', 'tpfwb-frontend'));
const STATE_FILE = path.resolve(
    process.env.TPFWB_E2E_STATE_FILE || path.join(FRONTEND_DIR, '.e2e-stack', 'state.json'),
);
const WEB_PORT = Number(process.env.TPFWB_E2E_MOBILE_PORT || 8190);
const WEB_URL = `http://localhost:${WEB_PORT}`;
const START_TIMEOUT_MS = 15 * 60 * 1000;
const EXPO_CLI = requireFromHere.resolve('expo/bin/cli');
const STATIC_DIST = process.env.TPFWB_MOBILE_WEB_DIST
    ? path.resolve(MOBILE_ROOT, process.env.TPFWB_MOBILE_WEB_DIST)
    : null;

const STATIC_TYPES = {
    '.css': 'text/css; charset=utf-8',
    '.gif': 'image/gif',
    '.html': 'text/html; charset=utf-8',
    '.ico': 'image/x-icon',
    '.jpeg': 'image/jpeg',
    '.jpg': 'image/jpeg',
    '.js': 'text/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.map': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.svg': 'image/svg+xml',
    '.ttf': 'font/ttf',
    '.txt': 'text/plain; charset=utf-8',
    '.webp': 'image/webp',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
};

function fail(message, code = 1) {
    process.stderr.write(`${message}\n`);
    process.exit(code);
}

function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

function readJson(file) {
    try {
        return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
        return null;
    }
}

function isAlive(pid) {
    if (!pid) return false;
    try {
        process.kill(pid, 0);
        return true;
    } catch (error) {
        return error?.code === 'EPERM';
    }
}

function killTree(pid) {
    if (!pid) return;
    if (IS_WIN) {
        spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
    } else {
        try {
            process.kill(-pid, 'SIGTERM');
        } catch {
            try {
                process.kill(pid, 'SIGTERM');
            } catch {
                // already gone
            }
        }
    }
}

/** Does something answer HTTP on `url` within `timeoutMs`? Any status counts. */
async function answers(url, timeoutMs = 4000) {
    try {
        await fetch(url, { signal: AbortSignal.timeout(timeoutMs), redirect: 'manual' });
        return true;
    } catch {
        return false;
    }
}

/** Wait until process `pid` is gone, at most `timeoutMs`. */
async function waitGone(pid, timeoutMs = 15_000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        if (!processInfo(pid)) return true;
        await sleep(250);
    }
    return !processInfo(pid);
}

/**
 * Stop the web app this script started, and only that: the recorded pid is a number, so the process it
 * names is identified first (it runs this checkout's Expo CLI and started no later than recorded). A
 * number that now belongs to another program is never touched.
 */
async function stopWebApp() {
    const web = readJson(WEB_FILE);
    if (!web?.pid) {
        process.stdout.write('No web app of test:dev is recorded; nothing to stop.\n');
        return;
    }
    const { state: recorded, info } = classifyRecorded(web, EXPO_CLI);
    if (recorded === 'ours') {
        killTree(web.pid);
        if (!(await waitGone(web.pid))) {
            fail(`The web app (pid ${web.pid}, port ${web.port}) did not stop; stop it by hand. The record in ${WEB_FILE} was kept.`);
        }
        process.stdout.write(`Stopped the web app (pid ${web.pid}, port ${web.port}).\n`);
    } else if (recorded === 'foreign') {
        process.stdout.write(
            `The recorded pid ${web.pid} now belongs to another program (${describeProcess(info, web.pid)}), `
                + 'not to the web app test:dev started; nothing was stopped. The stale record was removed.\n',
        );
    } else {
        process.stdout.write('The recorded web app was already gone.\n');
    }
    fs.rmSync(WEB_FILE, { force: true });
}

const args = process.argv.slice(2);

if (args.includes('--stop')) {
    await stopWebApp();
    process.exit(0);
}

// 1. The QA stack.
const state = readJson(STATE_FILE);
if (!state?.backendUrl || !state?.frontendUrl) {
    fail(
        'test:dev needs the kept-alive QA stack: start the QA stack: `npm run e2e:up` in tpfwb-frontend '
            + `(state file looked for: ${STATE_FILE}; TPFWB_E2E_STATE_FILE moves it).`,
    );
}
if (!(await answers(state.backendUrl))) {
    fail(
        `The QA stack's backend ${state.backendUrl} does not answer (a stale state file?): run \`npm run e2e:down\` and `
            + 'start the QA stack again: `npm run e2e:up` in tpfwb-frontend.',
    );
}
if (args.length === 0) {
    fail('test:dev runs the specs you name against the QA stack: `npm run test:dev -- e2e/web/<spec>.spec.ts` (or `-- --grep "<title>"`).', 2);
}

// The QA persona credentials: environment first, then the defaults of the frontend harness (one home,
// `QA_DEFAULTS` in its `scripts/e2e-stack-shared.mjs`); no password is written into this repository.
let qaDefaults = {};
try {
    const shared = await import(pathToFileURL(path.join(FRONTEND_DIR, 'scripts', 'e2e-stack-shared.mjs')).href);
    qaDefaults = shared.QA_DEFAULTS ?? {};
} catch {
    // Without the frontend checkout only the environment supplies the credentials; the specs skip when they are missing.
}
const qaEnv = {};
for (const key of ['QA_USER_EMAIL', 'QA_USER_PASSWORD']) {
    const value = process.env[key] || qaDefaults[key];
    if (value) qaEnv[key] = value;
}

// 2. The web app.
async function startWebApp() {
    fs.mkdirSync(WORK_DIR, { recursive: true });
    const log = fs.openSync(WEB_LOG, 'w');
    process.stdout.write(`Starting the mobile web app on ${WEB_URL} (log: ${path.relative(MOBILE_ROOT, WEB_LOG)}) ...\n`);
    const child = spawn(process.execPath, [EXPO_CLI, 'start', '--port', String(WEB_PORT), '--localhost'], {
        cwd: MOBILE_ROOT,
        env: {
            ...process.env,
            BROWSER: 'none',
            EXPO_OFFLINE: '1',
            EXPO_NO_TELEMETRY: '1',
            EXPO_NO_DEPENDENCY_VALIDATION: '1',
            EXPO_NO_GIT_STATUS: '1',
        },
        detached: true,
        stdio: ['ignore', log, log],
        windowsHide: true,
    });
    child.unref();
    fs.writeFileSync(
        WEB_FILE,
        `${JSON.stringify({ pid: child.pid, port: WEB_PORT, url: WEB_URL, startedAt: new Date().toISOString() }, null, 2)}\n`,
    );

    const deadline = Date.now() + START_TIMEOUT_MS;
    let html = '';
    while (Date.now() < deadline) {
        if (!isAlive(child.pid)) {
            fail(`The web app stopped while starting; see ${WEB_LOG}.`);
        }
        try {
            const response = await fetch(WEB_URL, { signal: AbortSignal.timeout(10_000) });
            if (response.ok) {
                html = await response.text();
                break;
            }
        } catch {
            // not listening yet
        }
        await sleep(1000);
    }
    if (!html) fail(`The web app did not answer on ${WEB_URL} within ${START_TIMEOUT_MS / 60000} minutes; see ${WEB_LOG}.`);
    return html;
}

/** Build the web bundle once now, so the first test does not wait for it (and time out). */
async function warmUp(html) {
    const scripts = [...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map((match) => match[1]);
    for (const src of scripts) {
        const url = new URL(src, WEB_URL).href;
        const deadline = Date.now() + START_TIMEOUT_MS;
        let note = Date.now();
        // The request stays open while Metro bundles; a fetch error means Metro is still busy or restarting.
        while (Date.now() < deadline) {
            try {
                const response = await fetch(url, { signal: AbortSignal.timeout(START_TIMEOUT_MS) });
                if (response.ok) {
                    await response.arrayBuffer();
                    break;
                }
                fail(`The web bundle ${src} answered ${response.status}; see ${WEB_LOG}.`);
            } catch (error) {
                if (Date.now() - note > 30_000) {
                    process.stdout.write('... still bundling the web app\n');
                    note = Date.now();
                }
                if (error?.name === 'TimeoutError') fail(`Bundling ${src} took longer than ${START_TIMEOUT_MS / 60000} minutes; see ${WEB_LOG}.`);
                await sleep(2000);
            }
        }
    }
}

/** Serve the Expo web export, with `index.html` for a path that is not a file (client routes). */
function startStaticExport(distDir) {
    if (!fs.existsSync(path.join(distDir, 'index.html'))) {
        fail(`TPFWB_MOBILE_WEB_DIST=${distDir} has no index.html; run \`npm run web:build\` first.`);
    }
    const root = path.resolve(distDir);
    const server = http.createServer((req, res) => {
        const urlPath = decodeURIComponent((req.url ?? '/').split('?')[0]);
        const relative = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
        const candidate = path.resolve(root, relative);
        if (!candidate.startsWith(root + path.sep) && candidate !== root) {
            res.writeHead(403);
            res.end();
            return;
        }
        const file = fs.existsSync(candidate) && fs.statSync(candidate).isFile()
            ? candidate
            : path.join(root, 'index.html');
        const type = STATIC_TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream';
        res.writeHead(200, { 'Content-Type': type });
        fs.createReadStream(file).pipe(res);
    });
    return new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(WEB_PORT, '127.0.0.1', () => resolve(server));
    });
}

let staticServer = null;
if (STATIC_DIST) {
    if (listenerPid(WEB_PORT)) {
        fail(`Port ${WEB_PORT} is already taken; the static export needs it. Stop that program, or set TPFWB_E2E_MOBILE_PORT.`);
    }
    staticServer = await startStaticExport(STATIC_DIST);
    process.stdout.write(`Serving the web export ${STATIC_DIST} on ${WEB_URL}.\n`);
} else {
    // Reuse only this checkout's own web app. Any other program on the port (a different project's dev server, a
    // stale one, something unrelated) is an error that names it, before any journey runs.
    const holder = listenerPid(WEB_PORT);
    const decision = decideWebApp({
        answers: await answers(WEB_URL),
        holder,
        holderInfo: holder ? processInfo(holder) : null,
        expoCli: EXPO_CLI,
        port: WEB_PORT,
    });
    if (decision.action === 'refuse') {
        fail(decision.message);
    } else if (decision.action === 'reuse') {
        process.stdout.write(`Using the mobile web app that already runs on ${WEB_URL} (pid ${holder}).\n`);
    } else {
        const html = await startWebApp();
        await warmUp(html);
        process.stdout.write('The mobile web app is ready.\n');
    }
}

// 3. Playwright.
// One worker on Windows, like the frontend: the stack's single-threaded `php -S` backend answers one request at a time.
const workerArgs = IS_WIN && !args.some((arg) => arg.startsWith('--workers')) ? ['--workers=1'] : [];
const cli = requireFromHere.resolve('@playwright/test/cli');
const child = spawn(process.execPath, [cli, 'test', '--project=chromium', ...workerArgs, ...args], {
    cwd: MOBILE_ROOT,
    env: {
        ...process.env,
        ...qaEnv,
        TPFWB_E2E_MOBILE_URL: WEB_URL,
        TPFWB_E2E_BACKEND_URL: state.backendUrl,
    },
    stdio: 'inherit',
    shell: false,
    windowsHide: true,
});
child.on('error', (error) => fail(error.message));
child.on('close', (code) => {
    if (staticServer) staticServer.close();
    process.exit(code ?? 1);
});
