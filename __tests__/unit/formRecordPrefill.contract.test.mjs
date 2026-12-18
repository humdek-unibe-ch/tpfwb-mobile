/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Mobile FormUserInput must consume shared form-record prefill (same fixture
 * shape as frontend FormStyle / shared unit tests).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
    flattenFormRecordPrefillValues,
    parseFormRecordPrefill,
} from '@tpfwb/shared';

const here = dirname(fileURLToPath(import.meta.url));
const formSource = readFileSync(
    join(here, '../../components/styles/forms/FormUserInput/FormUserInput.tsx'),
    'utf8',
);

const FIXTURE = {
    section_data: [
        {
            record_id: '3f2b8c1e-9d4a-4b7e-8f21-0c6d5a4e3b19',
            id_users: 3,
            user_name: 'qa.user',
            id_languages: 1,
            title: 'Hello',
            notes: 'plain',
            nested: { ignored: true },
        },
    ],
    children: [
        { name: { content: 'title' }, translatable: { content: '0' } },
        { name: { content: 'notes' }, translatable: { content: '0' } },
    ],
};

test('shared parseFormRecordPrefill returns the canonical fixture result', () => {
    const prefill = parseFormRecordPrefill(FIXTURE);
    assert.deepEqual(prefill, {
        recordId: '3f2b8c1e-9d4a-4b7e-8f21-0c6d5a4e3b19',
        values: { title: 'Hello', notes: 'plain' },
    });
    assert.deepEqual(flattenFormRecordPrefillValues(prefill.values), {
        title: 'Hello',
        notes: 'plain',
    });
});

test('FormUserInput imports parseFormRecordPrefill from @tpfwb/shared', () => {
    assert.match(formSource, /parseFormRecordPrefill/);
    assert.match(formSource, /@tpfwb\/shared/);
    assert.doesNotMatch(formSource, /sectionDataArray\s*=\s*style\.section_data/);
});

test('FormUserInput hands the plain values of a list to the parser as a row without a language', () => {
    assert.doesNotMatch(formSource, /LANGUAGE_INDEPENDENT/);
    assert.match(formSource, /id_languages: null/);
    assert.doesNotMatch(formSource, /languageId \?\? 1\b/);

    // A row without a language holds the cells that have no language, translatable or not.
    const prefill = parseFormRecordPrefill({
        section_data: [{ record_id: '4a3c9d2e-0e5b-4c8f-9a32-1d7e6b5f4c20', id_languages: null, title: 'Hallo', notes: 'plain' }],
        children: [
            { name: { content: 'title' }, translatable: { content: '1' } },
            { name: { content: 'notes' }, translatable: { content: '0' } },
        ],
    });
    assert.deepEqual(prefill, { recordId: '4a3c9d2e-0e5b-4c8f-9a32-1d7e6b5f4c20', values: { title: 'Hallo', notes: 'plain' } });
});
