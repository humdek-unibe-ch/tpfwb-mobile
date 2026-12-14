/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * The live-notice stream works on the QA stack with the mobile web origin: after `qa.user` signs in the app
 * opens a credentialed `EventSource` to the stack's Mercure hub, the browser accepts the hub's answer (no CORS
 * error: the hub lists the origin instead of `*`, `docker-compose.test.yml` of the backend), and a change the
 * backend publishes arrives as a notice in the page.
 *
 * The change is a record `qa.user` saves into the seeded QA feedback form with a run-unique value (the
 * stack's backend publishes for real, `TPFWB_E2E_REAL_HUB`). The test declares no allowance for the stream:
 * a console error about it fails the test, which is how a broken hub shows.
 *
 * Run: `npm run test:dev -- e2e/web/live-notice.spec.ts` with the QA stack up (`docs/developer/web-e2e.md`).
 */
import type { APIRequestContext } from '@playwright/test';

import { backendUrl, requireSignInPreconditions } from './utils/stack';
import { expect, pageShots, test } from './utils/shots';
import { signInAs } from './utils/signIn';

interface IQaLive {
    streams: { url: string; withCredentials: boolean; opened: boolean; errors: number }[];
    notices: { type: string; data: string }[];
}

interface ISection {
    id: number;
    style_name?: string;
    children?: ISection[];
}

/** The first section whose style name starts with `form-` (the QA feedback form is a `form-log`). */
function findForm(sections: ISection[] | undefined): ISection | null {
    for (const section of sections ?? []) {
        if (section.style_name?.startsWith('form-')) return section;
        const inner = findForm(section.children);
        if (inner) return inner;
    }
    return null;
}

/** Save a record of the signed-in person into the QA feedback form, as the app's own session would. */
async function saveFeedbackRecord(request: APIRequestContext, email: string, password: string, value: string): Promise<void> {
    const api = `${backendUrl()}/cms-api/v1`;
    const login = await request.post(`${api}/auth/login`, { data: { email, password } });
    expect(login.status(), 'qa.user signs in against the backend').toBe(200);
    const token = ((await login.json()) as { data: { access_token: string } }).data.access_token;
    const headers = { Authorization: `Bearer ${token}` };
    const page = await request.get(`${api}/pages/by-keyword/qa-feedback`, { headers });
    expect(page.status(), 'qa.user reads the seeded qa-feedback page').toBe(200);
    const { page: feedback } = ((await page.json()) as { data: { page: { id: number; sections: ISection[] } } }).data;
    const form = findForm(feedback.sections);
    expect(form, 'the qa-feedback page has a form').not.toBeNull();
    const saved = await request.post(`${api}/forms/submit`, {
        headers,
        data: { page_id: feedback.id, section_id: form?.id, form_data: { qa_message: value } },
    });
    expect(saved.status(), `the record is saved: ${await saved.text()}`).toBe(200);
}

test.describe('mobile web: live notices', () => {
    test.beforeEach(() => {
        requireSignInPreconditions();
    });

    test('the credentialed stream opens on the QA hub and a published change arrives', async ({ page }) => {
        const { creds } = requireSignInPreconditions();
        // No stream allowance: a CORS or network error of the hub fails the test (the rule of pageShots).
        const shots = pageShots(page, { allow: ['signed-out-visitor'] });

        // Record what the app's own streams do; the app's code is not touched.
        await page.addInitScript(() => {
            const live: IQaLive = { streams: [], notices: [] };
            (window as unknown as { __qaLive: IQaLive }).__qaLive = live;
            const Native = window.EventSource;
            // A wrapper in place of the constructor: it returns the real EventSource, with `open`, `error` and
            // every other event the app listens for recorded on the way.
            const Spy = function Spy(url: string | URL, init?: EventSourceInit): EventSource {
                const source = new Native(url, init);
                const entry = { url: String(url), withCredentials: Boolean(init?.withCredentials), opened: false, errors: 0 };
                live.streams.push(entry);
                const add = source.addEventListener.bind(source) as (
                    type: string,
                    listener: EventListenerOrEventListenerObject,
                    options?: boolean | AddEventListenerOptions,
                ) => void;
                add('open', () => {
                    entry.opened = true;
                });
                add('error', () => {
                    entry.errors += 1;
                });
                (source as unknown as { addEventListener: typeof add }).addEventListener = (type, listener, options) => {
                    if (type === 'open' || type === 'error' || typeof listener !== 'function') {
                        add(type, listener, options);
                        return;
                    }
                    add(
                        type,
                        (event: Event) => {
                            live.notices.push({ type, data: String((event as MessageEvent).data) });
                            listener.call(source, event);
                        },
                        options,
                    );
                };
                return source;
            };
            Spy.prototype = Native.prototype;
            window.EventSource = Spy as unknown as typeof EventSource;
        });
        const live = () => page.evaluate(() => (window as unknown as { __qaLive: IQaLive }).__qaLive);

        await signInAs(page, creds);

        await expect
            .poll(async () => (await live()).streams.some((stream) => stream.opened), {
                message: 'the app opens its live-notice stream and the hub accepts it',
                timeout: 30_000,
            })
            .toBe(true);
        const opened = (await live()).streams.find((stream) => stream.opened);
        expect(opened?.url, 'the stream is the hub of the stack').toContain('/.well-known/mercure');
        expect(opened?.withCredentials, 'the web build subscribes with the hub cookie').toBe(true);
        expect(opened?.errors, 'the browser reported no stream error').toBe(0);

        const before = (await live()).notices.length;
        await saveFeedbackRecord(page.request, creds.email, creds.password, `qa-live-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
        await expect
            .poll(async () => (await live()).notices.length, {
                message: 'a notice for the saved record arrives in the page',
                timeout: 20_000,
            })
            .toBeGreaterThan(before);
        const notice = (await live()).notices[before];
        test.info().annotations.push({ type: 'notice', description: `${notice.type}: ${notice.data}` });
        expect(notice.type).toBe('changed');
        expect(JSON.parse(notice.data), 'the notice names what changed').toMatchObject({ tags: expect.any(Array) });
        await shots.take('mobile-live-notice', 'phone', 'after-notice');
    });
});
