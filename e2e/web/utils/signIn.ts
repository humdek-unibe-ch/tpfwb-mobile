/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * The sign-in screen of the mobile web build as the specs drive it. The screen is the CMS `login` page the
 * app draws at `/login`; its inputs are found by type and its button by the visitor's language (the QA
 * stack's default is German), because the page has no stable test ids.
 *
 * Used by `e2e/web/sign-in.spec.ts` and `e2e/web/live-notice.spec.ts`.
 */
import type { Page } from '@playwright/test';

import { expect } from './shots';
import type { IQaCreds } from './stack';

export function identifierInput(page: Page) {
    return page.locator('input:not([type="password"])').first();
}

export function passwordInput(page: Page) {
    return page.locator('input[type="password"]').first();
}

/** The submit button; its label is the CMS text of the visitor's language. */
export function submitButton(page: Page) {
    return page.getByRole('button', { name: /anmelden|sign in|log ?in/i });
}

/** Open `/login` and wait until the form is there (the first load of Metro's bundle can take a while). */
export async function openSignIn(page: Page): Promise<void> {
    await page.goto('/login');
    await expect(passwordInput(page)).toBeVisible({ timeout: 30_000 });
}

/** Fill the form and press the button; returns once the click is done (not when the answer arrived). */
export async function submitCredentials(page: Page, identifier: string, password: string): Promise<void> {
    await identifierInput(page).fill(identifier);
    await passwordInput(page).fill(password);
    await submitButton(page).click();
}

/**
 * Sign in as `creds` and wait until the app shows the signed-in start page, proven positively: the sign-in
 * form is gone and the account menu names the person (a signed-out visitor has no account menu).
 */
export async function signInAs(page: Page, creds: IQaCreds): Promise<void> {
    await openSignIn(page);
    await submitCredentials(page, creds.email, creds.password);
    await expectSignedIn(page, creds);
}

/** The positive proof of a signed-in session: the account menu shows who is signed in, and offers to log out. */
export async function expectSignedIn(page: Page, creds: IQaCreds): Promise<void> {
    await expect(page, 'a successful sign-in leaves the sign-in screen').not.toHaveURL(/\/login(\?|$)/, { timeout: 30_000 });
    await expect(page.locator('input[type="password"]'), 'the sign-in form is gone').toHaveCount(0);
    const accountMenu = page.getByRole('button', { name: /Account menu|Kontomenü/ });
    await expect(accountMenu, 'the signed-in start page has an account menu').toBeVisible({ timeout: 30_000 });
    await accountMenu.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog, 'the account menu names the signed-in person').toContainText(creds.email);
    await expect(dialog.getByRole('button', { name: /log out|abmelden/i }), 'the account menu offers to log out').toBeVisible();
    // "Close" / "Schliessen" is the backdrop behind the sheet: click its top-left corner, away from the sheet.
    await dialog.getByRole('button', { name: /^(Close|Schliessen)$/ }).click({ position: { x: 5, y: 5 } });
    await expect(dialog).toBeHidden();
}
