/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * A guest on a hidden or missing page sees "Page not found" with Login (D307); a signed-in person sees
 * "Back to home". Hidden and missing pages answer the same 404.
 *
 * Write here; P7 runs it and looks at its pictures (`concepts/work/.../shots/part-6/` or part-7).
 * Run: `npm run test:dev -- e2e/web/guest-not-found.spec.ts` with the QA stack up.
 */
import { requireSignInPreconditions } from './utils/stack';
import { expect, pageShots, test } from './utils/shots';
import { signInAs } from './utils/signIn';

const HIDDEN_PATH = '/qa-no-such-page';

test.describe('mobile web: guest on a hidden page', () => {
    test('a guest on a hidden page is offered login', async ({ page }) => {
        // A missing page is answered 404; the browser may log that fetch as a console error.
        const shots = pageShots(page, { allow: ['signed-out-visitor', 'page-not-found'] });

        await page.goto(HIDDEN_PATH);
        await expect(page.getByText('Page not found')).toBeVisible({ timeout: 30_000 });
        // ErrorScreen uses Pressable (no button role on RN Web).
        const login = page.getByText(/^Login$/i);
        await expect(login).toBeVisible();
        await shots.take('guest-not-found', 'phone', 'guest');

        await login.click();
        await expect(page).toHaveURL(/\/login/, { timeout: 15_000 });
        expect(page.url(), 'Login carries the page as redirect').toMatch(/redirect=/);
    });

    test('a signed-in person on a hidden page is offered home', async ({ page }) => {
        requireSignInPreconditions();
        const { creds } = requireSignInPreconditions();
        const shots = pageShots(page, { allow: ['page-not-found'] });

        await signInAs(page, creds);
        await page.goto(HIDDEN_PATH);
        // The app speaks the language saved on the account (F781), whatever the browser's is.
        await expect(page.getByText(/^(Page not found|Seite nicht gefunden)$/)).toBeVisible({ timeout: 30_000 });
        await expect(page.getByText(/Back to home|Zurück zur Startseite/i)).toBeVisible();
        await shots.take('guest-not-found', 'phone', 'signed-in');
    });
});
