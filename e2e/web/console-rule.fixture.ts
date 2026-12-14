/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Inner tests of the console-error rule self-test (`shots-helper.spec.ts`). They are NOT part of any normal
 * run: the file name does not match Playwright's spec pattern, and only `console-rule.fixture.config.ts` picks
 * it up, in a separate Playwright process the self-test starts. Each test says what the outer test expects:
 *
 * - `clean page`: passes.
 * - `logs a console error`: must fail, with the rule's message naming the injected text.
 * - `throws an uncaught page error`: must fail, with the rule's message naming the page error.
 * - `fails for an unrelated reason`: must fail, WITHOUT the rule's message (so the outer test can tell the rule
 *   from any other failure).
 * - `a declared signed-out 401 passes`: passes (the allowance works for the declared message and route).
 * - `an undeclared signed-out 401 fails`: must fail (no allowance without the declaration).
 * - `a declared allowance does not cover another route`: must fail (an unexpected 401 of another call).
 * - `another test's allowance does not cover it`: must fail (a refused-sign-in allowance is no signed-out one).
 */
import type { Page } from '@playwright/test';

import { expect, pageShots, test } from './utils/shots';

/** Make the blank page fetch `url`, which the browser answers 401 (with the headers a cross-origin fetch needs). */
async function fetchRefused(page: Page, url: string): Promise<void> {
    await page.route(url, (route) => route.fulfill({ status: 401, headers: { 'access-control-allow-origin': '*' }, body: '{}' }));
    await page.goto('about:blank');
    await page.evaluate((target) => fetch(target).then(() => undefined), url);
}

test('clean page', async ({ page }) => {
    const shots = pageShots(page);
    await page.goto('about:blank');
    await page.evaluate(() => console.warn('qa injected console warning (not an error)'));
    expect(shots.problems()).toEqual([]);
});

test('logs a console error', async ({ page }) => {
    const shots = pageShots(page);
    await page.goto('about:blank');
    await page.evaluate(() => console.error('qa injected console error'));
    // The browser reports the message a moment later; the rule itself fails the test when it ends.
    await expect.poll(() => shots.problems().length).toBeGreaterThan(0);
});

test('throws an uncaught page error', async ({ page }) => {
    const shots = pageShots(page);
    await page.goto('about:blank');
    await page.evaluate(() => {
        setTimeout(() => {
            throw new Error('qa injected page error');
        }, 0);
    });
    await expect.poll(() => shots.problems().length).toBeGreaterThan(0);
});

test('fails for an unrelated reason', async ({ page }) => {
    pageShots(page);
    await page.goto('about:blank');
    throw new Error('qa unrelated failure');
});

test('a declared signed-out 401 passes', async ({ page }) => {
    const shots = pageShots(page, { allow: ['signed-out-visitor'] });
    await fetchRefused(page, 'http://qa.invalid/cms-api/v1/auth/user-data');
    // Give the browser time to report the message, so a missing allowance would show.
    await page.waitForTimeout(500);
    expect(shots.problems()).toEqual([]);
});

test('an undeclared signed-out 401 fails', async ({ page }) => {
    const shots = pageShots(page);
    await fetchRefused(page, 'http://qa.invalid/cms-api/v1/auth/user-data');
    await expect.poll(() => shots.problems().length).toBeGreaterThan(0);
});

test('a declared allowance does not cover another route', async ({ page }) => {
    const shots = pageShots(page, { allow: ['signed-out-visitor', 'refused-sign-in'] });
    await fetchRefused(page, 'http://qa.invalid/cms-api/v1/admin/pages');
    await expect.poll(() => shots.problems().length).toBeGreaterThan(0);
});

test("another test's allowance does not cover it", async ({ page }) => {
    const shots = pageShots(page, { allow: ['refused-sign-in'] });
    await fetchRefused(page, 'http://qa.invalid/cms-api/v1/auth/user-data');
    await expect.poll(() => shots.problems().length).toBeGreaterThan(0);
});
