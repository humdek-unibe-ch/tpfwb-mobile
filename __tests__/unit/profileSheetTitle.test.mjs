/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Profile sheet title (F725, F4-P4-A1, F4-P4-A2). The helper is a pure
 * function; the modal source names the callback and holds no page reader.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { profileSheetTitle } from '../../components/shell/profileSheetTitle.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const read = (path) => readFileSync(join(ROOT, path), 'utf8');

test('the title of the profile sheet', () => {
    assert.equal(profileSheetTitle({ title: ' Profil ' }), 'Profil');
    assert.equal(
        profileSheetTitle({
            title: null,
            sections: [
                {
                    style_name: 'container',
                    children: [
                        {
                            style_name: 'profile',
                            profile_title: { content: '<p>Mein Konto</p>' },
                        },
                    ],
                },
            ],
        }),
        'Mein Konto',
    );
    assert.equal(profileSheetTitle({ title: null, sections: [] }), null);
    assert.equal(profileSheetTitle(null), null);
});

test('the modal reads no page itself', () => {
    const modal = read('components/shell/ProfileModal.tsx');
    assert.match(modal, /onTitle=\{setTitle\}/);
    assert.doesNotMatch(modal, /usePageContent/);
});
