/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Run Playwright inside a spec, to test the test tooling itself: the inner tests are a new top-level
 * Playwright process with their own config or spec file, and their outcome is read from its JSON report. The
 * outer test is red when the tooling does not do what it promises, and cannot be fooled by a failure for
 * another reason, because it reads which inner test failed and with which message.
 *
 * Used by `e2e/web/shots-helper.spec.ts` and `e2e/web/credentials-required.spec.ts`.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';

// Playwright runs from the repository root (where `playwright.config.ts` is).
const ROOT = process.cwd();
const requireFromRoot = createRequire(path.join(ROOT, 'package.json'));

export interface INestedResult {
    title: string;
    status: string;
    message: string;
}

interface IJsonResult {
    status?: string;
    error?: { message?: string };
    errors?: { message?: string }[];
}

interface IJsonSuite {
    specs?: { title: string; tests?: { results?: IJsonResult[] }[] }[];
    suites?: IJsonSuite[];
}

// The report keeps the terminal colour codes of the messages.
const COLOUR_CODES = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g');

/** The tests of a Playwright JSON report, flattened: title, final status and the error text of each. */
export function readNestedResults(jsonFile: string): INestedResult[] {
    const report = JSON.parse(fs.readFileSync(jsonFile, 'utf8')) as IJsonSuite;
    const found: INestedResult[] = [];
    const walk = (suite: IJsonSuite): void => {
        for (const spec of suite.specs ?? []) {
            for (const entry of spec.tests ?? []) {
                const last = entry.results?.[entry.results.length - 1];
                const text = [last?.error?.message, ...(last?.errors ?? []).map((error) => error.message)].join('\n');
                found.push({ title: spec.title, status: last?.status ?? 'missing', message: text.replace(COLOUR_CODES, '') });
            }
        }
        for (const child of suite.suites ?? []) walk(child);
    };
    walk(report);
    return found;
}

/**
 * Run `playwright test <playwrightArgs>` in a separate process and return the inner tests' results.
 * `remove` names environment variables the inner run must not see; `set` adds some.
 */
export function runNested(
    playwrightArgs: string[],
    options: { remove?: string[]; set?: Record<string, string> } = {},
): { results: INestedResult[]; byTitle: (title: string) => INestedResult; output: string } {
    const out = fs.mkdtempSync(path.join(os.tmpdir(), 'qa-nested-'));
    try {
        const jsonFile = path.join(out, 'result.json');
        const env: NodeJS.ProcessEnv = { ...process.env };
        // The inner run is a new top-level Playwright run, not a child of this worker.
        for (const key of Object.keys(env)) {
            if (key.startsWith('TEST_') || key.startsWith('PW_') || key.startsWith('PLAYWRIGHT_')) delete env[key];
        }
        for (const key of options.remove ?? []) delete env[key];
        Object.assign(env, options.set ?? {}, {
            PLAYWRIGHT_JSON_OUTPUT_NAME: jsonFile,
            QA_NESTED_JSON: jsonFile,
            QA_NESTED_OUT: path.join(out, 'output'),
        });
        const run = spawnSync(process.execPath, [requireFromRoot.resolve('@playwright/test/cli'), 'test',
            ...playwrightArgs,
            // The report goes to `PLAYWRIGHT_JSON_OUTPUT_NAME`, the artifacts to the temp folder: nothing lands in the repository.
            '--reporter=json',
            '--output',
            path.join(out, 'output'),
        ], {
            env,
            encoding: 'utf8',
            windowsHide: true,
            cwd: ROOT,
        });
        const output = `${run.stdout}\n${run.stderr}`;
        if (!fs.existsSync(jsonFile)) throw new Error(`The inner Playwright run wrote no report:\n${output}`);
        const results = readNestedResults(jsonFile);
        return {
            results,
            output,
            byTitle: (title) => {
                const found = results.find((result) => result.title === title);
                if (!found) throw new Error(`The inner test "${title}" did not run (ran: ${results.map((result) => result.title).join(', ')})`);
                return found;
            },
        };
    } finally {
        fs.rmSync(out, { recursive: true, force: true });
    }
}
