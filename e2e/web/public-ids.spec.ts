/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * A list record opens by its public id: `qa.user` adds an entry on `/qa-entries` (the list shows only
 * that person's own records, so a fresh stack has none), presses View, and the open record is named by
 * a UUID (D313).
 *
 * Run: `npm run test:dev -- e2e/web/public-ids.spec.ts` with the QA stack up.
 */
import { requireSignInPreconditions } from './utils/stack';
import { expect, pageShots, test } from './utils/shots';
import { signInAs } from './utils/signIn';

const PUBLIC_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

test.describe('mobile web: public ids', () => {
    test.beforeEach(() => {
        requireSignInPreconditions();
    });

    test('an opened list record is named by its public id', async ({ page }) => {
        const { creds } = requireSignInPreconditions();
        const shots = pageShots(page, { allow: ['signed-out-visitor'] });
        const title = `qa-public-id-${Date.now()}`;
        await signInAs(page, creds);
        await page.goto('/qa-entries');
        await expect(page.getByTestId('form-list-entries')).toBeVisible({ timeout: 30_000 });
        await page.getByTestId('form-list-add').first().click();
        const sheet = page.getByTestId('form-list-sheet');
        await expect(sheet).toBeVisible({ timeout: 15_000 });
        await sheet.getByRole('textbox', { name: 'Title' }).fill(title);
        await sheet.getByRole('button', { name: /^(Submit|Save|Senden|Speichern)$/ }).click();
        await expect(sheet).toBeHidden({ timeout: 15_000 });
        const view = page.locator('[data-testid^="form-list-view-"]').first();
        await expect(view).toBeVisible({ timeout: 15_000 });
        const testId = await view.getAttribute('data-testid');
        const recordId = testId?.slice('form-list-view-'.length) ?? '';
        expect(recordId, 'the row names the record with a public id').toMatch(PUBLIC_ID);
        await expect(page.getByText(title)).toBeVisible();
        await view.click();
        await expect(page.getByTestId('form-list-record-view')).toBeVisible({ timeout: 15_000 });
        await expect(page.getByTestId('form-list-record-view')).toContainText(title);
        // Opening a row keeps the list address; the record itself is the public id on the view control.
        expect(recordId).toMatch(PUBLIC_ID);
        await shots.take('mobile-list-record', 'phone', 'opened');
    });
});
