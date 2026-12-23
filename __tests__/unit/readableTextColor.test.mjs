/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * A button with its own fill colour picks a label that can be read on it (F779).
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { readableTextColor } from '../../components/ui/readableTextColor.ts';

test('a light fill gets a dark label and a dark fill gets a white label', () => {
    assert.equal(readableTextColor('#4dabf7'), '#0b1622');
    assert.equal(readableTextColor('#228be6'), '#ffffff');
    assert.equal(readableTextColor('#212529'), '#ffffff');
    assert.equal(readableTextColor('#fff'), '#0b1622');
    assert.equal(readableTextColor('#FFFFFF'), '#0b1622');
    assert.equal(readableTextColor('not-a-colour'), '#ffffff');
});
