/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * P3: register / forgot-password / complete-validation go through authService
 * wrappers (rule 1.4c). Assert URL and body shape stay as the auth styles sent.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { ENDPOINTS } from '@tpfwb/shared';

import { withVisitorLanguage } from '../../services/visitorLanguage.ts';
import { useLanguageStore } from '../../stores/languageStore.ts';

const here = dirname(fileURLToPath(import.meta.url));
const read = (path) => readFileSync(join(here, '../..', path), 'utf8');

test('registerAccount posts page_id + email (+ optional code) to /auth/register', () => {
    const source = read('services/authService.ts');
    const fn = source.slice(source.indexOf('export async function registerAccount'));
    assert.match(fn, /ENDPOINTS\.AUTH\.LOGIN\.replace\('\/login', '\/register'\)/);
    assert.match(fn, /page_id:\s*payload\.pageId/);
    assert.match(fn, /email:\s*payload\.email/);
    assert.match(fn, /\.\.\.\(payload\.code \? \{ code: payload\.code \} : \{\}\)/);
    assert.match(fn, /buildMobileClientHeaders\s*\(/);
    assert.equal(
        ENDPOINTS.AUTH.LOGIN.replace('/login', '/register'),
        '/cms-api/v1/auth/register',
    );
    assert.doesNotMatch(read('components/styles/auth/Register.tsx'), /\baxios\b/);
    assert.match(read('components/styles/auth/Register.tsx'), /registerAccount\(/);
});

test('requestPasswordReset posts email to FORGOT_PASSWORD', () => {
    const source = read('services/authService.ts');
    const fn = source.slice(source.indexOf('export async function requestPasswordReset'));
    assert.match(fn, /ENDPOINTS\.AUTH\.FORGOT_PASSWORD/);
    assert.match(fn, /axios\.post\(`\$\{baseURL\}\$\{ENDPOINTS\.AUTH\.FORGOT_PASSWORD\}`, payload/);
    assert.match(fn, /buildMobileClientHeaders\s*\(/);
    assert.equal(ENDPOINTS.AUTH.FORGOT_PASSWORD, '/cms-api/v1/auth/forgot-password');
    assert.doesNotMatch(read('components/styles/auth/ResetPassword.tsx'), /\baxios\b/);
    assert.match(read('components/styles/auth/ResetPassword.tsx'), /requestPasswordReset\(/);
});

test('completeValidation posts password to USER.COMPLETE_VALIDATION', () => {
    const source = read('services/authService.ts');
    const fn = source.slice(source.indexOf('export async function completeValidation'));
    assert.match(fn, /ENDPOINTS\.USER\.COMPLETE_VALIDATION\(payload\.userId, payload\.token\)/);
    assert.match(fn, /\{\s*password:\s*payload\.password\s*\}/);
    assert.match(fn, /buildMobileClientHeaders\s*\(/);
    assert.equal(
        ENDPOINTS.USER.COMPLETE_VALIDATION(9, 'tok'),
        '/cms-api/v1/validate/9/tok/complete',
    );
    assert.doesNotMatch(read('components/styles/auth/Validate.tsx'), /\baxios\b/);
    assert.match(read('components/styles/auth/Validate.tsx'), /completeValidation\(/);
});

test('login carries language_id', (t) => {
    t.after(() => useLanguageStore.setState({ locale: null, languageId: null }));
    useLanguageStore.setState({ locale: 'de-CH', languageId: 2 });

    assert.deepEqual(withVisitorLanguage(ENDPOINTS.AUTH.LOGIN, undefined), { language_id: 2 });

    const source = read('services/authService.ts');
    const login = source.slice(source.indexOf('export async function login'), source.indexOf('export async function verifyTwoFactor'));
    assert.match(login, /params: withVisitorLanguage\(ENDPOINTS\.AUTH\.LOGIN, undefined\)/);
    for (const name of ['verifyTwoFactor', 'registerAccount', 'requestPasswordReset', 'completeValidation']) {
        const fn = source.slice(source.indexOf(`export async function ${name}`));
        assert.match(fn.slice(0, 1200), /params: withVisitorLanguage\(/, `${name} carries language_id`);
    }
});

test('every visitor request of the API client carries language_id; admin calls and a chosen language do not change', (t) => {
    t.after(() => useLanguageStore.setState({ locale: null, languageId: null }));
    useLanguageStore.setState({ locale: 'de-CH', languageId: 2 });

    assert.deepEqual(withVisitorLanguage('/cms-api/v1/navigation', { preview: 'true' }), { preview: 'true', language_id: 2 });
    assert.deepEqual(withVisitorLanguage('/cms-api/v1/pages/by-keyword/home', { language_id: '3' }), { language_id: '3' });
    assert.equal(withVisitorLanguage('/cms-api/v1/pages/resolve?path=%2F&language_id=3', undefined), undefined);
    assert.deepEqual(withVisitorLanguage('/cms-api/v1/admin/pages', { page: 1 }), { page: 1 });

    useLanguageStore.setState({ locale: 'de-CH', languageId: null });
    assert.equal(withVisitorLanguage('/cms-api/v1/navigation', undefined), undefined, 'no language chosen: the server uses Accept-Language');

    const client = read('services/apiClient.ts');
    const acceptLanguage = client.indexOf("cfg.headers.set('Accept-Language', locale);");
    const language = client.indexOf('cfg.params = withVisitorLanguage(cfg.url, cfg.params');
    assert.ok(acceptLanguage > 0 && language > acceptLanguage, 'the interceptor adds language_id after the Accept-Language line');
});
