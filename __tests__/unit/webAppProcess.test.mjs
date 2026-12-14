/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * `scripts/web-app-process.mjs` decides what `npm run test:dev` reuses and stops. The checks use real,
 * disposable processes (a stand-in that carries the Expo CLI path in its command line, an unrelated
 * program, an unrelated HTTP listener), never the developer's web app: a pid or a port alone must not be
 * enough to reuse or to stop anything.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import process from 'node:process';

import {
    classifyRecorded,
    decideWebApp,
    isOurApp,
    listenerPid,
    processInfo,
} from '../../scripts/web-app-process.mjs';

const FAKE_CLI = path.resolve('node_modules', 'fake-expo-for-test', 'bin', 'cli');
const IDLE = 'setInterval(() => {}, 1000)';

/** Start a disposable node process that idles; `extra` ends up in its command line. */
async function spawnIdle(extra = []) {
    const child = spawn(process.execPath, ['-e', IDLE, '--', ...extra], { stdio: 'ignore', windowsHide: true });
    for (let i = 0; i < 100 && !processInfo(child.pid); i += 1) await new Promise((resolve) => setTimeout(resolve, 50));
    return child;
}

async function ended(child) {
    if (child.exitCode !== null || child.signalCode !== null) return;
    const gone = new Promise((resolve) => child.once('exit', resolve));
    child.kill();
    await gone;
}

test('isOurApp: only a process running this checkout\'s Expo CLI with `start`', () => {
    const base = { startedAt: new Date() };
    assert.equal(isOurApp({ ...base, command: `node ${FAKE_CLI} start --port 8190 --localhost` }, FAKE_CLI), true);
    // Windows spells the same path with other slashes and case.
    assert.equal(isOurApp({ ...base, command: `"C:\\node.exe" ${FAKE_CLI.replace(/\//g, '\\').toUpperCase()} start` }, FAKE_CLI), true);
    assert.equal(isOurApp({ ...base, command: `node ${FAKE_CLI} export -p web` }, FAKE_CLI), false);
    assert.equal(isOurApp({ ...base, command: 'node D:\\other\\project\\node_modules\\expo\\bin\\cli start' }, FAKE_CLI), false);
    assert.equal(isOurApp({ ...base, command: 'python -m http.server 8190' }, FAKE_CLI), false);
    assert.equal(isOurApp({ ...base, command: '' }, FAKE_CLI), false);
    assert.equal(isOurApp(null, FAKE_CLI), false);
});

test('classifyRecorded: gone, ours, and a reused pid is foreign', async () => {
    const stand = await spawnIdle([FAKE_CLI, 'start']);
    const stranger = await spawnIdle(['unrelated']);
    try {
        const now = new Date().toISOString();
        assert.equal(classifyRecorded({ pid: stand.pid, startedAt: now }, FAKE_CLI).state, 'ours');
        // The record names a live process that is not the app: the pid was reused.
        assert.equal(classifyRecorded({ pid: stranger.pid, startedAt: now }, FAKE_CLI).state, 'foreign');
        // The process runs the app's command line but started long after the record: also a reused pid.
        const old = new Date(Date.now() - 3_600_000).toISOString();
        assert.equal(classifyRecorded({ pid: stand.pid, startedAt: old }, FAKE_CLI).state, 'foreign');
        assert.equal(classifyRecorded({ pid: 2_147_000_000, startedAt: now }, FAKE_CLI).state, 'gone');
        assert.equal(classifyRecorded({}, FAKE_CLI).state, 'gone');
    } finally {
        await ended(stand);
        await ended(stranger);
    }
});

test('decideWebApp: start, reuse, or refuse an unrelated listener with an actionable message', async () => {
    const stand = await spawnIdle([FAKE_CLI, 'start']);
    const server = http.createServer((request, response) => response.end('not the app'));
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    try {
        const holder = listenerPid(port);
        assert.equal(holder, process.pid, 'the listener of the disposable server is this test process');
        const stranger = decideWebApp({ answers: true, holder, holderInfo: processInfo(holder), expoCli: FAKE_CLI, port });
        assert.equal(stranger.action, 'refuse');
        assert.match(stranger.message, new RegExp(`Port ${port} is used by process ${holder}`));
        assert.match(stranger.message, /TPFWB_E2E_MOBILE_PORT/);

        const unidentified = decideWebApp({ answers: true, holder: null, holderInfo: null, expoCli: FAKE_CLI, port });
        assert.equal(unidentified.action, 'refuse');

        const idleStranger = decideWebApp({ answers: false, holder, holderInfo: processInfo(holder), expoCli: FAKE_CLI, port });
        assert.equal(idleStranger.action, 'refuse', 'a program that holds the port without answering HTTP is no reason to start');

        const ours = decideWebApp({ answers: true, holder: stand.pid, holderInfo: processInfo(stand.pid), expoCli: FAKE_CLI, port });
        assert.deepEqual(ours, { action: 'reuse' });

        const stuck = decideWebApp({ answers: false, holder: stand.pid, holderInfo: processInfo(stand.pid), expoCli: FAKE_CLI, port });
        assert.equal(stuck.action, 'refuse');
        assert.match(stuck.message, /test:dev:stop/);

        assert.deepEqual(decideWebApp({ answers: false, holder: null, holderInfo: null, expoCli: FAKE_CLI, port }), { action: 'start' });
    } finally {
        await new Promise((resolve) => server.close(resolve));
        await ended(stand);
    }
});
