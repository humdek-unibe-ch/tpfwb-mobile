/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Accessibility of five app screens on the web build, plus a video page with captions and a transcript.
 *
 * Run: `npm run test:dev -- e2e/web/a11y.spec.ts` with the QA stack up (`docs/developer/web-e2e.md`).
 */
import fs from 'node:fs';
import path from 'node:path';

import type { APIRequestContext } from '@playwright/test';

import { backendUrl, requireSignInPreconditions } from './utils/stack';
import { expectNoSeriousA11yViolations } from './utils/a11y';
import { expect, pageShots, test } from './utils/shots';
import { identifierInput, openSignIn, passwordInput, signInAs } from './utils/signIn';

const ADMIN_EMAIL = process.env.QA_ADMIN_EMAIL ?? 'qa.admin@tpfwb.test';
const ADMIN_PASSWORD = process.env.QA_ADMIN_PASSWORD ?? 'QaPassw0rd!2026';
const SUFFIX = `a11y${Date.now().toString(36)}`;
const PAGE_KEYWORD = `qa-e2e-a11y-${SUFFIX}`;
const CAPTION_TEXT = 'Caption at the start';
const TRANSCRIPT_ONE = 'First paragraph of the talk';
const TRANSCRIPT_TWO = 'Second paragraph of the talk';

const TALK_MP4 = path.join(process.cwd(), 'e2e', 'web', 'fixtures', 'talk.mp4');

const CAPTIONS_VTT = `WEBVTT

00:00:00.000 --> 00:00:08.000
${CAPTION_TEXT}
`;

interface IEnvelope<T> {
    data: T;
}

async function adminHeaders(request: APIRequestContext): Promise<Record<string, string>> {
    const api = `${backendUrl()}/cms-api/v1`;
    const login = await request.post(`${api}/auth/login`, { data: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD } });
    expect(login.status(), 'qa.admin signs in').toBe(200);
    const token = ((await login.json()) as IEnvelope<{ access_token: string }>).data.access_token;
    return { Authorization: `Bearer ${token}` };
}

async function pageVersion(request: APIRequestContext, headers: Record<string, string>, pageId: number): Promise<number> {
    const page = await request.get(`${backendUrl()}/cms-api/v1/admin/pages/${pageId}`, { headers });
    expect(page.status()).toBe(200);
    return ((await page.json()) as IEnvelope<{ draft_version: number }>).data.draft_version;
}

async function uploadAsset(
    request: APIRequestContext,
    headers: Record<string, string>,
    name: string,
    mimeType: string,
    buffer: Buffer,
): Promise<string> {
    const uploaded = await request.post(`${backendUrl()}/cms-api/v1/admin/assets`, {
        headers,
        multipart: {
            file: { name, mimeType, buffer },
            name,
        },
    });
    expect(uploaded.status(), `upload ${name}: ${await uploaded.text()}`).toBe(201);
    const body = (await uploaded.json()) as IEnvelope<{ url?: string; uuid?: string }>;
    const url = body.data.url ?? (body.data.uuid ? `/cms-api/v1/assets/${body.data.uuid}` : '');
    expect(url, `upload ${name} returns an asset url`).toMatch(/\/cms-api\/v1\/assets\//);
    return url;
}

async function fieldIds(
    request: APIRequestContext,
    headers: Record<string, string>,
    pageId: number,
    sectionId: number,
): Promise<Map<string, { id: number; translatable: boolean }>> {
    const detail = await request.get(`${backendUrl()}/cms-api/v1/admin/pages/${pageId}/sections/${sectionId}`, { headers });
    expect(detail.status()).toBe(200);
    const fields = ((await detail.json()) as IEnvelope<{ fields: { id: number; name: string; translatable?: boolean | number }[] }>).data.fields;
    const map = new Map<string, { id: number; translatable: boolean }>();
    for (const field of fields) {
        map.set(field.name, { id: field.id, translatable: field.translatable === true || field.translatable === 1 });
    }
    return map;
}

async function languageIds(request: APIRequestContext, headers: Record<string, string>): Promise<number[]> {
    const list = await request.get(`${backendUrl()}/cms-api/v1/admin/languages`, { headers });
    expect(list.status()).toBe(200);
    return ((await list.json()) as IEnvelope<{ id: number }[]>).data.map((language) => language.id);
}

async function createVideoPage(request: APIRequestContext): Promise<{ pageId: number; keyword: string }> {
    const headers = await adminHeaders(request);
    const api = `${backendUrl()}/cms-api/v1`;
    const videoUrl = await uploadAsset(request, headers, `qa-${SUFFIX}.mp4`, 'video/mp4', fs.readFileSync(TALK_MP4));
    const captionsUrl = await uploadAsset(request, headers, `qa-${SUFFIX}.vtt`, 'text/vtt', Buffer.from(CAPTIONS_VTT, 'utf8'));

    const created = await request.post(`${api}/admin/pages`, {
        headers: { ...headers, 'Content-Type': 'application/json' },
        data: {
            keyword: PAGE_KEYWORD,
            pageAccessTypeCode: 'mobile_and_web',
            url: `/${PAGE_KEYWORD}`,
            openAccess: true,
        },
    });
    expect(created.status(), `create page: ${await created.text()}`).toBe(201);
    const pageId = ((await created.json()) as IEnvelope<{ id: number }>).data.id;

    await request.post(`${api}/admin/pages/${pageId}/lock`, { headers });
    let version = await pageVersion(request, headers, pageId);
    const writeHeaders = { ...headers, 'Content-Type': 'application/json', 'X-Page-Version': String(version) };

    const section = await request.post(`${api}/admin/pages/${pageId}/sections/create`, {
        headers: writeHeaders,
        data: { styleId: 27, position: 10, name: `qa_video_${SUFFIX}` },
    });
    expect(section.status(), `create video section: ${await section.text()}`).toBeLessThan(400);
    const sectionId = ((await section.json()) as IEnvelope<{ id: number }>).data.id;

    const fields = await fieldIds(request, headers, pageId, sectionId);
    const languages = await languageIds(request, headers);
    const videoField = fields.get('video_src');
    const captionsField = fields.get('captions_src');
    const transcriptField = fields.get('transcript');
    const altField = fields.get('alt');
    const autoplayField = fields.get('media_autoplay');
    const mutedField = fields.get('media_muted');
    expect(videoField && captionsField && transcriptField, 'video style has captions and transcript').toBeTruthy();

    version = await pageVersion(request, headers, pageId);
    const saved = await request.put(`${api}/admin/pages/${pageId}/sections/${sectionId}`, {
        headers: { ...headers, 'Content-Type': 'application/json', 'X-Page-Version': String(version) },
        data: {
            contentFields: languages.flatMap((languageId) => [
                { fieldId: transcriptField!.id, languageId, value: `<p>${TRANSCRIPT_ONE}</p><p>${TRANSCRIPT_TWO}</p>` },
                ...(altField ? [{ fieldId: altField.id, languageId, value: 'A short talk' }] : []),
            ]),
            propertyFields: [
                { fieldId: videoField!.id, value: videoUrl },
                { fieldId: captionsField!.id, value: captionsUrl },
                ...(autoplayField ? [{ fieldId: autoplayField.id, value: '1' }] : []),
                ...(mutedField ? [{ fieldId: mutedField.id, value: '1' }] : []),
            ],
        },
    });
    expect(saved.status(), `save video fields: ${await saved.text()}`).toBeLessThan(400);

    version = await pageVersion(request, headers, pageId);
    const published = await request.post(`${api}/admin/pages/${pageId}/versions/publish`, {
        headers: { ...headers, 'Content-Type': 'application/json', 'X-Page-Version': String(version) },
        data: {},
    });
    expect(published.status(), `publish: ${await published.text()}`).toBeLessThan(400);
    await request.delete(`${api}/admin/pages/${pageId}/lock`, { headers });
    return { pageId, keyword: PAGE_KEYWORD };
}

async function deleteVideoPage(request: APIRequestContext, pageId: number): Promise<void> {
    const headers = await adminHeaders(request);
    const read = await request.get(`${backendUrl()}/cms-api/v1/admin/pages/${pageId}`, { headers });
    if (read.status() !== 200) return;
    const version = ((await read.json()) as IEnvelope<{ draft_version?: number }>).data.draft_version ?? 1;
    await request.delete(`${backendUrl()}/cms-api/v1/admin/pages/${pageId}`, {
        headers: { ...headers, 'X-Page-Version': String(version) },
    });
}

test.describe('mobile web: accessibility', () => {
    test.beforeEach(() => {
        requireSignInPreconditions();
    });

    test('five screens have no serious or critical axe findings', async ({ page }) => {
        const { creds } = requireSignInPreconditions();
        const shots = pageShots(page, { allow: ['signed-out-visitor'] });

        await page.emulateMedia({ colorScheme: 'light' });
        await openSignIn(page);
        await expect(identifierInput(page)).toBeVisible();
        await expect(passwordInput(page)).toBeVisible();
        await shots.take('mobile-sign-in', 'phone', 'empty');
        await expectNoSeriousA11yViolations(page, 'sign-in');

        await signInAs(page, creds);
        await page.goto('/');
        await expect(page.getByRole('button', { name: /Account menu|Kontomenü/ })).toBeVisible({ timeout: 30_000 });
        await expect(page.getByRole('progressbar')).toHaveCount(0, { timeout: 30_000 });
        await expectNoSeriousA11yViolations(page, 'home');

        await page.goto('/qa-entries');
        await expect(page.getByTestId('form-list-entries')).toBeVisible({ timeout: 30_000 });
        await expect(page.getByRole('progressbar')).toHaveCount(0, { timeout: 30_000 });
        await expectNoSeriousA11yViolations(page, 'list');

        // `qa-feedback` is web-only; the app answers 404. `/qa-wide` opens as a page sheet, and a second
        // sheet on top of it is a React Native Web modal stack. The add sheet of `/qa-entries` is a form
        // the app shows on a menu page.
        await page.goto('/qa-entries');
        await expect(page.getByTestId('form-list-entries')).toBeVisible({ timeout: 30_000 });
        await page.getByTestId('form-list-add').first().click();
        await expect(page.getByTestId('form-list-sheet')).toBeVisible({ timeout: 15_000 });
        await expect(page.getByRole('dialog')).toBeVisible({ timeout: 15_000 });
        await expect(page.getByRole('progressbar')).toHaveCount(0, { timeout: 30_000 });
        await expectNoSeriousA11yViolations(page, 'form');

        await page.goto('/impressum');
        await expect(page.getByText(/TPF Workbench\s+\S+/).first()).toBeVisible({ timeout: 30_000 });
        await expect(page.getByRole('progressbar')).toHaveCount(0, { timeout: 30_000 });
        await expectNoSeriousA11yViolations(page, 'impressum');
    });

    test('a video page shows its caption and its transcript', async ({ page, request }) => {
        const { creds } = requireSignInPreconditions();
        const shots = pageShots(page, { allow: ['signed-out-visitor'] });
        const made = await createVideoPage(request);
        try {
            await signInAs(page, creds);
            await page.goto(`/${made.keyword}`);
            await expect(page.getByText(CAPTION_TEXT)).toBeVisible({ timeout: 30_000 });
            await shots.take('mobile-video', 'phone', 'caption');
            await page.getByRole('button', { name: /Transcript|Transkript/ }).click();
            await expect(page.getByText(TRANSCRIPT_ONE)).toBeVisible();
            await expect(page.getByText(TRANSCRIPT_TWO)).toBeVisible();
            await shots.take('mobile-video', 'phone', 'transcript-open');
        } finally {
            await deleteVideoPage(request, made.pageId);
        }
    });
});
