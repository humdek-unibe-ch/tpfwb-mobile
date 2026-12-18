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
    await h.tracker.showPage(PAGE);
    h.advance(5000);
    await h.tracker.leavePage();
    assert.deepEqual(await h.tracker.pending(), []);
});

test('pauses in background', async () => {
    const h = session({ sessionId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' });
    h.tracker.setPolicy(TRACKED);
    await h.tracker.showPage(PAGE);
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
    await first.tracker.showPage(PAGE);
    first.advance(1000);
    await first.tracker.leavePage();

    const second = session({
        sessionId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        storage,
        send: async (events) => {
            second.sent.push(events);
            return 'settled';
        },
    });
    second.tracker.setPolicy(TRACKED);
    await second.tracker.showPage(PAGE);
    second.advance(1000);
    await second.tracker.leavePage();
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
