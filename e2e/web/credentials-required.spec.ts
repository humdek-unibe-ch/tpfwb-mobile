/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * A sign-in journey run without the QA backend or the `qa.user` credentials must fail and say what to supply;
 * it must not skip (a skipped journey looks like a pass). This runs `e2e/web/sign-in.spec.ts` itself in a
 * separate Playwright process with those variables removed, and reads which tests failed and with which
 * message. It needs no stack and no credentials: `npm run test:dev -- e2e/web/credentials-required.spec.ts`.
 */
import { expect, test } from './utils/shots';
import { runNested } from './utils/nested';

const SIGN_IN_TESTS = [
    'a visitor sees the sign-in form',
    'in dark mode the label of the sign-in button can be read',
    'a wrong password is refused, shown on the screen, and the visitor stays on the sign-in screen',
    'qa.user signs in and reaches the start page',
];

test.describe('sign-in journeys without credentials', () => {
    test('fail with a clear message instead of skipping', async () => {
        test.setTimeout(120_000);
        const { results, byTitle } = runNested(['e2e/web/sign-in.spec.ts', '--project=chromium', '--workers=1'], {
            remove: ['QA_USER_EMAIL', 'QA_USER_PASSWORD', 'TPFWB_E2E_BACKEND_URL'],
        });
        expect(results.map((result) => result.title).sort(), 'every sign-in test ran').toEqual([...SIGN_IN_TESTS].sort());
        for (const title of SIGN_IN_TESTS) {
            const inner = byTitle(title);
            expect(inner.status, `${title}: not skipped, not passed`).toBe('failed');
            expect(inner.message).toContain('TPFWB_E2E_BACKEND_URL');
            expect(inner.message).toContain('QA_USER_EMAIL and QA_USER_PASSWORD');
            expect(inner.message).toContain('npm run test:dev');
        }
    });

    test('name only what is missing', async () => {
        test.setTimeout(120_000);
        const { byTitle } = runNested(['e2e/web/sign-in.spec.ts', '--project=chromium', '--workers=1', '--grep', 'sees the sign-in form'], {
            remove: ['QA_USER_PASSWORD'],
            set: { TPFWB_E2E_BACKEND_URL: 'http://127.0.0.1:9', QA_USER_EMAIL: 'someone@example.test' },
        });
        const inner = byTitle(SIGN_IN_TESTS[0]);
        expect(inner.status).toBe('failed');
        expect(inner.message).toContain('QA_USER_EMAIL and QA_USER_PASSWORD');
        expect(inner.message, 'the backend is set, so it is not named').not.toContain('TPFWB_E2E_BACKEND_URL');
    });
});
