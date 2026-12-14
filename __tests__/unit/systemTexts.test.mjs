/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * System texts on mobile (task `2026-12-04-text-store`, P6 step 4): the generated English shows until the server's
 * answer arrives, then the server's text; a `texts` sync tag reads them again.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { QueryClient } from '@tanstack/query-core';

import { applySyncTags } from '../../services/syncApply.ts';
import {
    SYSTEM_TEXTS_ROOT,
    currentSystemText,
    setCurrentSystemTexts,
    systemTextOf,
    systemTextsQueryKey,
    systemTextsQueryOptions,
} from '../../services/systemTexts.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const source = (path) => readFileSync(join(root, path), 'utf8');

const GERMAN = { language_id: 2, texts: { 'mobile.form_list.retry': 'Erneut versuchen' } };

test('default first, server text after, texts tag refetches', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const calls = [];
    const fetcher = async (languageId) => {
        calls.push(languageId);
        return GERMAN;
    };
    const options = systemTextsQueryOptions(2, 'https://cms.test', 'de-CH', fetcher);

    assert.deepEqual(options.queryKey.slice(0, 3), ['system-texts', 'mobile', 2]);
    assert.equal(options.staleTime, Infinity);

    const before = client.getQueryData(options.queryKey);
    assert.equal(systemTextOf(before?.texts)('mobile.form_list.retry'), 'Try again');

    await client.fetchQuery(options);
    const after = client.getQueryData(options.queryKey);
    assert.equal(systemTextOf(after?.texts)('mobile.form_list.retry'), 'Erneut versuchen');
    assert.deepEqual(calls, [2]);

    // A key the server did not send keeps the generated English, with its placeholder filled.
    assert.equal(systemTextOf(after?.texts)('mobile.form_list.history_user_fallback', { id: 7 }), 'user 7');

    assert.equal(client.getQueryState(options.queryKey)?.isInvalidated, false);
    applySyncTags(['texts'], client, { userDataKey: null });
    assert.equal(client.getQueryState(options.queryKey)?.isInvalidated, true);
});

test('another tag leaves the system texts alone', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const options = systemTextsQueryOptions(null, 'https://cms.test', 'en-GB', async () => GERMAN);
    await client.fetchQuery(options);
    applySyncTags(['navigation', 'page:4'], client, { userDataKey: null });
    assert.equal(client.getQueryState(options.queryKey)?.isInvalidated, false);
});

test('the key names server and locale, so a persisted answer never serves another server or language', () => {
    assert.deepEqual(systemTextsQueryKey(null, 'https://a.test', 'de-CH'), [SYSTEM_TEXTS_ROOT, 'mobile', null, 'https://a.test', 'de-CH']);
    assert.notDeepEqual(systemTextsQueryKey(2, 'https://a.test', 'de-CH'), systemTextsQueryKey(2, 'https://b.test', 'de-CH'));
    assert.notDeepEqual(systemTextsQueryKey(null, 'https://a.test', 'de-CH'), systemTextsQueryKey(null, 'https://a.test', 'en-GB'));
});

test('the request goes to GET /texts/mobile with language_id; the provider wraps the app inside the query provider', () => {
    const service = source('services/systemTextsService.ts');
    assert.match(service, /client\.get<ISystemTextsApiResponse>\(ENDPOINTS\.TEXTS\('mobile'\)/);
    assert.match(service, /language_id: languageId/);

    const providers = source('providers/AppProviders.tsx');
    const query = providers.indexOf('<QueryProvider>');
    const texts = providers.indexOf('<SystemTextsProvider>');
    assert.ok(query > 0 && texts > query, 'SystemTextsProvider sits inside QueryProvider');
    assert.match(source('providers/SystemTextsProvider.tsx'), /export function useSystemText\(\): TSystemText/);
});

test('a mobile plugin reads its text by full key through host.text; unknown keys return the key', () => {
    const key = 'tpfwb-pl-survey_js.mobile.not_displayed';
    setCurrentSystemTexts(null);
    assert.equal(currentSystemText(key), key);
    assert.equal(currentSystemText('mobile.form_list.retry'), 'Try again');

    setCurrentSystemTexts({ [key]: 'Die Umfrage kann nicht angezeigt werden.', 'x.mobile.upload': '{{name}} fehlgeschlagen' });
    assert.equal(currentSystemText(key), 'Die Umfrage kann nicht angezeigt werden.');
    assert.equal(currentSystemText('x.mobile.upload', { name: 'a.png' }), 'a.png fehlgeschlagen');
    setCurrentSystemTexts(null);

    assert.match(source('services/pluginHostServices.ts'), /text: currentSystemText,/);
    assert.match(source('providers/SystemTextsProvider.tsx'), /setCurrentSystemTexts\(texts\);/);
    assert.match(source('components/renderer/PluginStyleHost.tsx'), /useSystemText\(\);/);
});
