/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Pure auth request bodies (D313): two-factor uses a challenge, validation and
 * reset use a token. No React Native, so `node --test` covers them.
 */
import type { IResetPasswordRequest, ITwoFactorVerifyRequest } from '@tpfwb/shared';

/** The challenge of a login answer that requires two-factor; null otherwise. */
export function loginChallenge(data: unknown): string | null {
    if (typeof data !== 'object' || data === null) {
        return null;
    }
    const raw = data as { requires_2fa?: unknown; challenge?: unknown };
    if (raw.requires_2fa !== true || typeof raw.challenge !== 'string' || raw.challenge === '') {
        return null;
    }
    return raw.challenge;
}

/** Body of `POST /auth/two-factor-verify`. */
export function twoFactorVerifyBody(challenge: string, code: string): ITwoFactorVerifyRequest {
    return { challenge, code };
}

/** Body of `POST /auth/reset-password`. */
export function resetPasswordBody(token: string, password: string): IResetPasswordRequest {
    return { token, password };
}
