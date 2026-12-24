/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * The app's built-in labels are system texts in the visitor's language, and the labels of a list, a select and a
 * radio come filled from the server (task `2026-12-04-text-store`, P6-A1, P6-A2, P6-A3, P6-A3b, P6-A4).
 *
 * Before the journeys `qa.admin` saves German (`de-CH`, the QA stack's language 1) overrides of a few `mobile.*`
 * texts and of the sign-in refusal through `PUT /admin/texts/system`; afterwards it resets them. The app matches
 * the browser locale to a language of `GET /languages` and then names that `language_id` (F617). Existing
 * journeys still pick the language in the account menu so a later choice can override the device match.
 *
 * Run: `npm run test:dev -- e2e/web/system-texts.spec.ts` with the QA stack up (`docs/developer/web-e2e.md`).
 */
import fs from 'node:fs';
import path from 'node:path';

import type { APIRequestContext, Browser, Page } from '@playwright/test';

import { backendUrl, mobileBaseUrl, requireSignInPreconditions, serverStorageState } from './utils/stack';
import { expect, pageShots, test } from './utils/shots';
import { expectSignedIn, openSignIn, submitCredentials } from './utils/signIn';

const GERMAN = 1;
const LOCALE_KEY = 'tpfwb.language_locale';
const ADMIN = { email: process.env.QA_ADMIN_EMAIL ?? 'qa.admin@tpfwb.test', password: process.env.QA_ADMIN_PASSWORD ?? '' };

/** German overrides the journeys look for; each is reset after the run. */
const OVERRIDES: Record<string, string> = {
    'mobile.form_list.filters': 'Filter',
    'mobile.form_list.refresh': 'Neu laden',
    'mobile.update_required.title': 'Update nötig',
};
const REFUSAL_TEXT = 'Anmeldung nicht möglich (QA-Text).';

interface IEnvelope<TData = unknown> {
    status: number;
    message: string;
    error: string | null;
    meta?: { message_key?: string | null };
    data: TData;
}

function api(path: string): string {
    return `${backendUrl()}/cms-api/v1${path}`;
}

async function adminToken(): Promise<string> {
    const password = ADMIN.password || process.env.QA_USER_PASSWORD || '';
    const resp = await fetch(api('/auth/login'), {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: ADMIN.email, password }),
    });
    const body = (await resp.json()) as IEnvelope<{ access_token?: string }>;
    if (!body.data?.access_token) throw new Error(`qa.admin cannot sign in (${resp.status} ${body.error ?? ''})`);
    return body.data.access_token;
}

/**
 * Saves German overrides. Each entry sends back as `seen_hash` the `override_hash` the catalogue lists now (`""` when
 * there is no override), or the backend answers `400` (missing) or `409 text_changed` (stale).
 */
async function saveSystemTexts(token: string, entries: { key: string; content: string | null }[]): Promise<void> {
    const headers = { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
    const listed = await fetch(api('/admin/texts/system'), { headers });
    if (!listed.ok) throw new Error(`GET /admin/texts/system answered ${listed.status}: ${await listed.text()}`);
    const catalogue = (await listed.json()) as IEnvelope<{
        entries: { key: string; values: { language_id: number; override_hash: string }[] }[];
    }>;
    const seenHash = (key: string): string => {
        const hash = catalogue.data.entries.find((e) => e.key === key)?.values.find((v) => v.language_id === GERMAN)?.override_hash;
        if (hash === undefined) throw new Error(`the system texts catalogue does not list ${key} in language ${GERMAN}`);
        return hash;
    };
    const resp = await fetch(api('/admin/texts/system'), {
        method: 'PUT',
        headers,
        body: JSON.stringify({ entries: entries.map((entry) => ({ ...entry, language_id: GERMAN, seen_hash: seenHash(entry.key) })) }),
    });
    if (!resp.ok) throw new Error(`PUT /admin/texts/system answered ${resp.status}: ${await resp.text()}`);
}

/** The catalogue key of the sign-in refusal: the server names it in `meta.message_key`. */
async function refusalKey(email: string): Promise<string> {
    const resp = await fetch(api(`/auth/login?language_id=${GERMAN}`), {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-Client-Type': 'mobile', 'X-Client-Version': '0.3.0' },
        body: JSON.stringify({ email, password: 'not-the-password' }),
    });
    const body = (await resp.json()) as IEnvelope;
    const key = body.meta?.message_key;
    if (resp.status !== 401 || !key) throw new Error(`a wrong password should be a keyed 401, got ${resp.status} key ${key ?? 'none'}`);
    return key;
}

/** A page of the app that boots in `locale`, on the QA backend, without the phone bezel. */
async function appIn(browser: Browser, locale: 'de-CH' | 'en-GB'): Promise<Page> {
    const state = serverStorageState();
    if (!state) throw new Error('No QA backend: run through `npm run test:dev`.');
    state.origins[0].localStorage.push({ name: LOCALE_KEY, value: locale });
    const context = await browser.newContext({ storageState: state, baseURL: mobileBaseUrl(), locale });
    return context.newPage();
}

const LANGUAGE_NAMES = { 'de-CH': 'Deutsch (Schweiz)', 'en-GB': 'English (GB)' } as const;

/**
 * Signs `qa.user` in, opens `path` and picks `locale` in the account menu; waits for the system texts of that
 * language. The language id lives in memory, so it is picked after the last full page load.
 */
async function signInIn(page: Page, locale: 'de-CH' | 'en-GB', path?: string): Promise<void> {
    const { creds } = requireSignInPreconditions();
    // The language saved on the account arrives with user-data and wins over the device's (F781): wait for it.
    const accountRead = () =>
        page.waitForResponse((r) => /\/auth\/user-data(\?|$)/.test(r.url()) && r.status() === 200, { timeout: 45_000 });
    await openSignIn(page);
    const signedIn = accountRead();
    await submitCredentials(page, creds.email, creds.password);
    await signedIn;
    await expectSignedIn(page, creds);
    if (path) {
        const reloaded = accountRead();
        await page.goto(path);
        await reloaded;
    }
    const languageId = locale === 'de-CH' ? GERMAN : 2;
    await page.getByRole('button', { name: /Account menu|Kontomenü/ }).click();
    const dialog = page.getByRole('dialog');
    const languageButton = dialog.getByRole('button', { name: LANGUAGE_NAMES[locale], exact: true });
    await expect(languageButton).toBeVisible();
    // F617 matches the browser locale before the account menu opens. Picking the language
    // that is already selected does not change `languageId`, so `GET /texts/mobile` is not sent again.
    const alreadySelected = ((await languageButton.innerText()) ?? '').includes('\u2713');
    if (!alreadySelected) {
        const texts = page.waitForResponse((r) => r.url().includes(`/texts/mobile?language_id=${languageId}`), {
            timeout: 30_000,
        });
        await languageButton.click();
        await texts;
    }
    if (await dialog.isVisible()) await dialog.getByRole('button', { name: /^(Close|Schliessen)$/ }).first().click({ position: { x: 5, y: 5 } });
    await expect(dialog).toBeHidden();
}

/** Moves to `path` inside the app (the router follows the history), so the in-memory language survives. */
async function navigateInApp(page: Page, path: string): Promise<void> {
    await page.evaluate((target) => {
        window.history.pushState({}, '', target);
        window.dispatchEvent(new PopStateEvent('popstate'));
    }, path);
}

let refusalMessageKey = '';

test.describe('mobile web: system texts and filled labels', () => {
    test.describe.configure({ mode: 'serial' });

    test.beforeAll(async () => {
        const { creds } = requireSignInPreconditions();
        refusalMessageKey = await refusalKey(creds.email);
        const token = await adminToken();
        await saveSystemTexts(token, [
            ...Object.entries(OVERRIDES).map(([key, content]) => ({ key, content })),
            { key: refusalMessageKey, content: REFUSAL_TEXT },
        ]);
    });

    test.afterAll(async () => {
        const token = await adminToken();
        await saveSystemTexts(token, [
            ...Object.keys(OVERRIDES).map((key) => ({ key, content: null })),
            ...(refusalMessageKey ? [{ key: refusalMessageKey, content: null }] : []),
        ]);
    });

    test('a visitor who chose German and types a wrong password sees the server text in German (P6-A3b)', async ({ browser }) => {
        test.setTimeout(90_000);
        const { creds } = requireSignInPreconditions();
        const page = await appIn(browser, 'en-GB');
        const shots = pageShots(page, { allow: ['signed-out-visitor', 'refused-sign-in'] });
        // A signed-out visitor has no account menu: the language is chosen in a session and outlives the log-out.
        // The home page records last-visited after the language pick; logging out before that PUT finishes
        // answers 401, which the console-error rule then reports as a page error.
        let germanLastVisited = false;
        page.on('response', (response) => {
            if (
                response.request().method() === 'PUT' &&
                /\/cms-api\/v1\/navigation\/last-visited/.test(response.url()) &&
                new URL(response.url()).searchParams.get('language_id') === String(GERMAN) &&
                response.status() === 200
            ) {
                germanLastVisited = true;
            }
        });
        await signInIn(page, 'de-CH');
        await expect.poll(() => germanLastVisited, { timeout: 45_000 }).toBe(true);
        await page.getByRole('button', { name: /Account menu|Kontomenü/ }).click();
        await page.getByRole('dialog').getByRole('button', { name: /log out|abmelden/i }).click();
        // Log-out routes to the sign-in screen inside the app; a reload would forget the chosen language.
        await expect(page.locator('input[type="password"]').first()).toBeVisible({ timeout: 30_000 });
        const answer = page.waitForResponse((response) => /\/cms-api\/v1\/auth\/login(\?|$)/.test(response.url()));
        await submitCredentials(page, creds.email, 'not-the-password');
        const response = await answer;
        expect(response.status()).toBe(401);
        expect(new URL(response.url()).searchParams.get('language_id'), 'the login request names the language').toBe(String(GERMAN));
        const body = (await response.json()) as IEnvelope;
        expect(body.message).toBe(REFUSAL_TEXT);
        await expect(page.getByText(REFUSAL_TEXT).first()).toBeVisible();
        await expect(page.getByText(/Request failed with status code/)).toHaveCount(0);
        await shots.take('mobile-sign-in', 'phone', 'refused-de');
        await page.context().close();
    });

    test('an outdated app gets the update texts in German under their old names (P6-A2)', async () => {
        const resp = await fetch(api(`/pages?language_id=${GERMAN}`), {
            headers: { Accept: 'application/json', 'X-Client-Type': 'mobile', 'X-Client-Version': '0.0.9' },
        });
        const body = (await resp.json()) as IEnvelope<{ minimum_version: string; texts: Record<string, string> }>;
        expect(resp.status).toBe(426);
        expect(body.error).toBe('client_update_required');
        expect(body.data.minimum_version).toBe('0.1.0');
        expect(body.data.texts.update_required_title).toBe('Update nötig');
        expect(Object.keys(body.data.texts).sort()).toEqual([
            'update_available_dismiss_button',
            'update_available_store_button',
            'update_available_text',
            'update_available_title',
            'update_required_checking',
            'update_required_store_button',
            'update_required_text',
            'update_required_title',
            'update_required_try_again_button',
        ]);
    });

    for (const [locale, words] of [
        ['en-GB', { filters: 'Filters', refresh: 'Refresh', add: 'Add entry', state: 'en' }],
        ['de-CH', { filters: OVERRIDES['mobile.form_list.filters'], refresh: OVERRIDES['mobile.form_list.refresh'], add: 'Eintrag hinzufügen', state: 'de' }],
    ] as const) {
        test(`the form list draws its built-in words and filled labels in ${locale} (P6-A1, P6-A3)`, async ({ browser }) => {
            const page = await appIn(browser, locale);
            const shots = pageShots(page, { allow: ['signed-out-visitor'] });
            await signInIn(page, locale, '/qa-entries');

            await expect(page.getByRole('button', { name: words.filters, exact: true }).first()).toBeVisible({ timeout: 30_000 });
            await expect(page.getByRole('button', { name: words.refresh, exact: true }).first()).toBeVisible();
            await shots.take('mobile-form-list', 'phone', words.state);

            // The form of the list: the select shows the filled label of its value and lists the other filled labels.
            await page.getByRole('button', { name: words.add }).first().click();
            // The trigger's spoken name is "Status: Open", so a substring "Status" would also match "Sort by Status".
            const select = page.getByRole('button', { name: /^Status:/ }).first();
            await expect(select).toContainText('Open', { timeout: 15_000 });
            // The editor left the button labels empty: the app draws its system texts, no English style default.
            await expect(page.getByRole('button', { name: locale === 'de-CH' ? 'Speichern' : 'Save', exact: true }).first()).toBeVisible();
            await expect(page.getByRole('button', { name: locale === 'de-CH' ? 'Abbrechen' : 'Cancel', exact: true }).first()).toBeVisible();
            await select.click();
            await expect(page.getByText('Done', { exact: true }).first()).toBeVisible();
            await shots.take('mobile-select', 'phone', words.state);
            await page.context().close();
        });
    }

    for (const locale of ['en-GB', 'de-CH'] as const) {
        test(`a radio draws its filled option labels in ${locale} (P6-A3)`, async ({ browser }) => {
            const page = await appIn(browser, locale);
            const shots = pageShots(page, { allow: ['signed-out-visitor'] });
            // `/qa-wide` opens as a sheet over the account menu: the language is picked first.
            await signInIn(page, locale);
            await navigateInApp(page, '/qa-wide');
            const add = locale === 'de-CH' ? 'Eintrag hinzufügen' : 'Add entry';
            await page.getByRole('button', { name: add }).first().click({ timeout: 30_000 });
            const option = page.getByText('Option B', { exact: true }).first();
            await expect(option).toBeAttached({ timeout: 30_000 });
            await option.scrollIntoViewIfNeeded();
            await expect(option).toBeVisible();
            await expect(page.getByText('Option A', { exact: true }).first()).toBeVisible();
            await shots.take('mobile-radio', 'phone', locale === 'de-CH' ? 'de' : 'en');
            await page.context().close();
        });
    }

    test('a de-CH guest who never opens the account menu sees German login, list and option labels (F617)', async ({
        browser,
        request,
    }) => {
        test.setTimeout(180_000);
        const state = serverStorageState();
        if (!state) throw new Error('No QA backend: run through `npm run test:dev`.');
        const suffix = `p6${Date.now().toString(36)}`;
        const keywordPrefix = `qa_e2e_p6_${suffix}_`;
        const routePrefix = `/qa-e2e-p6-${suffix}`;
        const token = await adminToken();
        const created = await importNews(request, token, keywordPrefix, routePrefix);
        const listKeyword = created.find((entry) => entry.keyword === `${keywordPrefix}news`)?.keyword;
        if (!listKeyword) throw new Error(`imported news list missing: ${created.map((e) => e.keyword).join(', ')}`);

        const context = await browser.newContext({
            storageState: state,
            baseURL: mobileBaseUrl(),
            locale: 'de-CH',
        });
        const page = await context.newPage();
        const shots = pageShots(page, { allow: ['signed-out-visitor'] });
        try {
            const texts = page.waitForResponse((r) => r.url().includes(`/texts/mobile?language_id=${GERMAN}`), {
                timeout: 30_000,
            });
            await page.goto('/login');
            await texts;
            await expect(page.getByRole('button', { name: 'Anmelden' })).toBeVisible({ timeout: 30_000 });
            await expect(page.getByText('Willkommen zurück')).toBeVisible();
            await expect(page.getByRole('button', { name: /sign in|log ?in/i })).toHaveCount(0);
            await expect(page.getByText('Add entry')).toHaveCount(0);
            await shots.take('mobile-guest-de', 'phone', 'login');

            await page.goto(`/${listKeyword}`);
            await expect(page.getByText(/Hinweis|Veröffentlicht|Freigabe|Funktion/).first()).toBeVisible({ timeout: 45_000 });
            await expect(page.getByText('Add entry')).toHaveCount(0);
            await shots.take('mobile-guest-de', 'phone', 'list');

            const { creds } = requireSignInPreconditions();
            await page.goto('/login');
            await submitCredentials(page, creds.email, creds.password);
            await expect(page, 'a successful sign-in leaves the sign-in screen').not.toHaveURL(/\/login(\?|$)/, {
                timeout: 30_000,
            });
            await page.goto('/qa-entries');
            await expect(page.getByRole('button', { name: 'Eintrag hinzufügen' }).first()).toBeVisible({ timeout: 30_000 });
            await expect(page.getByText('Add entry')).toHaveCount(0);
            await shots.take('mobile-guest-de', 'phone', 'entries');
        } finally {
            await context.close();
            await deleteImported(request, token, created, suffix);
        }
    });

    test('a signed-in German visitor sees history labels, not option codes (F1-P6-A2)', async ({
        browser,
        request,
    }) => {
        test.setTimeout(240_000);
        const state = serverStorageState();
        if (!state) throw new Error('No QA backend: run through `npm run test:dev`.');
        const suffix = `p6h${Date.now().toString(36)}`;
        const keywordPrefix = `qa_e2e_p6_${suffix}_`;
        const routePrefix = `/qa-e2e-p6-${suffix}`;
        const token = await adminToken();
        const created = await importNews(request, token, keywordPrefix, routePrefix);
        const cmsKeyword = created.find((entry) => entry.keyword === `${keywordPrefix}cms-news`)?.keyword;
        if (!cmsKeyword) throw new Error(`imported cms-news missing: ${created.map((e) => e.keyword).join(', ')}`);

        const page = await appIn(browser, 'de-CH');
        const shots = pageShots(page, { allow: ['signed-out-visitor'] });
        const adminPassword = ADMIN.password || process.env.QA_ADMIN_PASSWORD || process.env.QA_USER_PASSWORD || '';
        try {
            await openSignIn(page);
            await submitCredentials(page, ADMIN.email, adminPassword);
            await expect(page, 'a successful sign-in leaves the sign-in screen').not.toHaveURL(/\/login(\?|$)/, {
                timeout: 30_000,
            });
            await page.getByRole('button', { name: /Account menu|Kontomenü/ }).click();
            const menu = page.getByRole('dialog');
            const german = menu.getByRole('button', { name: LANGUAGE_NAMES['de-CH'], exact: true });
            await expect(german).toBeVisible();
            const alreadySelected = ((await german.innerText()) ?? '').includes('\u2713');
            if (!alreadySelected) {
                const texts = page.waitForResponse((r) => r.url().includes(`/texts/mobile?language_id=${GERMAN}`), {
                    timeout: 30_000,
                });
                await german.click();
                await texts;
            }
            await shots.take('mobile-account-menu', 'phone', 'de');
            if (await menu.isVisible()) await menu.getByRole('button', { name: /^(Close|Schliessen)$/ }).first().click({ position: { x: 5, y: 5 } });
            await expect(menu).toBeHidden();

            await page.goto(`/${cmsKeyword}`);
            const row = page.getByText('Wartungsfenster am Freitag').first();
            await expect(row).toBeVisible({ timeout: 45_000 });
            await expect(page.getByText('Hinweis').first()).toBeVisible();
            await row.click();
            await expect(page.getByTestId('form-list-record-view')).toBeVisible({ timeout: 15_000 });
            await page.getByTestId('form-list-record-edit').click();
            const sheet = page.getByTestId('form-list-sheet');
            await expect(sheet).toBeVisible({ timeout: 15_000 });
            await sheet.getByRole('button', { name: /^Kategorie:/ }).click();
            const release = page.getByRole('option', { name: 'Freigabe', exact: true });
            await expect(release).toBeVisible({ timeout: 15_000 });
            await release.click();
            await expect(sheet.getByRole('button', { name: /^Kategorie:/ })).toContainText('Freigabe');
            await sheet.getByRole('button', { name: 'Aktualisieren', exact: true }).click();
            await expect(sheet).toBeHidden({ timeout: 20_000 });
            // Saving returns to the list; history is opened from the row.
            await page.getByRole('button', { name: 'Verlauf Wartungsfenster am Freitag' }).click({ timeout: 15_000 });
            const history = page.getByTestId('form-list-history');
            await expect(history).toBeVisible({ timeout: 20_000 });
            await expect(history.getByText(/Aktualisiert von/).first()).toBeVisible();
            await history.locator('[data-testid^="form-list-version-details-"]').first().click({ timeout: 15_000 });
            const version = page.getByTestId('form-list-history-version');
            await expect(version).toBeVisible({ timeout: 20_000 });
            await expect(version.getByText('Hinweis').first()).toBeVisible();
            await expect(version.getByText('Freigabe').first()).toBeVisible();
            // Fields are named by the list's column label, not by the input name.
            await expect(version.getByText('Kategorie', { exact: true }).first()).toBeVisible();
            await expect(version.getByText('category', { exact: true })).toHaveCount(0);
            await expect(version.getByText('Notice', { exact: true })).toHaveCount(0);
            await expect(version.getByText('Release', { exact: true })).toHaveCount(0);
            await shots.take('mobile-history', 'phone', 'de');
        } finally {
            await page.context().close();
            await deleteImported(request, token, created, suffix);
        }
    });
});

const BUNDLES_DIR = path.resolve(process.cwd(), '../tpfwb-frontend/examples/cms-in-cms');

interface IImported {
    page_id: number;
    keyword: string;
}

async function importNews(
    request: APIRequestContext,
    token: string,
    keywordPrefix: string,
    routePrefix: string,
): Promise<IImported[]> {
    const headers = { Authorization: `Bearer ${token}` };
    const bundle = JSON.parse(fs.readFileSync(path.join(BUNDLES_DIR, 'news.bundle.json'), 'utf8')) as Record<string, unknown>;
    const options = { keywordPrefix, routePrefix, importData: true };
    const validate = await request.post(api('/admin/pages/import/validate'), { headers, data: { bundle, options } });
    if (validate.status() >= 400) throw new Error(`validate news: ${validate.status()} ${await validate.text()}`);
    const imported = await request.post(api('/admin/pages/import'), { headers, data: { bundle, options } });
    if (imported.status() >= 400) throw new Error(`import news: ${imported.status()} ${await imported.text()}`);
    const created = ((await imported.json()) as { data?: { created?: IImported[] } }).data?.created ?? [];
    for (const entry of created) {
        // The app refuses `page_surface=cms` (`usePageContent`). The managed news list is the
        // one imported page with history and German option labels, so this journey publishes it
        // as a public page.
        const asPublicList = /cms-news$/i.test(entry.keyword);
        if (/cms/i.test(entry.keyword) && !asPublicList) continue;
        const page = await request.get(api(`/admin/pages/${entry.page_id}`), { headers });
        const draft = ((await page.json()) as { data?: { draft_version?: number } }).data?.draft_version;
        const putHeaders = {
            ...headers,
            'Content-Type': 'application/json',
            ...(typeof draft === 'number' ? { 'X-Page-Version': String(draft) } : {}),
        };
        const opened = await request.put(api(`/admin/pages/${entry.page_id}`), {
            headers: putHeaders,
            data: { pageData: asPublicList ? { openAccess: true, surface: 'public' } : { openAccess: true }, fields: [] },
        });
        if (opened.status() >= 400) throw new Error(`open_access ${entry.keyword}: ${opened.status()}`);
        const again = await request.get(api(`/admin/pages/${entry.page_id}`), { headers });
        const draft2 = ((await again.json()) as { data?: { draft_version?: number } }).data?.draft_version;
        const pubHeaders = {
            ...headers,
            'Content-Type': 'application/json',
            ...(typeof draft2 === 'number' ? { 'X-Page-Version': String(draft2) } : {}),
        };
        const published = await request.post(api(`/admin/pages/${entry.page_id}/versions/publish`), {
            headers: pubHeaders,
            data: {},
        });
        if (published.status() >= 400) throw new Error(`publish ${entry.keyword}: ${published.status()}`);
    }
    return created;
}

async function deleteImported(
    request: APIRequestContext,
    token: string,
    created: IImported[],
    suffix: string,
): Promise<void> {
    const headers = { Authorization: `Bearer ${token}` };
    const apps = await request.get(api('/admin/cms-apps'), { headers });
    const list = ((await apps.json()) as { data?: { id: number; slug: string }[] }).data ?? [];
    const slug = `qa-e2e-p6-${suffix}-news`;
    const app = list.find((entry) => entry.slug === slug || entry.slug.includes(suffix));
    if (app) await request.delete(api(`/admin/cms-apps/${app.id}`), { headers });
    for (const entry of created) {
        const read = await request.get(api(`/admin/pages/${entry.page_id}`), { headers });
        if (read.status() !== 200) continue;
        const version = ((await read.json()) as { data: { draft_version?: number } }).data.draft_version ?? 1;
        await request.delete(api(`/admin/pages/${entry.page_id}`), {
            headers: { ...headers, 'X-Page-Version': String(version) },
        });
    }
}
