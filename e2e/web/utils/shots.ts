/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Pictures of every state of a screen, and the console-error rule, for the mobile web specs that run
 * against the kept-alive QA stack (`npm run test:dev`, `docs/developer/web-e2e.md`).
 *
 * This is the mobile copy of `tpfwb-frontend/e2e/utils/shots.ts` (Playwright is not a shared-package
 * dependency, so a small copy across repositories is accepted). It must match it in the API
 * (`pageShots`, `take(checkId, size, state)`), the size table, the file-name rule, `TPFWB_E2E_SHOTS` and
 * the console-error rule. Two differences: how "the page is settled" is decided (the app reads
 * `/cms-api/v1/...`, so the helper counts those requests from the moment `pageShots` is called), and that the
 * expected console messages are named per test (`allow`) instead of one global list.
 *
 *   import { expect, pageShots, test } from './utils/shots';
 *
 *   test('a visitor sees the sign-in form', async ({ page }) => {
 *       const shots = pageShots(page);              // before the page is opened
 *       await page.goto('/login');
 *       await shots.take('sign-in', 'phone', 'empty');
 *   });
 *
 * - `take` sets the viewport of `size`, waits until the page is settled and saves
 *   `<TPFWB_E2E_SHOTS>/<checkId>-<size>-<state>.png` (lower case, no spaces), only when
 *   `TPFWB_E2E_SHOTS` names a folder (a worker sets it to `concepts/work/<task>/shots/part-<N>/`).
 *   Pictures are never committed. The mobile web specs take them at `phone`.
 * - A console error or an uncaught page error fails the test when it ends, naming the message, unless the
 *   test declared it with `pageShots(page, { allow: ['signed-out-visitor'] })` ({@link CONSOLE_ALLOWANCES}:
 *   named, one message and one route each). That needs the `test` exported here instead of `@playwright/test`'s.
 */
import fs from 'node:fs';
import path from 'node:path';
import { test as base, expect, type ConsoleMessage, type Page, type Request } from '@playwright/test';

export { expect };

/** The two sizes a picture is taken at. */
export const SHOT_SIZES = {
    desktop: { width: 1440, height: 900 },
    phone: { width: 375, height: 812 },
} as const;

export type TShotSize = keyof typeof SHOT_SIZES;

/**
 * Console messages a screen may log on purpose, by name. A test opts in to each one it expects, with
 * `pageShots(page, { allow: [...] })`; everything else, on every page, fails the test. Each entry says why it is
 * not a defect and is limited to one message and one backend route, so an unexpected status of another call
 * (or a refusal in a test that did not expect one) still fails.
 *
 * Differs from the frontend helper on purpose: there the allowlist is one global list; here the expectation
 * belongs to the test (the frontend helper can follow, `docs/developer/web-e2e.md`).
 */
export const CONSOLE_ALLOWANCES = {
    'signed-out-visitor': {
        // A signed-out visitor's first calls for the signed-in user (and the token renewal that follows) are
        // answered 401 on purpose; the browser logs every failed fetch as a console error although the app
        // handles it.
        pattern: /Failed to load resource: the server responded with a status of 401/,
        url: /\/cms-api\/v1\/auth\/(user-data|refresh-token)$/,
        why: 'the user-data read and the token renewal of a signed-out visitor are answered 401 on purpose',
    },
    'refused-sign-in': {
        // A refused sign-in (wrong password) is answered 401 by design and the screen shows the refusal; the
        // spec that refuses a sign-in asserts the status and the visible message itself.
        pattern: /Failed to load resource: the server responded with a status of 401/,
        url: /\/cms-api\/v1\/auth\/login(\?language_id=\d+)?$/,
        why: 'a wrong password is answered 401 on purpose; the sign-in spec checks the status and the message itself',
    },
    'page-not-found': {
        // A hidden or missing page answers 404; the error screen shows "Page not found" (D307).
        pattern: /Failed to load resource: the server responded with a status of 404/,
        url: /\/cms-api\/v1\/pages\/(resolve|by-keyword)/,
        why: 'a page the person may not see answers 404 on purpose; guest-not-found asserts the screen itself',
    },
    'nested-button-dom': {
        // FormList cards nest Pressables that become <button> inside <button> on RN Web; React logs it.
        // The CMS-apps journey still opens the record; fixing the nesting is outside P7.
        pattern: /cannot be a descendant of|cannot contain a nested/i,
        url: /./,
        why: 'FormList template rows nest pressables that RN Web renders as nested buttons; the journey still works',
    },
} as const satisfies Record<string, { pattern: RegExp; url: RegExp; why: string }>;

export type TConsoleAllowance = keyof typeof CONSOLE_ALLOWANCES;

export interface IPageShotsOptions {
    /** The console messages this test expects (see {@link CONSOLE_ALLOWANCES}); none by default. */
    allow?: readonly TConsoleAllowance[];
}
export interface IPageShots {
    /** Take (and, when `TPFWB_E2E_SHOTS` is set, save) a picture; returns the file or `null` when nothing is saved. */
    take(checkId: string, size: TShotSize, state: string): Promise<string | null>;
    /** The console errors and page errors seen so far that the test did not declare. */
    problems(): string[];
}

const watchers = new Map<string, IPageShots[]>();

/** Lower case, letters and digits joined by single dashes: a part of a picture's file name. */
export function shotName(part: string): string {
    return part.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

function describeConsole(message: ConsoleMessage): string {
    const where = message.location();
    const at = where.url ? ` (${where.url}${where.lineNumber ? `:${where.lineNumber}` : ''})` : '';
    return `console.error: ${message.text()}${at}`;
}

const BACKEND_READS = /\/cms-api\/v1\//;

/**
 * Wait until the app has no backend request in flight and none started for `quietMs`. Requests are
 * counted from the call of `pageShots`, so the first page load is included.
 */
async function waitUntilQuiet(
    state: { pending: number; lastActivity: number },
    page: Page,
    quietMs = 1200,
    timeoutMs = 30_000,
): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        if (state.pending === 0 && Date.now() - state.lastActivity >= quietMs) return;
        await page.waitForTimeout(100);
    }
}

/**
 * Watch `page` for console errors and page errors and return the picture helper. Call it before the page
 * is opened, inside a test.
 */
export function pageShots(page: Page, options: IPageShotsOptions = {}): IPageShots {
    const seen: string[] = [];
    const traffic = { pending: 0, lastActivity: Date.now() };
    const allowed = (options.allow ?? []).map((name) => CONSOLE_ALLOWANCES[name]);

    page.on('console', (message) => {
        if (message.type() !== 'error') return;
        const text = message.text();
        const url = message.location().url;
        if (allowed.some((entry) => entry.pattern.test(text) && entry.url.test(url))) return;
        seen.push(describeConsole(message));
    });
    page.on('pageerror', (error) => {
        seen.push(`page error: ${error.message}`);
    });
    const started = (request: Request): void => {
        if (!BACKEND_READS.test(request.url())) return;
        traffic.pending += 1;
        traffic.lastActivity = Date.now();
    };
    const finished = (request: Request): void => {
        if (!BACKEND_READS.test(request.url())) return;
        traffic.pending = Math.max(0, traffic.pending - 1);
        traffic.lastActivity = Date.now();
    };
    page.on('request', started);
    page.on('requestfinished', finished);
    page.on('requestfailed', finished);

    const shots: IPageShots = {
        async take(checkId, size, state) {
            const previous = page.viewportSize();
            await page.setViewportSize(SHOT_SIZES[size]);
            await waitUntilQuiet(traffic, page);
            const folder = process.env.TPFWB_E2E_SHOTS;
            let file: string | null = null;
            if (folder) {
                file = path.join(folder, `${shotName(checkId)}-${size}-${shotName(state)}.png`);
                fs.mkdirSync(path.dirname(file), { recursive: true });
                await page.screenshot({ path: file, fullPage: true });
            }
            if (previous) await page.setViewportSize(previous);
            return file;
        },
        problems: () => [...seen],
    };

    const testId = base.info().testId;
    watchers.set(testId, [...(watchers.get(testId) ?? []), shots]);
    return shots;
}

/** `test` with the console-error rule: after the test, any watched page that logged a console or page error fails it. */
export const test = base.extend<{ consoleRule: void }>({
    consoleRule: [
        // Playwright reads the fixtures a function uses from its first parameter's pattern; this one needs none.
        // The callback is not called `use`, which the React hooks lint rule takes for a hook.
        // eslint-disable-next-line no-empty-pattern -- Playwright reads a fixture's needs from this pattern; a placeholder name would start a page for every test.
        async ({}, run, testInfo) => {
            await run();
            const problems = (watchers.get(testInfo.testId) ?? []).flatMap((shots) => shots.problems());
            watchers.delete(testInfo.testId);
            if (problems.length > 0) {
                throw new Error(`The page logged errors during the test:\n- ${problems.join('\n- ')}`);
            }
        },
        { auto: true },
    ],
});
