/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * One error contract (task `2026-12-04-text-store`, F536): an answer names a code in `error` (never shown) and the
 * text in `message`; field errors are `data.errors[{ field, rule, message }]`. The auth screens show the server's
 * `message` and each field error next to its input, never Axios' "Request failed with status code ...".
 *
 * `authService.ts` imports `react-native` (secure store), which Node cannot load, so the answers go through the
 * functions `login()` and `registerAccount()` map their errors with, and the sources are checked to use them.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { apiErrorText, apiFieldErrors, authFailure } from '../../services/authFailure.ts';

const here = dirname(fileURLToPath(import.meta.url));
const read = (path) => readFileSync(join(here, '../..', path), 'utf8');

/** An Axios error as the HTTP client throws it for a refused request. */
function axiosError(status, data) {
    return Object.assign(new Error(`Request failed with status code ${status}`), {
        isAxiosError: true,
        response: { status, headers: {}, data },
    });
}

const WRONG_PASSWORD = axiosError(401, { status: 401, error: 'invalid_credentials', message: 'Ungültige Anmeldedaten' });
const EMPTY_FORM = axiosError(400, {
    status: 400,
    error: 'form_invalid',
    message: 'Bitte die markierten Felder prüfen.',
    data: { errors: [{ field: 'email', key: 'email', rule: 'required', message: 'Pflichtfeld' }] },
});

test('server message: a refused sign-in shows the server text, not the code', () => {
    const result = authFailure(WRONG_PASSWORD);
    assert.deepEqual(result, { kind: 'error', message: 'Ungültige Anmeldedaten', fieldErrors: {} });
    assert.equal(apiErrorText(WRONG_PASSWORD, 'fallback'), 'Ungültige Anmeldedaten');
});

test('field errors: a refused register form names the message of each field', () => {
    const result = authFailure(EMPTY_FORM);
    assert.equal(result.kind, 'error');
    assert.equal(result.message, 'Bitte die markierten Felder prüfen.');
    assert.deepEqual(result.fieldErrors, { email: 'Pflichtfeld' });
    assert.deepEqual(apiFieldErrors(EMPTY_FORM), { email: 'Pflichtfeld' });
});

test('never the Axios text: no answer text falls back to the caller, not to "Request failed with status code"', () => {
    for (const error of [
        axiosError(500, {}),
        axiosError(400, { error: 'request_invalid', message: '' }),
        axiosError(401, null),
        new Error('Network Error'),
    ]) {
        const result = authFailure(error);
        assert.equal(result.kind, 'error');
        assert.equal(result.message, '');
        assert.equal(apiErrorText(error, 'Anmeldung fehlgeschlagen'), 'Anmeldung fehlgeschlagen');
    }
    for (const error of [WRONG_PASSWORD, EMPTY_FORM]) {
        const result = authFailure(error);
        assert.doesNotMatch(result.message, /Request failed with status code/);
        for (const text of Object.values(result.fieldErrors)) {
            assert.doesNotMatch(text, /Request failed with status code/);
        }
    }
});

test('a field error without a field or text is skipped; the first text of a field wins', () => {
    const error = axiosError(400, {
        error: 'form_invalid',
        message: 'x',
        data: { errors: [{ rule: 'required', message: 'no field' }, { field: 'code', message: '' }, { field: 'email', message: 'erste' }, { field: 'email', message: 'zweite' }] },
    });
    assert.deepEqual(apiFieldErrors(error), { email: 'erste' });
});

test('login() and registerAccount() map refusals through authFailure; screens show message and field errors', () => {
    const service = read('services/authService.ts');
    const login = service.slice(service.indexOf('export async function login'), service.indexOf('export async function verifyTwoFactor'));
    const register = service.slice(service.indexOf('export async function registerAccount'), service.indexOf('export async function requestPasswordReset'));
    assert.match(login, /return authFailure\(e\);/);
    assert.match(register, /return authFailure\(e\);/);
    assert.match(register, /Promise<TRegisterResult>/);
    assert.doesNotMatch(service, /resp\.data\.error/, 'the code in `error` is never shown');

    for (const path of ['components/styles/auth/Login.tsx', 'components/styles/auth/Register.tsx']) {
        const screen = read(path);
        assert.match(screen, /setFieldErrors\(res\.fieldErrors\)/, path);
        assert.match(screen, /fieldError\('email'\)/, path);
        assert.match(screen, /res\.message \|\| alertFail/, path);
        assert.doesNotMatch(screen, /\(e as Error\)\.message/, path);
    }
    for (const path of ['components/styles/auth/ResetPassword.tsx', 'components/styles/auth/Validate.tsx']) {
        const screen = read(path);
        assert.match(screen, /apiErrorText\(e, /, path);
        assert.doesNotMatch(screen, /\(e as Error\)\.message/, path);
    }
});
