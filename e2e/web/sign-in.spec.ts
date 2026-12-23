/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Example journey of the mobile web build: a visitor opens the sign-in screen, is refused with a wrong
 * password, and `qa.user` signs in and reaches the start page. Pictures at phone size (`TPFWB_E2E_SHOTS`).
 *
 * Run: `npm run test:dev -- e2e/web/sign-in.spec.ts` with the QA stack up (`docs/developer/web-e2e.md`).
 * Without the backend or the `qa.user` credentials every test fails and says what to supply (it does not skip:
 * a skipped journey proves nothing and looks like a pass; `e2e/web/credentials-required.spec.ts` checks this).
 */
import { requireSignInPreconditions } from './utils/stack';
import { expect, pageShots, test } from './utils/shots';
import { expectSignedIn, identifierInput, openSignIn, passwordInput, submitButton, submitCredentials } from './utils/signIn';

test.describe('mobile web: sign in', () => {
    // Fails with a clear message when the QA stack or the credentials are missing.
    test.beforeEach(() => {
        requireSignInPreconditions();
    });

    test('a visitor sees the sign-in form', async ({ page }) => {
        const shots = pageShots(page, { allow: ['signed-out-visitor'] });
        await openSignIn(page);
        await expect(identifierInput(page)).toBeVisible();
        await shots.take('mobile-sign-in', 'phone', 'empty');
    });

    test('in dark mode the label of the sign-in button can be read', async ({ page }) => {
        const shots = pageShots(page, { allow: ['signed-out-visitor'] });
        await page.emulateMedia({ colorScheme: 'dark' });
        await openSignIn(page);
        const button = submitButton(page);
        await expect(button).toHaveCSS('background-color', 'rgb(77, 171, 247)');
        await expect(button.getByText(/.+/)).toHaveCSS('color', 'rgb(11, 22, 34)');
        await shots.take('mobile-sign-in', 'phone', 'dark');
    });

    test('a wrong password is refused, shown on the screen, and the visitor stays on the sign-in screen', async ({ page }) => {
        const { creds } = requireSignInPreconditions();
        const shots = pageShots(page, { allow: ['signed-out-visitor', 'refused-sign-in'] });
        await openSignIn(page);
        const answer = page.waitForResponse((response) => /\/cms-api\/v1\/auth\/login(\?|$)/.test(response.url()));
        await submitCredentials(page, creds.email, 'not-the-password');
        expect((await answer).status(), 'the backend refuses the wrong password').toBe(401);
        // The refusal is also drawn: an alert with a message, not only a status in the network log.
        const refusal = page.getByRole('alert');
        await expect(refusal, 'the screen shows the refusal').toBeVisible();
        await expect(refusal, 'the refusal says something').toHaveText(/\S/);
        await expect(page).toHaveURL(/\/login(\?|$)/);
        await expect(passwordInput(page)).toBeVisible();
        await shots.take('mobile-sign-in', 'phone', 'refused');
    });

    test('qa.user signs in and reaches the start page', async ({ page }) => {
        const { creds } = requireSignInPreconditions();
        const shots = pageShots(page, { allow: ['signed-out-visitor'] });
        await openSignIn(page);
        await submitCredentials(page, creds.email, creds.password);
        await expectSignedIn(page, creds);
        await shots.take('mobile-sign-in', 'phone', 'start-page');
    });
});
