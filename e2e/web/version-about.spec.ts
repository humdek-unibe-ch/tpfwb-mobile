/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * The seeded Impressum page carries a `version` ("about the platform") section. After `qa.user` signs in,
 * the block shows product, version and the library groups at phone size (`TPFWB_E2E_SHOTS`).
 *
 * Run: `npm run test:dev -- e2e/web/version-about.spec.ts` with the QA stack up (`docs/developer/web-e2e.md`).
 */
import { requireSignInPreconditions } from './utils/stack';
import { expect, pageShots, test } from './utils/shots';
import { signInAs } from './utils/signIn';

test.describe('mobile web: version about', () => {
    test.beforeEach(() => {
        requireSignInPreconditions();
    });

    test('the impressum version block shows product and libraries', async ({ page }) => {
        const { creds } = requireSignInPreconditions();
        const shots = pageShots(page, { allow: ['signed-out-visitor'] });
        await signInAs(page, creds);
        await page.goto('/impressum');
        // Product badge always names TPF Workbench and a version; guest and signed-in both get it.
        await expect(page.getByText(/TPF Workbench\s+\S+/).first()).toBeVisible({ timeout: 30_000 });
        // At least one server group heading from the style fields (German seed) or its English fallback.
        await expect(
            page.getByText(/Frameworks|Plugins|Bibliotheken|Libraries|Mobile App|Mobile app/i).first(),
        ).toBeVisible();
        await shots.take('mobile-version-about', 'phone', 'impressum');
    });
});
