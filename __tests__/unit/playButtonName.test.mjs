/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
import test from 'node:test';
import assert from 'node:assert/strict';

import { playButtonName } from '../../components/styles/media/playButtonName.ts';

test('the name says what the button does, then what it plays', () => {
    assert.equal(playButtonName('Play', 'Welcome talk'), 'Play: Welcome talk');
    assert.equal(playButtonName('Pause', 'Welcome talk'), 'Pause: Welcome talk');
    assert.equal(playButtonName('Play', ''), 'Play');
    assert.equal(playButtonName('Play', null), 'Play');
});
