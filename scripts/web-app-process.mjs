/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Process identity for `scripts/test-dev.mjs`: which program answers on the web app's port, and is the
 * process named in the launcher's metadata still the one the launcher started?
 *
 * The launcher starts `node <expo cli> start --port <port>` and keeps its pid, port and start time in a
 * file. A pid is only a number: after a restart or a crash the same number can belong to an unrelated
 * program, and any program can listen on the port. So nothing is reused or stopped on the strength of a
 * number or an HTTP answer alone: the process must be positively identified by its command line (it runs
 * this checkout's Expo CLI) and, for the recorded pid, by its start time (it started no later than the
 * launcher recorded it). Everything here that asks the operating system takes the answer as a function
 * argument, so the decisions can be tested with disposable processes (`__tests__/unit/webAppProcess.test.mjs`).
 */
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const IS_WIN = process.platform === 'win32';

/** A command line or path in one form: forward slashes, lower case (Windows paths are case-insensitive). */
export function normalizeForMatch(text) {
    return String(text ?? '').replace(/\\/g, '/').toLowerCase();
}

/**
 * `{ startedAt: Date, command: string }` of process `pid`, or `null` when there is no such process.
 * Windows asks `Win32_Process` (name, command line and creation time of any process of the user), elsewhere `ps`.
 */
export function processInfo(pid) {
    const number = Number(pid);
    if (!Number.isInteger(number) || number <= 0) return null;
    if (IS_WIN) {
        const result = spawnSync(
            'powershell',
            [
                '-NoProfile',
                '-NonInteractive',
                '-Command',
                `$p = Get-CimInstance Win32_Process -Filter "ProcessId=${number}" -ErrorAction SilentlyContinue; `
                + 'if ($p) { $p.CreationDate.ToUniversalTime().ToString("o"); $p.CommandLine }',
            ],
            { encoding: 'utf8', windowsHide: true },
        );
        const [started, ...command] = (result.stdout ?? '').split(/\r?\n/);
        const startedAt = new Date(started);
        if (!started || Number.isNaN(startedAt.getTime())) return null;
        return { startedAt, command: command.join('\n').trim() };
    }
    const started = spawnSync('ps', ['-o', 'lstart=', '-p', String(number)], { encoding: 'utf8' }).stdout?.trim();
    if (!started) return null;
    const command = spawnSync('ps', ['-o', 'command=', '-p', String(number)], { encoding: 'utf8' }).stdout?.trim() ?? '';
    const startedAt = new Date(started);
    return { startedAt: Number.isNaN(startedAt.getTime()) ? new Date(0) : startedAt, command };
}

/** The process that listens on `port` (any local address), or `null`. */
export function listenerPid(port) {
    const number = Number(port);
    if (!Number.isInteger(number) || number <= 0) return null;
    if (IS_WIN) {
        const result = spawnSync(
            'powershell',
            [
                '-NoProfile',
                '-NonInteractive',
                '-Command',
                `(Get-NetTCPConnection -State Listen -LocalPort ${number} -ErrorAction SilentlyContinue | Select-Object -First 1).OwningProcess`,
            ],
            { encoding: 'utf8', windowsHide: true },
        );
        const pid = Number((result.stdout ?? '').trim());
        return Number.isInteger(pid) && pid > 0 ? pid : null;
    }
    const result = spawnSync('lsof', ['-ti', `tcp:${number}`, '-sTCP:LISTEN'], { encoding: 'utf8' });
    const pid = Number((result.stdout ?? '').split('\n')[0]?.trim());
    return Number.isInteger(pid) && pid > 0 ? pid : null;
}

/** A short description of a process for a message: its command line, shortened. */
export function describeProcess(info, pid) {
    if (!info) return `process ${pid}`;
    const text = info.command || '(command line not readable)';
    return `process ${pid}: ${text.length > 200 ? `${text.slice(0, 200)}…` : text}`;
}

/**
 * Is `info` a process of this checkout's web app: a node process running its Expo CLI (`expoCli`, the
 * absolute path of `expo/bin/cli`) with the `start` command?
 */
export function isOurApp(info, expoCli) {
    if (!info?.command) return false;
    const command = normalizeForMatch(info.command);
    const cli = normalizeForMatch(path.resolve(expoCli));
    return command.includes(cli) && /\sstart(\s|$)/.test(command);
}

/**
 * What the launcher's metadata `web` (`{ pid, startedAt }`) names now: `gone` (no such process), `foreign`
 * (a process with that number exists but is not this app, or started after the launcher recorded it: the
 * number was reused) or `ours`.
 */
export function classifyRecorded(web, expoCli, lookup = processInfo) {
    if (!web?.pid) return { state: 'gone', info: null };
    const info = lookup(web.pid);
    if (!info) return { state: 'gone', info: null };
    const recordedAt = Date.parse(web.startedAt ?? '');
    if (!isOurApp(info, expoCli)) return { state: 'foreign', info };
    // Two seconds of slack: the launcher records the time just after it starts the process.
    if (!Number.isNaN(recordedAt) && info.startedAt.getTime() > recordedAt + 2000) return { state: 'foreign', info };
    return { state: 'ours', info };
}

/**
 * Decide what `test:dev` does about the port of the web app, without side effects.
 *
 * @param {{ answers: boolean, holder: number | null, holderInfo: object | null, expoCli: string, port: number }} facts
 * @returns {{ action: 'start' | 'reuse' | 'refuse', message?: string }}
 */
export function decideWebApp({ answers, holder, holderInfo, expoCli, port }) {
    if (!holder && !answers) return { action: 'start' };
    if (holder && isOurApp(holderInfo, expoCli)) {
        return answers
            ? { action: 'reuse' }
            : {
                action: 'refuse',
                message: `The web app of this checkout (${describeProcess(holderInfo, holder)}) holds port ${port} but does not answer yet or any more. `
                    + 'Run `npm run test:dev:stop`, then try again.',
            };
    }
    const who = holder ? describeProcess(holderInfo, holder) : 'a program that could not be identified';
    return {
        action: 'refuse',
        message: `Port ${port} is used by ${who}, which is not this checkout's mobile web app (a node process running its Expo CLI), so nothing was started or reused and no journey ran. `
            + 'Stop that program, or choose another port with TPFWB_E2E_MOBILE_PORT.',
    };
}
