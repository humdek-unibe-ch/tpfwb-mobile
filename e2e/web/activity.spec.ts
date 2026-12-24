/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * A tracked stay and a marked click in the mobile web build are stored as a `page_view` and a `click`
 * (task `2026-12-16-pre-release-architecture`, P10-A6, P10-A7). The admin turns tracking on through the API;
 * `qa.user` opens the seeded `qa-entries` page, stays, presses a section marked `track_clicks` and leaves.
 * The profile switch is pictured for personal choice `none`, `opt_in` (off) and `opt_out` (on).
 *
 * Run: `npm run test:dev -- e2e/web/activity.spec.ts` with the QA stack up (`docs/developer/web-e2e.md`).
 */
import type { APIRequestContext, Page } from '@playwright/test';

import { backendUrl, requireSignInPreconditions } from './utils/stack';
import { expect, pageShots, test } from './utils/shots';
import { signInAs } from './utils/signIn';

const ADMIN_EMAIL = process.env.QA_ADMIN_EMAIL ?? 'qa.admin@tpfwb.test';
const ADMIN_PASSWORD = process.env.QA_ADMIN_PASSWORD ?? 'QaPassw0rd!2026';
// `qa-feedback` is a web-only page: the mobile client answers 404. `qa-entries` is mobile_and_web.
const TRACKED_KEYWORD = 'qa-entries';
const LEAVE_KEYWORD = 'home';

interface ISection {
    id: number;
    track_clicks?: boolean;
    children?: ISection[];
}

interface IActivityEvent {
    kind: string;
    client_type: string;
    visible_ms: number | null;
    section_id: number | null;
}

function api(): string {
    const backend = backendUrl();
    if (!backend) {
        throw new Error('TPFWB_E2E_BACKEND_URL is not set');
    }
    return `${backend}/cms-api/v1`;
}

async function login(request: APIRequestContext, email: string, password: string): Promise<string> {
    const response = await request.post(`${api()}/auth/login`, { data: { email, password } });
    expect(response.status(), `${email} signs in`).toBe(200);
    return ((await response.json()) as { data: { access_token: string } }).data.access_token;
}

async function adminToken(request: APIRequestContext): Promise<string> {
    return login(request, ADMIN_EMAIL, ADMIN_PASSWORD);
}

async function putSettings(
    request: APIRequestContext,
    token: string,
    body: Record<string, unknown>,
): Promise<void> {
    const response = await request.put(`${api()}/admin/activity/settings`, {
        headers: { Authorization: `Bearer ${token}` },
        data: body,
    });
    expect(response.status(), `activity settings ${JSON.stringify(body)}: ${await response.text()}`).toBe(200);
}

function pageIdByKeyword(node: unknown, keyword: string): number | null {
    if (Array.isArray(node)) {
        for (const item of node) {
            const found = pageIdByKeyword(item, keyword);
            if (found !== null) {
                return found;
            }
        }
        return null;
    }
    if (!node || typeof node !== 'object') {
        return null;
    }
    const record = node as Record<string, unknown>;
    const id = record.id_pages ?? record.id;
    if (record.keyword === keyword && (typeof id === 'number' || (typeof id === 'string' && /^\d+$/.test(id)))) {
        return Number(id);
    }
    for (const value of Object.values(record)) {
        const found = pageIdByKeyword(value, keyword);
        if (found !== null) {
            return found;
        }
    }
    return null;
}

function firstSectionId(sections: ISection[] | undefined): ISection | null {
    for (const section of sections ?? []) {
        if (typeof section.id === 'number') {
            return section;
        }
        const inner = firstSectionId(section.children);
        if (inner) {
            return inner;
        }
    }
    return null;
}

function fieldIdNamed(node: unknown, name: string): number | null {
    if (Array.isArray(node)) {
        for (const item of node) {
            const found = fieldIdNamed(item, name);
            if (found !== null) {
                return found;
            }
        }
        return null;
    }
    if (!node || typeof node !== 'object') {
        return null;
    }
    const record = node as Record<string, unknown>;
    if (record.name === name && typeof record.id === 'number') {
        return record.id;
    }
    for (const value of Object.values(record)) {
        const found = fieldIdNamed(value, name);
        if (found !== null) {
            return found;
        }
    }
    return null;
}

async function draftVersion(request: APIRequestContext, token: string, pageId: number): Promise<number> {
    const page = await request.get(`${api()}/admin/pages/${pageId}`, {
        headers: { Authorization: `Bearer ${token}` },
    });
    expect(page.status(), 'admin reads the page draft version').toBe(200);
    const version = ((await page.json()) as { data: { draft_version?: number } }).data.draft_version;
    expect(version, 'the page names its draft version').toEqual(expect.any(Number));
    return version as number;
}

async function markClicks(request: APIRequestContext, token: string, pageId: number): Promise<number> {
    const headers = { Authorization: `Bearer ${token}` };
    const listed = await request.get(`${api()}/admin/pages/${pageId}/sections`, { headers });
    expect(listed.status(), 'admin reads the page sections').toBe(200);
    const listedBody = (await listed.json()) as { data: { sections: ISection[] } };
    const section = firstSectionId(listedBody.data.sections);
    expect(section, 'the tracked page has a section').not.toBeNull();
    const sectionId = section!.id;
    const detail = await request.get(`${api()}/admin/pages/${pageId}/sections/${sectionId}`, { headers });
    expect(detail.status(), 'admin reads the section').toBe(200);
    const trackField = fieldIdNamed(await detail.json(), 'track_clicks');
    expect(trackField, 'the section has the track_clicks setting').not.toBeNull();
    const version = await draftVersion(request, token, pageId);
    const saved = await request.put(`${api()}/admin/pages/${pageId}/sections/${sectionId}`, {
        headers: { ...headers, 'X-Page-Version': String(version) },
        data: { contentFields: [], propertyFields: [{ fieldId: trackField, value: 1 }] },
    });
    expect(saved.status(), `track_clicks is saved: ${await saved.text()}`).toBe(200);
    const nextVersion = await draftVersion(request, token, pageId);
    const published = await request.post(`${api()}/admin/pages/${pageId}/versions/publish`, {
        headers: { ...headers, 'X-Page-Version': String(nextVersion) },
        data: {},
    });
    expect(published.status(), `the tracked page is published: ${await published.text()}`).toBeLessThan(300);
    await request.delete(`${api()}/admin/pages/${pageId}/lock`, { headers });
    return sectionId;
}

async function openProfile(page: Page): Promise<void> {
    await page.goto('/profile');
    await expect(page.getByRole('button', { name: 'Account menu' })).toBeVisible({ timeout: 30_000 });
}

// Both tests switch the instance-wide activity settings and put them back, so they run one after the other, never in
// two workers (`fullyParallel`): the end of one switched tracking off under the other.
test.describe.configure({ mode: 'default' });

test.describe('mobile web: activity', () => {
    test.beforeEach(() => {
        requireSignInPreconditions();
    });

    test('a stay and a marked click are stored, and the profile switch follows personal choice', async ({
        page,
        request,
    }) => {
        test.setTimeout(180_000);
        const { creds } = requireSignInPreconditions();
        const shots = pageShots(page, { allow: ['signed-out-visitor'] });
        const admin = await adminToken(request);
        const previous = await request.get(`${api()}/admin/activity/settings`, {
            headers: { Authorization: `Bearer ${admin}` },
        });
        expect(previous.status(), 'admin reads activity settings').toBe(200);
        const original = ((await previous.json()) as { data: Record<string, unknown> }).data;

        try {
            await putSettings(request, admin, {
                activity_enabled: true,
                activity_track_page_time: true,
                activity_track_clicks: true,
                activity_audience: 'all_users',
                activity_personal_choice: 'none',
                activity_pages_mode: 'all_except',
                activity_pages: [],
            });

            const pages = await request.get(`${api()}/admin/pages`, {
                headers: { Authorization: `Bearer ${admin}` },
            });
            expect(pages.status(), 'admin lists pages').toBe(200);
            const pageId = pageIdByKeyword(await pages.json(), TRACKED_KEYWORD);
            expect(pageId, `admin finds ${TRACKED_KEYWORD}`).not.toBeNull();
            const sectionId = await markClicks(request, admin, pageId!);

            const participant = await login(request, creds.email, creds.password);
            const userData = await request.get(`${api()}/auth/user-data`, {
                headers: { Authorization: `Bearer ${participant}` },
            });
            expect(userData.status(), 'qa.user reads user data').toBe(200);
            const userBody = (await userData.json()) as { data: { id: string; activity?: { tracked?: boolean } } };
            expect(userBody.data.id, 'user-data names the person by public id').toMatch(
                /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
            );
            expect(userBody.data.activity?.tracked, 'qa.user is tracked while choice is none').toBe(true);

            // Admin activity routes keep the integer user id (D313).
            const users = await request.get(
                `${api()}/admin/users?search=${encodeURIComponent(creds.email)}&pageSize=20`,
                { headers: { Authorization: `Bearer ${admin}` } },
            );
            expect(users.status(), 'admin lists users').toBe(200);
            const listedUsers = ((await users.json()) as { data: { users: { id: number; email?: string }[] } }).data
                .users;
            const match = listedUsers.find((row) => row.email === creds.email);
            expect(match?.id, `admin finds the integer id of ${creds.email}`).toEqual(expect.any(Number));
            const userId = match!.id;

            const activitySwitch = page.getByRole('switch', {
                name: /Share my activity with the study team|Meine Aktivität mit dem Studienteam teilen/,
            });
            await signInAs(page, creds);
            await openProfile(page);
            await expect(page.getByText(creds.email)).toBeVisible({ timeout: 30_000 });
            await expect(activitySwitch).toHaveCount(0);
            await shots.take('mobile-profile-activity', 'phone', 'hidden');

            await putSettings(request, admin, { activity_personal_choice: 'opt_in' });
            await page.reload();
            await expect(activitySwitch).toBeVisible({ timeout: 30_000 });
            await expect(activitySwitch).not.toBeChecked();
            await shots.take('mobile-profile-activity', 'phone', 'off');

            await putSettings(request, admin, { activity_personal_choice: 'opt_out' });
            await page.reload();
            await expect(activitySwitch).toBeVisible({ timeout: 30_000 });
            await expect(activitySwitch).toBeChecked();
            await shots.take('mobile-profile-activity', 'phone', 'on');

            await putSettings(request, admin, { activity_personal_choice: 'none' });
            await page.goto(`/${TRACKED_KEYWORD}`);
            await expect(page.getByTestId('form-list-entries')).toBeVisible({ timeout: 30_000 });
            const payload = await request.get(`${api()}/pages/by-keyword/${TRACKED_KEYWORD}`, {
                headers: {
                    Authorization: `Bearer ${participant}`,
                    'X-Client-Type': 'mobile',
                    'X-Client-Version': '0.1.0',
                },
            });
            expect(payload.status(), 'qa.user reads the tracked page').toBe(200);
            const tracked = (await payload.json()) as {
                data: { activity?: { track?: boolean }; page: { sections: ISection[] } };
            };
            expect(tracked.data.activity?.track, 'the page payload says the visit is tracked').toBe(true);
            const marked = firstSectionId(
                (function walk(sections: ISection[] | undefined): ISection[] {
                    const found: ISection[] = [];
                    for (const section of sections ?? []) {
                        if (section.track_clicks === true) {
                            found.push(section);
                        }
                        found.push(...walk(section.children));
                    }
                    return found;
                })(tracked.data.page.sections),
            );
            expect(marked?.id, 'a section of the published page is marked track_clicks').toBe(sectionId);

            await shots.take('mobile-tracked-page', 'phone', 'before-click');
            await page.waitForTimeout(3_000);
            await page.getByTestId('form-list-entries').click();
            await shots.take('mobile-tracked-page', 'phone', 'after-click');
            await page.goto(`/${LEAVE_KEYWORD}`);
            await expect(page.getByRole('button', { name: 'Account menu' })).toBeVisible({ timeout: 30_000 });

            await expect
                .poll(
                    async () => {
                        const listed = await request.get(
                            `${api()}/admin/activity/events?user_id=${userId}&client_type=mobile`,
                            { headers: { Authorization: `Bearer ${admin}` } },
                        );
                        if (listed.status() !== 200) {
                            return [];
                        }
                        return ((await listed.json()) as { data: { events: IActivityEvent[] } }).data.events;
                    },
                    { message: 'the stay and the click are stored for qa.user', timeout: 45_000 },
                )
                .toEqual(
                    expect.arrayContaining([
                        expect.objectContaining({
                            kind: 'page_view',
                            client_type: 'mobile',
                            visible_ms: expect.any(Number),
                        }),
                        expect.objectContaining({
                            kind: 'click',
                            client_type: 'mobile',
                            section_id: sectionId,
                        }),
                    ]),
                );

            const listed = await request.get(
                `${api()}/admin/activity/events?user_id=${userId}&client_type=mobile`,
                { headers: { Authorization: `Bearer ${admin}` } },
            );
            const events = ((await listed.json()) as { data: { events: IActivityEvent[] } }).data.events;
            const view = events.find((event) => event.kind === 'page_view' && (event.visible_ms ?? 0) >= 2_000);
            expect(view, 'one page_view with client_type mobile and visible_ms at least 2000').toBeTruthy();
            const click = events.find((event) => event.kind === 'click' && event.section_id === sectionId);
            expect(click, 'one click with the marked section id').toBeTruthy();
        } finally {
            await putSettings(request, admin, {
                activity_enabled: original.activity_enabled,
                activity_track_page_time: original.activity_track_page_time,
                activity_track_clicks: original.activity_track_clicks,
                activity_audience: original.activity_audience,
                activity_personal_choice: original.activity_personal_choice,
                activity_pages_mode: original.activity_pages_mode,
                activity_pages: original.activity_pages,
            }).catch(() => undefined);
        }
    });

    test('a page opened as a sheet over home keeps its view and its click', async ({ page, request }) => {
        test.setTimeout(180_000);
        const { creds } = requireSignInPreconditions();
        const shots = pageShots(page, { allow: ['signed-out-visitor'] });
        const admin = await adminToken(request);
        const previous = await request.get(`${api()}/admin/activity/settings`, {
            headers: { Authorization: `Bearer ${admin}` },
        });
        expect(previous.status(), 'admin reads activity settings').toBe(200);
        const original = ((await previous.json()) as { data: Record<string, unknown> }).data;
        const sheetKeyword = 'qa_activity_sheet';
        const sheetLabel = 'Click sheet';
        let pageId: number | null = null;

        try {
            const leftoverPages: unknown = await (
                await request.get(`${api()}/admin/pages`, { headers: { Authorization: `Bearer ${admin}` } })
            ).json();
            const leftover = pageIdByKeyword(leftoverPages, sheetKeyword);
            if (leftover !== null) {
                await deleteAdminPage(request, admin, leftover);
            }

            const groups = await request.get(`${api()}/admin/groups?search=subject&pageSize=20`, {
                headers: { Authorization: `Bearer ${admin}` },
            });
            expect(groups.status(), 'admin lists groups').toBe(200);
            const subject = ((await groups.json()) as { data: { groups: { id: number; name: string }[] } }).data.groups.find(
                (row) => row.name === 'subject',
            );
            expect(subject?.id, 'the subject group exists').toEqual(expect.any(Number));

            const created = await request.post(`${api()}/admin/pages`, {
                headers: { Authorization: `Bearer ${admin}` },
                data: {
                    keyword: sheetKeyword,
                    pageAccessTypeCode: 'mobile_and_web',
                    url: `/${sheetKeyword}`,
                    accessGroups: [subject!.id],
                },
            });
            expect(created.status(), `create ${sheetKeyword}: ${await created.text()}`).toBe(201);
            pageId = ((await created.json()) as { data: { id: number } }).data.id;

            const sectionId = await addTrackedButton(request, admin, pageId, sheetLabel);

            await putSettings(request, admin, {
                activity_enabled: true,
                activity_track_page_time: true,
                activity_track_clicks: true,
                activity_audience: 'all_users',
                activity_personal_choice: 'none',
                activity_pages_mode: 'only_selected',
                activity_pages: [pageId],
            });

            const users = await request.get(
                `${api()}/admin/users?search=${encodeURIComponent(creds.email)}&pageSize=20`,
                { headers: { Authorization: `Bearer ${admin}` } },
            );
            expect(users.status(), 'admin lists users').toBe(200);
            const listedUsers = ((await users.json()) as { data: { users: { id: number; email?: string }[] } }).data
                .users;
            const match = listedUsers.find((row) => row.email === creds.email);
            expect(match?.id, `admin finds the integer id of ${creds.email}`).toEqual(expect.any(Number));
            const userId = match!.id;

            await signInAs(page, creds);
            await page.goto(`/${sheetKeyword}`);
            const sheetButton = page.getByRole('button', { name: sheetLabel });
            await expect(sheetButton).toBeVisible({ timeout: 30_000 });
            await shots.take('mobile-activity-sheet', 'phone', 'open');
            await page.waitForTimeout(4_000);
            await sheetButton.click();
            await page.waitForTimeout(2_000);
            await page.getByRole('button', { name: /close|schliessen|schließen/i }).click();

            await expect
                .poll(
                    async () => {
                        const listed = await request.get(
                            `${api()}/admin/activity/events?user_id=${userId}&client_type=mobile&page_id=${pageId}`,
                            { headers: { Authorization: `Bearer ${admin}` } },
                        );
                        if (listed.status() !== 200) {
                            return [];
                        }
                        return ((await listed.json()) as { data: { events: IActivityEvent[] } }).data.events;
                    },
                    { message: 'the sheet view and its click are stored', timeout: 60_000 },
                )
                .toEqual(
                    expect.arrayContaining([
                        expect.objectContaining({
                            kind: 'page_view',
                            visible_ms: expect.any(Number),
                        }),
                        expect.objectContaining({
                            kind: 'click',
                            section_id: sectionId,
                        }),
                    ]),
                );

            const listed = await request.get(
                `${api()}/admin/activity/events?user_id=${userId}&client_type=mobile&page_id=${pageId}`,
                { headers: { Authorization: `Bearer ${admin}` } },
            );
            const events = ((await listed.json()) as { data: { events: IActivityEvent[] } }).data.events;
            const views = events.filter((event) => event.kind === 'page_view');
            const clicks = events.filter((event) => event.kind === 'click' && event.section_id === sectionId);
            expect(views, 'exactly one page_view of the sheet').toHaveLength(1);
            expect(views[0]?.visible_ms ?? 0, 'the sheet view lasted at least 5000 ms').toBeGreaterThanOrEqual(5000);
            expect(clicks, 'exactly one click with the button section id').toHaveLength(1);
        } finally {
            await putSettings(request, admin, {
                activity_enabled: original.activity_enabled,
                activity_track_page_time: original.activity_track_page_time,
                activity_track_clicks: original.activity_track_clicks,
                activity_audience: original.activity_audience,
                activity_personal_choice: original.activity_personal_choice,
                activity_pages_mode: original.activity_pages_mode,
                activity_pages: original.activity_pages,
            }).catch(() => undefined);
            if (pageId !== null) {
                await deleteAdminPage(request, admin, pageId).catch(() => undefined);
            }
        }
    });
});

async function deleteAdminPage(request: APIRequestContext, token: string, pageId: number): Promise<void> {
    const headers = { Authorization: `Bearer ${token}` };
    const read = await request.get(`${api()}/admin/pages/${pageId}`, { headers });
    if (read.status() !== 200) {
        return;
    }
    const version = ((await read.json()) as { data: { draft_version?: number } }).data.draft_version ?? 1;
    await request.delete(`${api()}/admin/pages/${pageId}`, {
        headers: { ...headers, 'X-Page-Version': String(version) },
    });
}

async function addTrackedButton(
    request: APIRequestContext,
    token: string,
    pageId: number,
    label: string,
): Promise<number> {
    const headers = { Authorization: `Bearer ${token}` };
    const schema = await request.get(`${api()}/admin/styles/schema`, { headers });
    expect(schema.status(), 'admin reads the style schema').toBe(200);
    const styles = ((await schema.json()) as { data: Record<string, { id: number }> }).data;
    const button = styles.button;
    expect(button?.id, 'the button style exists').toEqual(expect.any(Number));
    let version = await draftVersion(request, token, pageId);
    const created = await request.post(`${api()}/admin/pages/${pageId}/sections/create`, {
        headers: { ...headers, 'X-Page-Version': String(version) },
        data: { styleId: button.id, position: 10, name: 'qa_activity_sheet_button' },
    });
    expect(created.status(), `create the sheet button: ${await created.text()}`).toBe(201);
    const sectionId = ((await created.json()) as { data: { id: number } }).data.id;
    const detail = await request.get(`${api()}/admin/pages/${pageId}/sections/${sectionId}`, { headers });
    expect(detail.status(), 'admin reads the button section').toBe(200);
    const detailBody: unknown = await detail.json();
    const labelField = fieldNamed(detailBody, 'label');
    const trackField = fieldIdNamed(detailBody, 'track_clicks');
    expect(labelField, 'the button has a label field').not.toBeNull();
    expect(trackField, 'the section has the track_clicks setting').not.toBeNull();
    const languages = labelField!.languageIds.length > 0 ? labelField!.languageIds : [1, 2];
    version = await draftVersion(request, token, pageId);
    const saved = await request.put(`${api()}/admin/pages/${pageId}/sections/${sectionId}`, {
        headers: { ...headers, 'X-Page-Version': String(version) },
        data: {
            contentFields: languages.map((languageId) => ({
                fieldId: labelField!.id,
                languageId,
                value: label,
            })),
            propertyFields: [{ fieldId: trackField, value: 1 }],
        },
    });
    expect(saved.status(), `the sheet button is saved: ${await saved.text()}`).toBe(200);
    const nextVersion = await draftVersion(request, token, pageId);
    const published = await request.post(`${api()}/admin/pages/${pageId}/versions/publish`, {
        headers: { ...headers, 'X-Page-Version': String(nextVersion) },
        data: {},
    });
    expect(published.status(), `the sheet page is published: ${await published.text()}`).toBeLessThan(300);
    await request.delete(`${api()}/admin/pages/${pageId}/lock`, { headers });
    return sectionId;
}

function fieldNamed(
    node: unknown,
    name: string,
): { id: number; languageIds: number[] } | null {
    if (Array.isArray(node)) {
        for (const item of node) {
            const found = fieldNamed(item, name);
            if (found !== null) {
                return found;
            }
        }
        return null;
    }
    if (!node || typeof node !== 'object') {
        return null;
    }
    const record = node as Record<string, unknown>;
    if (record.name === name && typeof record.id === 'number') {
        const translations = Array.isArray(record.translations) ? record.translations : [];
        const languageIds = translations
            .map((row) => (row && typeof row === 'object' ? (row as { language_id?: unknown }).language_id : null))
            .filter((id): id is number => typeof id === 'number');
        return { id: record.id, languageIds };
    }
    for (const value of Object.values(record)) {
        const found = fieldNamed(value, name);
        if (found !== null) {
            return found;
        }
    }
    return null;
}
