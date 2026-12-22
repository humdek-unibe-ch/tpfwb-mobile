/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { accountLanguageToAdopt } from '../../services/accountLanguage.ts';

const ada = (id, locale) => ({ id: 'ada', language: { id, locale } });

test('the language saved on the account is taken over at sign-in', () => {
    assert.deepEqual(accountLanguageToAdopt(ada(1, 'de-CH'), null), { key: 'ada|1', id: 1, locale: 'de-CH' });
});

test('the same answer is not applied twice, so a language picked in the app stays', () => {
    assert.equal(accountLanguageToAdopt(ada(1, 'de-CH'), 'ada|1'), null);
});

test('a language saved elsewhere and another person are taken over', () => {
    assert.equal(accountLanguageToAdopt(ada(2, 'en-GB'), 'ada|1')?.id, 2);
    assert.equal(accountLanguageToAdopt({ ...ada(1, 'de-CH'), id: 'bob' }, 'ada|1')?.key, 'bob|1');
});

test('a guest and an account without a language change nothing', () => {
    assert.equal(accountLanguageToAdopt(null, null), null);
    assert.equal(accountLanguageToAdopt({ id: 'ada' }, null), null);
    assert.equal(accountLanguageToAdopt({ id: 'ada', language: { id: null, locale: null } }, null), null);
});
