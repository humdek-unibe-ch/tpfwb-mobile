/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Mobile consumes shared `parseFormRecordPrefill` + flatten helper — keep a
 * thin regression that the package export is wired for Metro/node tests.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import {
    flattenFormRecordPrefillValues,
    parseFormRecordPrefill,
} from '@tpfwb/shared';

test('shared parseFormRecordPrefill returns empty create state when section_data is missing', () => {
    assert.deepEqual(parseFormRecordPrefill({}), { recordId: null, values: {} });
});

test('shared parseFormRecordPrefill + flatten matches mobile form hydration', () => {
    const result = parseFormRecordPrefill({
        section_data: [
            { record_id: '3f2b8c1e-9d4a-4b7e-8f21-0c6d5a4e3b19', id_languages: 1, name: 'Ada', role: 'Lead' },
        ],
        children: [{ name: { content: 'name' } }],
    });
    assert.equal(result.recordId, '3f2b8c1e-9d4a-4b7e-8f21-0c6d5a4e3b19');
    assert.deepEqual(flattenFormRecordPrefillValues(result.values), {
        name: 'Ada',
        role: 'Lead',
    });
});

test('shared flatten prefers a public-language value for translatable fields', () => {
    const result = parseFormRecordPrefill({
        section_data: [
            { record_id: '4a3c9d2e-0e5b-4c8f-9a32-1d7e6b5f4c20', id_languages: 1, bio: 'seed' },
            { record_id: '4a3c9d2e-0e5b-4c8f-9a32-1d7e6b5f4c20', id_languages: 2, bio: 'Hallo' },
        ],
        children: [{ name: { content: 'bio' }, translatable: { content: '1' } }],
    });
    assert.equal(result.recordId, '4a3c9d2e-0e5b-4c8f-9a32-1d7e6b5f4c20');
    assert.equal(flattenFormRecordPrefillValues(result.values, 2).bio, 'Hallo');
});
