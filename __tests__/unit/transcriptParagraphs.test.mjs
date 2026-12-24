/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
import test from 'node:test';
import assert from 'node:assert/strict';

import { transcriptParagraphs } from '../../components/styles/media/transcriptParagraphs.ts';

test('keeps the paragraphs', () => {
    assert.deepEqual(
        transcriptParagraphs('<p>One</p><p><strong>Two</strong> &amp; three</p>'),
        [[{ text: 'One' }], [{ text: 'Two', bold: true }, { text: ' & three' }]],
    );
});

test('an empty transcript has none', () => {
    assert.deepEqual(transcriptParagraphs(null), []);
    assert.deepEqual(transcriptParagraphs(''), []);
    assert.deepEqual(transcriptParagraphs('<p></p>'), []);
});
