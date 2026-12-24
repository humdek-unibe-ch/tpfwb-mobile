/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
import test from 'node:test';
import assert from 'node:assert/strict';

import { captionOfPlayer, fetchCaptions } from '../../services/captions.ts';

test('shows the cue of the second', () => {
    const cues = [{ start: 0, end: 2, text: 'Hello there' }];
    const player = { currentTime: 1 };
    assert.equal(captionOfPlayer(cues, player), 'Hello there');
    player.currentTime = 3;
    assert.equal(captionOfPlayer(cues, player), '');
});

test('a failed download gives no cues', async () => {
    const original = globalThis.fetch;
    globalThis.fetch = async () => ({ ok: false, status: 404, text: async () => '' });
    try {
        assert.deepEqual(await fetchCaptions('https://example.test/missing.vtt', {}), []);
    } finally {
        globalThis.fetch = original;
    }
});
