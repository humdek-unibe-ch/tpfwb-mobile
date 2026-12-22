/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Guest language matching (F617, P6-A3), covered by `npm test`.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { matchLanguage } from '../../services/matchLanguage.ts';

const LANGUAGES = [
    { id: 2, locale: 'en-GB', language: 'English (GB)' },
    { id: 1, locale: 'de-CH', language: 'Deutsch (Schweiz)', isDefault: true },
];

test('de-CH with languages en-GB and de-CH matches de-CH', () => {
    assert.equal(matchLanguage('de-CH', LANGUAGES)?.locale, 'de-CH');
    assert.equal(matchLanguage('de-CH', LANGUAGES)?.id, 1);
});

test('de-DE matches de-CH by base', () => {
    assert.equal(matchLanguage('de-DE', LANGUAGES)?.locale, 'de-CH');
});

test('fr-FR falls back to the isDefault language', () => {
    assert.equal(matchLanguage('fr-FR', LANGUAGES)?.locale, 'de-CH');
    assert.equal(matchLanguage('fr-FR', LANGUAGES)?.id, 1);
});

test('an empty list returns null', () => {
    assert.equal(matchLanguage('de-CH', []), null);
});
