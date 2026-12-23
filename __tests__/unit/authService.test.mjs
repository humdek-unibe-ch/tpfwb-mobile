/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Two-factor, validation and reset bodies use only challenge and token (D313).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { loginChallenge, resetPasswordBody, twoFactorVerifyBody } from '../../services/authRequests.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const read = (path) => readFileSync(join(ROOT, path), 'utf8');

test('two-factor with challenge', () => {
    const challenge = 'chal-qa-1';
    assert.equal(loginChallenge({ requires_2fa: true, challenge }), challenge);
    assert.equal(loginChallenge({ requires_2fa: true, id_users: 7 }), null);
    assert.deepEqual(twoFactorVerifyBody(challenge, '123456'), { challenge, code: '123456' });
    assert.deepEqual(resetPasswordBody('tok', 'Secret1!'), { token: 'tok', password: 'Secret1!' });

    const auth = read('services/authService.ts');
    assert.match(auth, /loginChallenge/);
    assert.match(auth, /kind: '2fa', challenge/);
    assert.match(auth, /COMPLETE_VALIDATION\(payload\.token\)/);
    assert.doesNotMatch(auth, /id_users/);
    assert.match(read('components/styles/auth/Login.tsx'), /challenge: res\.challenge/);
    assert.match(read('components/styles/auth/TwoFactorAuth.tsx'), /challenge: params\.challenge/);
    assert.match(read('components/styles/auth/Validate.tsx'), /completeValidation\(\{\s*token: params\.token/);
    assert.match(read('components/styles/auth/ResetPassword.tsx'), /completePasswordReset\(\{ token, password \}\)/);
});
