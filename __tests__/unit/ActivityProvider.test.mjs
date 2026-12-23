/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Activity session (P10-A6): nothing while untracked, visible time pauses in
 * the background, queued events keep their session, a 2xx settles and a
 * network error keeps the batch.
 *
 * The provider is a React Native wrapper; the session it starts is tested here
 * because `node --test` cannot load `react-native`.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { createActivitySession } from '../../services/activitySession.ts';
import { sendActivity, writeActivityQueue } from '../../services/activityService.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const read = (path) => readFileSync(join(ROOT, path), 'utf8');

const PAGE = { pageId: 4, pageRef: 'page:4@v1', track: true };
const TRACKED = {
    tracked: true,
    kinds: { page_view: true, click: true },
    choice: 'none',
    share: null,
};

function memoryStorage(initial = null) {
    const data = new Map();
    if (initial !== null) {
        data.set('tpfwb.activity.queue', initial);
    }
    return {
        getItem: async (key) => data.get(key) ?? null,
        setItem: async (key, value) => {
            data.set(key, value);
        },
        removeItem: async (key) => {
            data.delete(key);
        },
        snapshot: () => data.get('tpfwb.activity.queue') ?? null,
    };
}

function session(options) {
    let now = options.now ?? 1_700_000_000_000;
    let ids = 0;
    const storage = options.storage ?? memoryStorage();
    const sent = [];
    const tracker = createActivitySession({
        sessionId: options.sessionId,
        now: () => now,
        newId: () => {
            ids += 1;
            return `00000000-0000-4000-8000-${String(ids).padStart(12, '0')}`;
        },
        storage,
        send: options.send ?? (async (events) => {
            sent.push(events);
            return 'settled';
        }),
    });
    return {
        tracker,
        storage,
        sent,
        advance(ms) {
            now += ms;
        },
    };
}

test('queues nothing while untracked', async () => {
    const h = session({ sessionId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' });
    h.tracker.setPolicy({ ...TRACKED, tracked: false });
    await h.tracker.showPage('p', 'route', PAGE);
    h.advance(5000);
    await h.tracker.leavePage('p');
    assert.deepEqual(await h.tracker.pending(), []);
});

test('pauses in background', async () => {
    const h = session({ sessionId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' });
    h.tracker.setPolicy(TRACKED);
    await h.tracker.showPage('p', 'route', PAGE);
    h.advance(3000);
    await h.tracker.setAppActive(false);
    h.advance(2000);
    const pending = await h.tracker.pending();
    assert.equal(pending.length, 1);
    assert.equal(pending[0].kind, 'page_view');
    assert.equal(pending[0].visible_ms, 3000);
    assert.equal(pending[0].session_id, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
});

test('keeps the session of queued events after a restart', async () => {
    const storage = memoryStorage();
    const first = session({
        sessionId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        storage,
    });
    first.tracker.setPolicy(TRACKED);
    await first.tracker.showPage('p', 'route', PAGE);
    first.advance(1000);
    await first.tracker.leavePage('p');

    const second = session({
        sessionId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        storage,
        send: async (events) => {
            second.sent.push(events);
            return 'settled';
        },
    });
    second.tracker.setPolicy(TRACKED);
    await second.tracker.showPage('p', 'route', PAGE);
    second.advance(1000);
    await second.tracker.leavePage('p');
    await second.tracker.flush();

    assert.equal(second.sent.length, 1);
    const sessions = second.sent[0].map((event) => event.session_id);
    assert.ok(sessions.includes('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'));
    assert.ok(sessions.includes('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'));
});

test('settles on 2xx and keeps on a network error', async () => {
    const storage = memoryStorage();
    await writeActivityQueue(storage, [
        {
            client_event_id: '11111111-1111-4111-8111-111111111111',
            session_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
            kind: 'page_view',
            page_id: 4,
            page_ref: 'page:4@v1',
            started_at: new Date(1_700_000_000_000).toISOString(),
            visible_ms: 1000,
        },
    ]);

    const network = session({
        sessionId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        storage,
        send: async () => 'retry',
    });
    await network.tracker.flush();
    assert.notEqual(storage.snapshot(), null);

    const ok = session({
        sessionId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        storage,
        send: async () => 'settled',
    });
    await ok.tracker.flush();
    assert.equal(storage.snapshot(), null);

    assert.equal(
        await sendActivity(
            [
                {
                    client_event_id: '11111111-1111-4111-8111-111111111111',
                    session_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
                    kind: 'page_view',
                    page_id: 4,
                    page_ref: 'page:4@v1',
                    started_at: new Date().toISOString(),
                },
            ],
            {
                post: async () => ({ status: 200 }),
                put: async () => ({}),
            },
        ),
        'settled',
    );
    assert.equal(
        await sendActivity(
            [
                {
                    client_event_id: '11111111-1111-4111-8111-111111111111',
                    session_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
                    kind: 'page_view',
                    page_id: 4,
                    page_ref: 'page:4@v1',
                    started_at: new Date().toISOString(),
                },
            ],
            {
                post: async () => {
                    throw new Error('network');
                },
                put: async () => ({}),
            },
        ),
        'retry',
    );
});

test('ActivityProvider sits after SessionSyncProvider and flushes on background', () => {
    const providers = read('providers/AppProviders.tsx');
    assert.ok(providers.indexOf('<ActivityProvider>') > providers.indexOf('<SessionSyncProvider>'));
    const provider = read('providers/ActivityProvider.tsx');
    assert.match(provider, /ACTIVITY_FLUSH_MS/);
    assert.match(provider, /session\.flush/);
    assert.match(read('components/renderer/CmsPageScreen.tsx'), /showPage/);
});

test('a page that loads under a sheet changes nothing', async () => {
    const h = session({ sessionId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' });
    h.tracker.setPolicy(TRACKED);
    const B = { pageId: 8, pageRef: 'page:8@v1', track: true };
    const HOME = { pageId: 1, pageRef: 'page:1@v1', track: false };
    await h.tracker.showPage('b', 'sheet', B);
    h.advance(275);
    await h.tracker.showPage('home', 'route', HOME);
    h.advance(5000);
    await h.tracker.queueClick(304);
    h.advance(1000);
    await h.tracker.leavePage('b');
    const pending = await h.tracker.pending();
    assert.equal(pending.length, 2);
    const click = pending.find((event) => event.kind === 'click');
    const view = pending.find((event) => event.kind === 'page_view');
    assert.equal(click?.page_id, B.pageId);
    assert.equal(click?.section_id, 304);
    assert.equal(view?.page_id, B.pageId);
    assert.equal(view?.visible_ms, 6275);
});

test('a late leave does not erase the next page', async () => {
    const data = new Map();
    const storage = {
        getItem: async (key) => data.get(key) ?? null,
        setItem: async (key, value) => {
            await new Promise((resolve) => {
                setTimeout(resolve, 10);
            });
            data.set(key, value);
        },
        removeItem: async (key) => {
            data.delete(key);
        },
    };
    const h = session({ sessionId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', storage });
    h.tracker.setPolicy(TRACKED);
    const A = { pageId: 2, pageRef: 'page:2@v1', track: true };
    const B = { pageId: 9, pageRef: 'page:9@v1', track: true };
    await h.tracker.showPage('a', 'route', A);
    const leaving = h.tracker.leavePage('a');
    const showing = h.tracker.showPage('b', 'sheet', B);
    await h.tracker.queueClick(1);
    await leaving;
    await showing;
    const pending = await h.tracker.pending();
    const click = pending.find((event) => event.kind === 'click');
    assert.equal(click?.page_id, B.pageId);
});

test('an event queued during a send is kept', async () => {
    const stored = {
        client_event_id: '11111111-1111-4111-8111-111111111111',
        session_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        kind: 'page_view',
        page_id: 4,
        page_ref: 'page:4@v1',
        started_at: new Date(1_700_000_000_000).toISOString(),
        visible_ms: 1000,
    };
    let release;
    const waiting = new Promise((resolve) => {
        release = resolve;
    });
    const h = session({
        sessionId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        storage: memoryStorage(JSON.stringify([stored])),
        send: async () => {
            await waiting;
            return 'settled';
        },
    });
    h.tracker.setPolicy(TRACKED);
    await h.tracker.showPage('p', 'route', PAGE);
    const flushing = h.tracker.flush();
    await h.tracker.queueClick(2);
    release();
    await flushing;
    const pending = await h.tracker.pending();
    assert.equal(pending.length, 1);
    assert.equal(pending[0].kind, 'click');
    assert.equal(pending[0].section_id, 2);
});

