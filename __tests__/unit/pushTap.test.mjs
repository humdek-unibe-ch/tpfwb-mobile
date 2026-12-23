/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * A tapped push opens `data.url?prompt=<job>` and reports opened (P10-A3).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { handlePushOpened, pushTapTarget } from '../../native/pushTap.ts';
import { clearPagePrompt, pagePrompt, resetPagePrompt, setPagePrompt } from '../../services/pagePrompt.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const read = (path) => readFileSync(join(ROOT, path), 'utf8');

const JOB = '3f2b8c1e-9d4a-4b7e-8f21-0c6d5a4e3b19';

test('tap opens with prompt and reports', async () => {
    const opened = [];
    const reported = [];
    const message = { data: { url: '/diary', job: JOB } };

    assert.equal(pushTapTarget(message.data), `/diary?prompt=${JOB}`);

    await handlePushOpened(message, {
        openUrl: (url) => {
            opened.push(url);
        },
        reportOpened: async (job) => {
            reported.push(job);
        },
    });

    assert.deepEqual(opened, [`/diary?prompt=${JOB}`]);
    assert.deepEqual(reported, [JOB]);
});

test('a prompt that is not a public id is not added', () => {
    assert.equal(pushTapTarget({ url: '/diary', job: 'not-a-uuid' }), '/diary');
});

test('pagePrompt answers the current prompt when it is a public id', () => {
    resetPagePrompt();
    assert.equal(pagePrompt(), null);
    setPagePrompt('p', 'route', JOB);
    assert.equal(pagePrompt(), JOB);
    setPagePrompt('p', 'route', '12');
    assert.equal(pagePrompt(), null);
    resetPagePrompt();
});

test('the prompt of a sheet survives the page under it', () => {
    resetPagePrompt();
    setPagePrompt('b', 'sheet', JOB);
    setPagePrompt('home', 'route', null);
    assert.equal(pagePrompt(), JOB);
    clearPagePrompt('b');
    assert.equal(pagePrompt(), null);
});


test('NativeBootstrap wires Firebase taps and the host reads pagePrompt', () => {
    const bootstrap = read('providers/NativeBootstrap.tsx');
    assert.match(bootstrap, /handlePushOpened/);
    assert.match(bootstrap, /openDeepLink/);
    assert.match(bootstrap, /reportNotificationOpened/);
    assert.match(read('services/pluginHostServices.ts'), /pagePrompt,/);
    assert.match(read('services/authService.ts'), /device_token/);
    assert.match(read('services/sessionService.ts'), /removeDevice/);
});
