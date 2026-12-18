/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Auth API helpers used by the login / 2FA / logout components.
 *
 * Every helper does the bare minimum:
 *
 *   - `login()` / `verifyTwoFactor()`:
 *       1. POST credentials to the backend (raw axios, no interceptor
 *          loop — the request is already unauthenticated).
 *       2. Persist the returned refresh token to `secureStore` so
 *          reload survives.
 *       3. Stash the access token + user in memory via `useAuthStore`.
 *       4. Drop every auth-scoped React Query (anonymous `pages`,
 *          `page`, and `user-data`) so the next render fetches with
 *          the new identity. Then refetch `user-data` so the menu /
 *          page renderer has the final permissions before navigating.
 *   - `logout()`: blacklists the access token at the backend (best
 *     effort) and calls `clearAuthSession()` to drop both tokens and
 *     the cache.
 */

import {
    ENDPOINTS,
    type IForgotPasswordRequest,
    type ILoginRequest,
    type ILoginSuccessResponse,
    type IResetPasswordRequest,
    type ITwoFactorRequiredResponse,
    type ITwoFactorVerifyRequest,
    type ITwoFactorVerifySuccessResponse,
} from '@tpfwb/shared';
import axios from 'axios';

import { authFailure, type TAuthFailure } from '@/services/authFailure';
import { buildMobileClientHeaders } from '@/services/clientHeaders';
import { clearClientUpdateState } from '@/services/clientUpdate';
import { useServerStore } from '@/stores/serverStore';
import { useAuthStore } from '@/stores/authStore';
import { secureStore } from '@/services/secureStore';
import { SECURE_STORE_KEYS } from '@/constants/secureStore';
import { debugLogger } from '@/services/debugLogger';
import { appQueryClient } from '@/services/queryClient';
import { persistAuthSession } from '@/services/authSessionPersistence';
import {
    clearAuthSession,
    invalidateAuthScopedQueries,
    removeAuthScopedQueries,
} from '@/services/sessionService';
import { fetchCurrentUser, userDataQueryKey } from '@/services/userService';
import { loginChallenge } from '@/services/authRequests';
import { withVisitorLanguage } from '@/services/visitorLanguage';

export type TLoginResult =
    | { kind: 'ok' }
    | { kind: '2fa'; challenge: string }
    | TAuthFailure;

export async function login(payload: ILoginRequest): Promise<TLoginResult> {
    const baseURL = useServerStore.getState().serverUrl;
    if (!baseURL) return { kind: 'error', message: '', fieldErrors: {} };
    try {
        const resp = await axios.post<ILoginSuccessResponse | ITwoFactorRequiredResponse>(
            `${baseURL}${ENDPOINTS.AUTH.LOGIN}`,
            payload,
            { headers: buildMobileClientHeaders(), params: withVisitorLanguage(ENDPOINTS.AUTH.LOGIN, undefined) }
        );
        const data = resp.data.data;
        const challenge = loginChallenge(data);
        if (challenge !== null) {
            return { kind: '2fa', challenge };
        }
        if (data && 'access_token' in data) {
            await commitAuthSuccess(baseURL, data.access_token, data.refresh_token, data.user);
            return { kind: 'ok' };
        }
        return { kind: 'error', message: resp.data.message ?? '', fieldErrors: {} };
    } catch (e) {
        debugLogger.warn(`login error: ${(e as Error).message}`, 'authService');
        return authFailure(e);
    }
}

export async function verifyTwoFactor(payload: ITwoFactorVerifyRequest): Promise<TLoginResult> {
    const baseURL = useServerStore.getState().serverUrl;
    if (!baseURL) return { kind: 'error', message: '', fieldErrors: {} };
    try {
        const resp = await axios.post<ITwoFactorVerifySuccessResponse>(
            `${baseURL}${ENDPOINTS.AUTH.TWO_FACTOR_VERIFY}`,
            payload,
            { headers: buildMobileClientHeaders(), params: withVisitorLanguage(ENDPOINTS.AUTH.TWO_FACTOR_VERIFY, undefined) }
        );
        const data = resp.data.data;
        if (data?.access_token) {
            await commitAuthSuccess(baseURL, data.access_token, data.refresh_token, data.user);
            return { kind: 'ok' };
        }
        return { kind: 'error', message: resp.data.message ?? '', fieldErrors: {} };
    } catch (e) {
        return authFailure(e);
    }
}

export type TRegisterResult = { kind: 'ok' } | TAuthFailure;

/**
 * Self-service registration (CMS `register` style). Uses raw axios like login:
 * the call is unauthenticated. A refusal comes back as the server's message and field errors.
 */
export async function registerAccount(payload: {
    pageId: number;
    email: string;
    code?: string;
}): Promise<TRegisterResult> {
    const baseURL = useServerStore.getState().serverUrl;
    const url = ENDPOINTS.AUTH.LOGIN.replace('/login', '/register');
    try {
        await axios.post(
            `${baseURL}${url}`,
            {
                page_id: payload.pageId,
                email: payload.email,
                ...(payload.code ? { code: payload.code } : {}),
            },
            { headers: buildMobileClientHeaders(), params: withVisitorLanguage(url, undefined) },
        );
        return { kind: 'ok' };
    } catch (e) {
        return authFailure(e);
    }
}

/**
 * Request a password-reset email (CMS `resetPassword` style). Errors propagate
 * so the style can map a 429 via `getRateLimitRetryAfter`.
 */
export async function requestPasswordReset(payload: IForgotPasswordRequest): Promise<void> {
    const baseURL = useServerStore.getState().serverUrl;
    await axios.post(`${baseURL}${ENDPOINTS.AUTH.FORGOT_PASSWORD}`, payload, {
        headers: buildMobileClientHeaders(),
        params: withVisitorLanguage(ENDPOINTS.AUTH.FORGOT_PASSWORD, undefined),
    });
}

/**
 * Finish registration / set password from a validation link (CMS `validate` style).
 */
export async function completeValidation(payload: { token: string; password: string }): Promise<void> {
    const baseURL = useServerStore.getState().serverUrl;
    const url = ENDPOINTS.USER.COMPLETE_VALIDATION(payload.token);
    await axios.post(
        `${baseURL}${url}`,
        { password: payload.password },
        { headers: buildMobileClientHeaders(), params: withVisitorLanguage(url, undefined) },
    );
}

/** Set a new password from a `/reset/<token>` link. */
export async function completePasswordReset(payload: IResetPasswordRequest): Promise<void> {
    const baseURL = useServerStore.getState().serverUrl;
    const url = ENDPOINTS.AUTH.RESET_PASSWORD;
    await axios.post(`${baseURL}${url}`, payload, {
        headers: buildMobileClientHeaders(),
        params: withVisitorLanguage(url, undefined),
    });
}

export async function logout(): Promise<void> {
    try {
        const baseURL = useServerStore.getState().serverUrl;
        const accessToken = useAuthStore.getState().accessToken;
        const refreshToken = await secureStore.get(SECURE_STORE_KEYS.REFRESH_TOKEN).catch(() => null);
        const deviceToken = await secureStore.get(SECURE_STORE_KEYS.DEVICE_TOKEN).catch(() => null);
        if (baseURL && accessToken) {
            const body: { refresh_token?: string; device_token?: string } = {};
            if (refreshToken) body.refresh_token = refreshToken;
            if (deviceToken) body.device_token = deviceToken;
            await axios.post(
                `${baseURL}${ENDPOINTS.AUTH.LOGOUT}`,
                Object.keys(body).length > 0 ? body : undefined,
                {
                    headers: {
                        Authorization: `Bearer ${accessToken}`,
                        ...buildMobileClientHeaders(),
                    },
                }
            );
        }
    } catch {
        // Ignore — clearing local state is what matters.
    }
    await clearAuthSession({ clearQueries: true, reason: 'logout' });
    clearClientUpdateState();
}

/**
 * Commit a successful auth response (login / 2FA verify) and reset
 * every auth-scoped React Query so the menu / pages reflect the new
 * identity immediately.
 *
 * Order is important:
 *   1. Memorise the access token + user in the auth store.
 *   2. Persist the refresh token. Reloads must survive.
 *   3. Remove any cached `user-data`, `pages`, `page` queries from the
 *      anonymous scope (they'll never serve again because the
 *      authScope segment of the key flips from `anon` to `auth`, but
 *      removing them frees memory and makes the React Query devtools
 *      easier to read).
 *   4. Refetch `user-data` synchronously so the navigation tree has
 *      `acl_version`/permissions before the router redirects.
 *   5. Invalidate `pages` / `page` so any mounted screen refetches
 *      with the user's permissions.
 */
async function commitAuthSuccess(
    baseURL: string,
    accessToken: string,
    refreshToken: string | undefined,
    user: ILoginSuccessResponse['data']['user']
): Promise<void> {
    try {
        await persistAuthSession({ accessToken, refreshToken, serverUrl: baseURL, user });
    } catch (e) {
        debugLogger.warn(
            `login: session persistence failed: ${(e as Error).message}`,
            'authService'
        );
    }

    useAuthStore.getState().setSession(accessToken, user);
    removeAuthScopedQueries();

    try {
        const me = await fetchCurrentUser();
        if (me) {
            useAuthStore.getState().setUser(me);
            appQueryClient.setQueryData(userDataQueryKey(baseURL), me);
        }
    } catch (e) {
        debugLogger.warn(
            `post-login user-data fetch failed: ${(e as Error).message}`,
            'authService'
        );
    }

    invalidateAuthScopedQueries();
}
