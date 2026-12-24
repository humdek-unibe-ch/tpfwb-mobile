/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
import test from 'node:test';
import assert from 'node:assert/strict';

import { firstAudioSource } from '../../components/styles/media/audioSource.ts';

test('reads the JSON text the page payload carries, with the key the help names', () => {
    assert.equal(firstAudioSource('[{"source":"/cms-api/v1/assets/x","type":"audio/wav"}]'), '/cms-api/v1/assets/x');
    assert.equal(firstAudioSource('[{"src":"/a.mp3"}]'), '/a.mp3');
    assert.equal(firstAudioSource([{ source: '/a.mp3' }, { source: '/b.ogg' }]), '/a.mp3');
});

test('has no source for an empty or broken field', () => {
    for (const content of [undefined, null, '', '[]', 'no json', '{}', '[null]', '[{"source":5}]']) {
        assert.equal(firstAudioSource(content), undefined);
    }
});
