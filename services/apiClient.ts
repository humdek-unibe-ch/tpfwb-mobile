/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Axios instance shared across the app.
 *
 * - `baseURL` is read from `useServerStore.serverUrl` on every request,
 *   so a server switch immediately routes to the new host without
 *   recreating the client.
 * - `X-Client-Type: mobile` and `X-Client-Version` are attached on every
 *   request through `buildMobileClientHeaders()` so the backend filters
 *   for mobile and can refuse an unsupported app release.
 * - Access token (in-memory) is attached when present.
 * - Every visitor request (not `/admin/`) carries the chosen `language_id` (`withVisitorLanguage`).
 * - On 401 the request is retried once after a single refresh through
 *   `tokenRefreshService.refreshAccessToken()`. Parallel 401s share the
 *   same in-flight refresh promise, so the rotated refresh token is
 *   only spent once even when several queries fail concurrently.
 * - A 426 `client_update_required` enters the blocking update state once
 *   and is never retried. Soft-update replies carry `X-Client-Update`.
 */

import axios, {
    type AxiosError,
    type AxiosInstance,
    type AxiosRequestConfig,
    type InternalAxiosRequestConfig,
} from 'axios';

import { useAuthStore } from '@/stores/authStore';
import { useServerStore } from '@/stores/serverStore';
import { observeAclStampHeaders } from '@/services/aclStamp';
import { buildMobileClientHeaders } from '@/services/clientHeaders';
import {
    handleClientUpdateError,
    observeClientUpdateHeaders,
} from '@/services/clientUpdate';
import { debugLogger } from '@/services/debugLogger';
import { refreshAccessToken } from '@/services/tokenRefreshService';
import { withVisitorLanguage } from '@/services/visitorLanguage';

interface IRetriableConfig extends InternalAxiosRequestConfig {
    _retry?: boolean;
    _skipAuthRefresh?: boolean;
    _tpfwbStartedAt?: number;
}

let client: AxiosInstance | null = null;

function logFullUrl(cfg: { baseURL?: string; url?: string; params?: unknown }): string {
    const base = cfg.baseURL ?? '';
    const path = cfg.url ?? '';
    const search =
        cfg.params && typeof cfg.params === 'object'
            ? `?${new URLSearchParams(cfg.params as Record<string, string>).toString()}`
            : '';
    return `${base}${path}${search}`;
}

export function getApiClient(): AxiosInstance {
    if (client) return client;

    client = axios.create({
        timeout: 30_000,
        headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            ...buildMobileClientHeaders(),
        },
    });

    client.interceptors.request.use((cfg) => {
        const baseURL = useServerStore.getState().serverUrl;
        if (baseURL && !cfg.baseURL) cfg.baseURL = baseURL;

        // Re-apply on every request so a call site cannot drop the version.
        const mobileHeaders = buildMobileClientHeaders();
        if (cfg.headers) {
            for (const [name, value] of Object.entries(mobileHeaders)) {
                cfg.headers.set(name, value);
            }
        }

        const token = useAuthStore.getState().accessToken;
        if (token && cfg.headers) {
            cfg.headers.set('Authorization', `Bearer ${token}`);
        }

        const locale = (globalThis as { __tpfwb_locale?: string }).__tpfwb_locale;
        if (locale && cfg.headers) {
            cfg.headers.set('Accept-Language', locale);
        }
        cfg.params = withVisitorLanguage(cfg.url, cfg.params as object | undefined);

        (cfg as IRetriableConfig)._tpfwbStartedAt = Date.now();
        debugLogger.info(
            `→ ${cfg.method?.toUpperCase() ?? 'GET'} ${logFullUrl(cfg)}`,
            'api',
            { authenticated: Boolean(token), retry: Boolean((cfg as IRetriableConfig)._retry) }
        );
        return cfg;
    });

    client.interceptors.response.use(
        (resp) => {
            // A changed access stamp means the person's access moved: the user data is read again (once per stamp).
            observeAclStampHeaders(resp.headers, resp.config?.url);
            observeClientUpdateHeaders(
                resp.headers,
                resp.config?.baseURL ?? useServerStore.getState().serverUrl
            );
            const cfg = resp.config as IRetriableConfig;
            const ms = cfg._tpfwbStartedAt ? Date.now() - cfg._tpfwbStartedAt : null;
            debugLogger.info(
                `← ${resp.status} ${cfg.method?.toUpperCase() ?? 'GET'} ${logFullUrl(cfg)}${
                    ms !== null ? ` (${ms}ms)` : ''
                }`,
                'api'
            );
            return resp;
        },
        async (error: AxiosError) => {
            // A refused request carries the stamp too (a lost page answers 403 or 404 with a new one).
            observeAclStampHeaders(error.response?.headers, error.config?.url);
            observeClientUpdateHeaders(
                error.response?.headers,
                error.config?.baseURL ?? useServerStore.getState().serverUrl
            );
            if (handleClientUpdateError(error)) {
                throw error;
            }
            const cfg = error.config as IRetriableConfig | undefined;
            const status = error.response?.status;
            const ms = cfg?._tpfwbStartedAt ? Date.now() - cfg._tpfwbStartedAt : null;
            debugLogger.warn(
                `× ${status ?? 'ERR'} ${cfg?.method?.toUpperCase() ?? '?'} ${
                    cfg ? logFullUrl(cfg) : '?'
                }${ms !== null ? ` (${ms}ms)` : ''}`,
                'api',
                { message: error.message, retry: Boolean(cfg?._retry) }
            );
            if (!cfg || cfg._retry || cfg._skipAuthRefresh) throw error;
            if (status !== 401) throw error;

            debugLogger.info(
                `↻ 401 → refresh attempt for ${cfg.method?.toUpperCase()} ${cfg.url}`,
                'api'
            );
            const next = await refreshAccessToken();
            if (!next) {
                debugLogger.warn(
                    `↻ refresh failed — propagating 401 for ${cfg.method?.toUpperCase()} ${cfg.url}`,
                    'api'
                );
                throw error;
            }

            cfg._retry = true;
            cfg.headers?.set?.('Authorization', `Bearer ${next}`);
            debugLogger.info(
                `↻ replaying request with new access token: ${cfg.method?.toUpperCase()} ${cfg.url}`,
                'api'
            );
            return client!.request(cfg);
        }
    );

    return client;
}

/** Helper for the rare callsite that needs a one-off request without going through the singleton (e.g. health checks). */
export async function rawRequest<T>(config: AxiosRequestConfig): Promise<T> {
    const baseURL = useServerStore.getState().serverUrl;
    const resp = await axios.request<T>({
        baseURL: baseURL ?? undefined,
        headers: { ...buildMobileClientHeaders() },
        ...config,
        // Caller's headers win for Authorization etc., but never drop the mobile pair.
        ...(config.headers
            ? {
                  headers: {
                      ...buildMobileClientHeaders(),
                      ...(config.headers as Record<string, string>),
                  },
              }
            : {}),
    });
    return resp.data;
}
