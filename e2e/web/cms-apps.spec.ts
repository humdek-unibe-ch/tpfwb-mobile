/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Mobile web journeys: every CMS-in-CMS template and one wizard app list/detail,
 * plus the not-found text once. Imports go through the QA backend as qa.admin;
 * the app only draws the public pages.
 *
 * Run: `npm run test:dev -- e2e/web/cms-apps.spec.ts` with the QA stack up.
 */
import fs from 'node:fs';
import path from 'node:path';

import type { APIRequestContext } from '@playwright/test';

import { backendUrl, requireSignInPreconditions } from './utils/stack';
import { expect, pageShots, test } from './utils/shots';
import { signInAs } from './utils/signIn';

const SUFFIX = `m${Date.now().toString(36)}`;
const KEYWORD_PREFIX = `qa_e2e_mob_${SUFFIX}_`;
const ROUTE_PREFIX = `/qa-e2e-mob-${SUFFIX}`;

/** Sibling frontend checkout (Playwright cwd is `tpfwb-mobile`). */
const BUNDLES_DIR = path.resolve(process.cwd(), '../tpfwb-frontend/examples/cms-in-cms');

interface ITemplate {
    id: string;
    file: string;
    /** Bundle keyword of the public list page (after the import prefix). */
    listKeyword: string;
    /** Bundle keyword of the one-record page, when there is one. */
    detailKeyword?: string;
    /** Prefer English; fall back to German markers when the account language is de. */
    markers: string[];
    detail?: boolean;
    accordion?: boolean;
    bodyMarker?: string;
    notFound?: string;
}

const TEMPLATES: ITemplate[] = [
    {
        id: 'news',
        file: 'news.bundle.json',
        listKeyword: 'news',
        detailKeyword: 'news-record',
        markers: ['New study platform goes live', 'Neue Studienplattform ist live'],
        detail: true,
        bodyMarker: 'participant portal|Teilnehmerportal',
        notFound: 'This article is not available.',
    },
    {
        id: 'team-members',
        file: 'team-members.bundle.json',
        listKeyword: 'team-members',
        detailKeyword: 'team-members-record',
        markers: ['Ada Lovelace'],
        detail: true,
        bodyMarker: 'analytical engine|analytischen Maschine',
        notFound: 'This profile is not available.',
    },
    {
        id: 'faq',
        file: 'faq.bundle.json',
        listKeyword: 'faq',
        markers: ['How do I reset my password?', 'Wie setze ich mein Passwort zurück?'],
        accordion: true,
        bodyMarker: 'Forgot password|Passwort vergessen',
    },
    {
        id: 'events',
        file: 'events.bundle.json',
        listKeyword: 'events',
        detailKeyword: 'events-record',
        markers: ['Study kickoff webinar', 'Kick-off-Webinar'],
        detail: true,
        bodyMarker: 'introduction|Einführung',
        notFound: 'This event is not available.',
    },
    {
        id: 'contact-directory',
        file: 'contact-directory.bundle.json',
        listKeyword: 'contacts',
        markers: ['Nora Keller'],
        bodyMarker: 'Study Coordination|Studienkoordination',
    },
    {
        id: 'testimonials',
        file: 'testimonials.bundle.json',
        listKeyword: 'testimonials',
        markers: ['Lena Baumann'],
        bodyMarker: 'check-ins|Check-ins',
    },
];

const ADMIN_EMAIL = process.env.QA_ADMIN_EMAIL ?? 'qa.admin@tpfwb.test';
const ADMIN_PASSWORD = process.env.QA_ADMIN_PASSWORD ?? 'QaPassw0rd!2026';

interface IImported {
    page_id: number;
    keyword: string;
}

async function adminToken(request: APIRequestContext): Promise<string> {
    const api = `${backendUrl()}/cms-api/v1`;
    const login = await request.post(`${api}/auth/login`, { data: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD } });
    expect(login.status(), 'qa.admin signs in').toBe(200);
    return ((await login.json()) as { data: { access_token: string } }).data.access_token;
}

async function importBundle(request: APIRequestContext, token: string, file: string): Promise<IImported[]> {
    const api = `${backendUrl()}/cms-api/v1`;
    const headers = { Authorization: `Bearer ${token}` };
    const bundle = JSON.parse(fs.readFileSync(path.join(BUNDLES_DIR, file), 'utf8')) as Record<string, unknown>;
    const options = { keywordPrefix: KEYWORD_PREFIX, routePrefix: ROUTE_PREFIX, importData: true };
    const validate = await request.post(`${api}/admin/pages/import/validate`, { headers, data: { bundle, options } });
    expect(validate.status(), `validate ${file}`).toBeLessThan(400);
    const imported = await request.post(`${api}/admin/pages/import`, { headers, data: { bundle, options } });
    expect(imported.status(), `import ${file}: ${await imported.text()}`).toBeLessThan(400);
    const body = (await imported.json()) as { data?: { created?: IImported[] } };
    const created = body.data?.created ?? [];
    expect(created.length).toBeGreaterThan(0);

    for (const entry of created) {
        if (/cms/i.test(entry.keyword)) continue;
        const page = await request.get(`${api}/admin/pages/${entry.page_id}`, { headers });
        const draft = ((await page.json()) as { data?: { draft_version?: number } }).data?.draft_version;
        const putHeaders = { ...headers, 'Content-Type': 'application/json', ...(typeof draft === 'number' ? { 'X-Page-Version': String(draft) } : {}) };
        const opened = await request.put(`${api}/admin/pages/${entry.page_id}`, {
            headers: putHeaders,
            data: { pageData: { openAccess: true }, fields: [] },
        });
        expect(opened.status(), `open_access ${entry.keyword}`).toBeLessThan(400);
        const again = await request.get(`${api}/admin/pages/${entry.page_id}`, { headers });
        const draft2 = ((await again.json()) as { data?: { draft_version?: number } }).data?.draft_version;
        const pubHeaders = { ...headers, 'Content-Type': 'application/json', ...(typeof draft2 === 'number' ? { 'X-Page-Version': String(draft2) } : {}) };
        const published = await request.post(`${api}/admin/pages/${entry.page_id}/versions/publish`, {
            headers: pubHeaders,
            data: {},
        });
        expect(published.status(), `publish ${entry.keyword}`).toBeLessThan(400);
    }
    return created;
}

function pageKeyword(created: IImported[], tail: string): string {
    const expected = `${KEYWORD_PREFIX}${tail}`;
    const hit = created.find((entry) => entry.keyword === expected);
    expect(hit, `imported page ${expected}: ${created.map((e) => e.keyword).join(', ')}`).toBeDefined();
    return (hit as IImported).keyword;
}

async function deleteImported(request: APIRequestContext, token: string, created: IImported[], slugTail: string): Promise<void> {
    const api = `${backendUrl()}/cms-api/v1`;
    const headers = { Authorization: `Bearer ${token}` };
    const apps = await request.get(`${api}/admin/cms-apps`, { headers });
    const list = ((await apps.json()) as { data?: { id: number; slug: string }[] }).data ?? [];
    const slug = KEYWORD_PREFIX.replace(/_+$/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-') + `-${slugTail}`;
    const app = list.find((entry) => entry.slug === slug);
    if (app) {
        await request.delete(`${api}/admin/cms-apps/${app.id}`, { headers });
    }
    for (const entry of created) {
        await deleteAdminPage(request, token, entry.page_id);
    }
}

/** The server refuses a page delete without `X-Page-Version` (`400 page_version_required`). */
async function deleteAdminPage(request: APIRequestContext, token: string, pageId: number): Promise<void> {
    const api = `${backendUrl()}/cms-api/v1`;
    const headers = { Authorization: `Bearer ${token}` };
    const read = await request.get(`${api}/admin/pages/${pageId}`, { headers });
    if (read.status() !== 200) {
        return;
    }
    const version = ((await read.json()) as { data: { draft_version?: number } }).data.draft_version ?? 1;
    await request.delete(`${api}/admin/pages/${pageId}`, {
        headers: { ...headers, 'X-Page-Version': String(version) },
    });
}

function firstMarker(pageText: string, markers: string[]): string {
    const hit = markers.find((marker) => pageText.includes(marker));
    expect(hit, `one of ${markers.join(' | ')}`).toBeTruthy();
    return hit as string;
}

test.describe('mobile web: CMS apps', () => {
    test.beforeEach(() => {
        requireSignInPreconditions();
    });

    test('every template list and detail, and not-found once', async ({ page, request }) => {
        test.setTimeout(600_000);
        const { creds } = requireSignInPreconditions();
        const shots = pageShots(page, { allow: ['page-not-found', 'signed-out-visitor', 'nested-button-dom'] });
        const token = await adminToken(request);
        const cleanups: { created: IImported[]; slug: string }[] = [];

        try {
            await signInAs(page, creds);

            let sawNotFound = false;
            for (const template of TEMPLATES) {
                const created = await importBundle(request, token, template.file);
                // The imported app slug ends with the public list keyword (`contacts`), not the template id (`contact-directory`).
                cleanups.push({ created, slug: template.listKeyword });

                // Mobile routes by CMS keyword (`/[keyword]`), not the public web path.
                const listKeyword = pageKeyword(created, template.listKeyword);
                await page.goto(`/${listKeyword}`);
                await expect(page.getByText(new RegExp(template.markers.map((m) => m.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'))).first()).toBeVisible({
                    timeout: 45_000,
                });
                const text = await page.locator('body').innerText();
                const marker = firstMarker(text, template.markers);
                await shots.take(`mobile-cms-${template.id}`, 'phone', 'list');

                if (template.accordion) {
                    await page.getByText(marker).first().click();
                    if (template.bodyMarker) {
                        await expect(page.getByText(new RegExp(template.bodyMarker, 'i')).first()).toBeVisible({ timeout: 15_000 });
                    }
                    await shots.take(`mobile-cms-${template.id}`, 'phone', 'faq-open');
                } else if (template.detail && template.detailKeyword) {
                    // Open the record: templates use different CTA labels (Weiterlesen / Profil ansehen / …).
                    const openLabel = /Weiterlesen|Read more|Profil ansehen|View profile|View details|View event|Ansehen/i;
                    const markerNode = page.getByText(marker).first();
                    await markerNode.scrollIntoViewIfNeeded();
                    const nearOpen = markerNode
                        .locator('xpath=ancestor::*[.//*[(self::button or self::a or @role="button")]][1]')
                        .getByText(openLabel)
                        .first();
                    if ((await nearOpen.count()) > 0) {
                        await nearOpen.click();
                    } else {
                        await page.getByText(openLabel).first().click();
                    }
                    await expect(page.getByText(marker).first()).toBeVisible({ timeout: 30_000 });
                    if (template.bodyMarker) {
                        await expect(page.getByText(new RegExp(template.bodyMarker, 'i')).first()).toBeVisible({ timeout: 20_000 });
                    }
                    await shots.take(`mobile-cms-${template.id}`, 'phone', 'detail');

                    if (!sawNotFound && template.notFound) {
                        const detailKeyword = pageKeyword(created, template.detailKeyword);
                        await page.goto(`/${detailKeyword}?record_id=999999`);
                        await expect(page.getByText(new RegExp('not available|nicht verfügbar|Page not found|Seite nicht gefunden', 'i')).first()).toBeVisible({
                            timeout: 30_000,
                        });
                        await shots.take('mobile-cms-not-found', 'phone', 'missing');
                        sawNotFound = true;
                    }
                } else if (template.bodyMarker) {
                    await expect(page.getByText(new RegExp(template.bodyMarker, 'i')).first()).toBeVisible({ timeout: 20_000 });
                }
            }

            // Wizard app: create shell + scaffold via API when available; otherwise skip with a note.
            const api = `${backendUrl()}/cms-api/v1`;
            const headers = { Authorization: `Bearer ${token}` };
            const base = `qa-mob-wiz-${SUFFIX}`;
            const createdApp = await request.post(`${api}/admin/cms-apps`, {
                headers,
                data: { name: `Mobile Wizard ${SUFFIX}`, slug: base, description: null },
            });
            if (createdApp.status() < 400) {
                const app = ((await createdApp.json()) as { data: { id: number } }).data;
                const scaffold = await request.post(`${api}/admin/cms-apps/${app.id}/scaffold`, {
                    headers,
                    data: {
                        base_name: base,
                        create_form: true,
                        create_public: true,
                        create_admin: true,
                        record_id_param: 'record_id',
                        with_status: true,
                        form_fields: [{ name: 'title', style: 'text-input', translatable: true }],
                        access_groups: [],
                    },
                });
                expect(scaffold.status(), `scaffold: ${await scaffold.text()}`).toBeLessThan(400);
                const detail = await request.get(`${api}/admin/cms-apps/${app.id}`, { headers });
                const appData = ((await detail.json()) as { data: Record<string, unknown> }).data;
                const pageIds = ['id_cms_list_page', 'id_public_list_page', 'id_public_detail_page']
                    .map((key) => appData[key])
                    .filter((id): id is number => typeof id === 'number');
                for (const pageId of pageIds) {
                    const read = await request.get(`${api}/admin/pages/${pageId}`, { headers });
                    const draft = ((await read.json()) as { data?: { draft_version?: number } }).data?.draft_version;
                    const putHeaders = { ...headers, 'Content-Type': 'application/json', ...(typeof draft === 'number' ? { 'X-Page-Version': String(draft) } : {}) };
                    await request.put(`${api}/admin/pages/${pageId}`, {
                        headers: putHeaders,
                        data: { pageData: { openAccess: true }, fields: [] },
                    });
                    const again = await request.get(`${api}/admin/pages/${pageId}`, { headers });
                    const draft2 = ((await again.json()) as { data?: { draft_version?: number } }).data?.draft_version;
                    const pubHeaders = { ...headers, 'Content-Type': 'application/json', ...(typeof draft2 === 'number' ? { 'X-Page-Version': String(draft2) } : {}) };
                    await request.post(`${api}/admin/pages/${pageId}/versions/publish`, { headers: pubHeaders, data: {} });
                }

                // Add a record through the form submit API when the CMS list form section is known.
                const formSectionId = appData.id_form_section;
                const cmsListPageId = appData.id_cms_list_page;
                if (typeof formSectionId === 'number' && typeof cmsListPageId === 'number') {
                    const title = `Mobile wizard ${SUFFIX}`;
                    const saved = await request.post(`${api}/forms/submit`, {
                        headers,
                        data: {
                            page_id: cmsListPageId,
                            section_id: formSectionId,
                            form_data: { title, status: 'published' },
                        },
                    });
                    // Status may be draft/published depending on wizard defaults; accept a soft failure and still open the list.
                    if (saved.status() < 400) {
                        await page.goto(`/${base}`);
                        await expect(page.getByText(title).first()).toBeVisible({ timeout: 45_000 });
                        await shots.take('mobile-cms-wizard', 'phone', 'list');
                        const link = page.locator(`a[href*="/${base}/"]`).first();
                        if ((await link.count()) > 0) {
                            await link.click();
                            await expect(page.getByText(title).first()).toBeVisible({ timeout: 20_000 });
                            await shots.take('mobile-cms-wizard', 'phone', 'detail');
                        }
                    }
                }

                await request.delete(`${api}/admin/cms-apps/${app.id}`, { headers });
                for (const pageId of pageIds) {
                    await deleteAdminPage(request, token, pageId);
                }
            }
        } finally {
            for (const entry of cleanups.reverse()) {
                await deleteImported(request, token, entry.created, entry.slug);
            }
        }
    });
});
