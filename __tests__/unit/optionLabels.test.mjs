/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { resolveOptions } from '@tpfwb/shared';

/**
 * The server fills `label` into every item of an option catalogue when it renders a page (the text of the option in
 * the visitor's language). The controls draw that label; an item without one shows its code.
 */
const CATALOG = [
    { value: 'release', label: 'Freigabe' },
    { value: 'notice', label: 'Hinweis', disabled: true },
    { value: 'feature' },
];

const EXPECTED = [
    { value: 'release', label: 'Freigabe' },
    { value: 'notice', label: 'Hinweis', disabled: true },
    { value: 'feature', label: 'feature' },
];

test('the shared resolver draws the label the server filled into each option, else the code', () => {
    assert.deepEqual(resolveOptions(CATALOG), EXPECTED);
});

test('a catalogue sent as a JSON string resolves the same way', () => {
    assert.deepEqual(resolveOptions(JSON.stringify(CATALOG)), EXPECTED);
});

test('a missing or empty catalogue has no options', () => {
    assert.deepEqual(resolveOptions(undefined), []);
    assert.deepEqual(resolveOptions(''), []);
    assert.deepEqual(resolveOptions([]), []);
});

/** The renderer of each option style, the catalogue field(s) it reads and the shared resolver it draws through. */
const RENDERERS = [
    { file: 'Select.tsx', fields: ['options', 'combobox_options'] },
    { file: 'Radio.tsx', fields: ['items', 'radio_options'] },
    { file: 'SegmentedControl.tsx', fields: ['segmented_control_data'] },
];

test('all mobile option renderers draw the catalogue through the shared resolver, with no label table of their own', () => {
    for (const { file, fields } of RENDERERS) {
        const source = readFileSync(
            new URL(`../../components/styles/forms/${file}`, import.meta.url),
            'utf8',
        );
        assert.match(source, /resolveOptions/, `${file} uses the shared resolver`);
        assert.match(source, /@tpfwb\/shared/, `${file} imports it from @tpfwb/shared`);
        assert.doesNotMatch(source, /function resolveOptions/, `${file} has no local copy`);
        assert.doesNotMatch(source, /option_labels/, `${file} reads no separate label table`);
        for (const field of fields) {
            assert.match(source, new RegExp(`readField\\(section, '${field}'\\)`), `${file} reads ${field}`);
        }
    }
});