/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * The pictures helper and the console-error rule of `e2e/web/utils/shots.ts` (mirror of
 * `tpfwb-frontend/e2e/shots/shots-helper.spec.ts`). They need no app data (the pages are blank),
 * only a browser: `npm run test:dev -- e2e/web/shots-helper.spec.ts`.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { expect, pageShots, test } from './utils/shots';
import { runNested } from './utils/nested';

const RULE = 'The page logged errors during the test';

test.describe('pictures helper and console-error rule', () => {
    test('the console-error rule fails a test that logged an error, names it, honours only declared allowances, and does not blame other failures', async () => {
        test.setTimeout(180_000);
        // The inner tests (`console-rule.fixture.ts`) run in their own Playwright process, with the real helper,
        // and their outcome is read from its JSON report. This test is red when the helper does not capture a
        // message, does not enforce it at the end of a test, allows more than a test declared, or fails for
        // another reason than the injected one.
        const { byTitle } = runNested(['-c', path.join('e2e', 'web', 'console-rule.fixture.config.ts')]);

        expect(byTitle('clean page').status, 'a page without errors passes').toBe('passed');

        const consoleError = byTitle('logs a console error');
        expect(consoleError.status, 'a console error fails the test').toBe('failed');
        expect(consoleError.message).toContain(RULE);
        expect(consoleError.message).toContain('console.error: qa injected console error');

        const pageError = byTitle('throws an uncaught page error');
        expect(pageError.status, 'an uncaught page error fails the test').toBe('failed');
        expect(pageError.message).toContain(RULE);
        expect(pageError.message).toContain('page error: qa injected page error');

        const unrelated = byTitle('fails for an unrelated reason');
        expect(unrelated.status).toBe('failed');
        expect(unrelated.message).toContain('qa unrelated failure');
        expect(unrelated.message, 'the rule must not blame a failure that is not a console error').not.toContain(RULE);

        expect(byTitle('a declared signed-out 401 passes').status, 'a declared allowance covers its message and route').toBe('passed');
        for (const title of [
            'an undeclared signed-out 401 fails',
            'a declared allowance does not cover another route',
            "another test's allowance does not cover it",
        ]) {
            const inner = byTitle(title);
            expect(inner.status, `${title}: the unexpected 401 fails the test`).toBe('failed');
            expect(inner.message).toContain(RULE);
            expect(inner.message).toContain('status of 401');
        }
    });

    test('a picture is saved only when the shots folder is set, named check-size-state in lower case', async ({ page }) => {
        const shots = pageShots(page);
        await page.goto('about:blank');
        const original = page.viewportSize();
        const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'qa-shots-'));
        const configured = process.env.TPFWB_E2E_SHOTS;
        try {
            delete process.env.TPFWB_E2E_SHOTS;
            expect(await shots.take('Check One', 'phone', 'Some State'), 'nothing is saved without the folder').toBeNull();

            process.env.TPFWB_E2E_SHOTS = folder;
            const phone = await shots.take('Check One', 'phone', 'Some State');
            const desktop = await shots.take('Check One', 'desktop', 'Some State');
            expect(phone && path.basename(phone)).toBe('check-one-phone-some-state.png');
            expect(desktop && path.basename(desktop)).toBe('check-one-desktop-some-state.png');
            expect(fs.readdirSync(folder).sort()).toEqual([
                'check-one-desktop-some-state.png',
                'check-one-phone-some-state.png',
            ]);
            expect(page.viewportSize(), 'the window size is put back after a picture').toEqual(original);
        } finally {
            if (configured === undefined) delete process.env.TPFWB_E2E_SHOTS;
            else process.env.TPFWB_E2E_SHOTS = configured;
            fs.rmSync(folder, { recursive: true, force: true });
        }
    });
});
