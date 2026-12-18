/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Mobile equivalent of the web frontend's live-sync stream.
 *
 * What it listens to: every topic of `GET /auth/events` `topics` whose events this app handles
 * (`changed`, `impersonation-status`, `plugin`). A `changed` message carries tags, never content;
 * `services/syncApply.ts` maps them to the pages, menus and lists that are read again, and
 * `dispatchChangedNotice` also hands the notice to `IHostRealtime` listeners of `changed`. The
 * `activity` tag reads user data and the open page again. Plugin `plugin` events reach `realtimeHost`.
 *
 * When it listens: only while the app is open in the foreground (decision 2026-11-20). Going to the
 * background closes the stream; coming back opens a new one with a fresh bootstrap and reads again what is on
 * screen, because nothing was heard in between. A message with the tag `acl` also reconnects, so the topic list
 * follows the person's groups and roles.
 *
 * Transport split:
 *   - Native iOS/Android: subscribe directly with `react-native-sse` and
 *     `Authorization: Bearer <token>`.
 *   - Web preview: ask the backend to mint an HttpOnly Mercure cookie and
 *     connect with the browser's native `EventSource`.
 */

import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import RNEventSource, { type ErrorEvent } from 'react-native-sse';

import { REALTIME_EVENTS } from '@tpfwb/shared';

import { getWebPreviewRuntime } from '@/config/webPreview';
import { useAppForeground } from '@/hooks/useAppForeground';
import { debugLogger } from '@/services/debugLogger';
import { applySyncTags, type ISyncApplyOptions } from '@/services/syncApply';
import {
    fetchSyncBootstrap,
    type TMercureTransport,
} from '@/services/syncEventsService';
import {
    dispatchChangedNotice,
    dispatchRealtimeEvent,
    setGrantedRealtimeTopics,
} from '@/services/realtimeHost';
import {
    createSyncDispatcher,
    needsCatchUp,
    shouldStream,
    subscribeUrl,
    type TMobileStreamEvent,
} from '@/services/syncStream';
import { userDataQueryKey } from '@/services/userService';
import { useAuthStore } from '@/stores/authStore';
import { useServerStore } from '@/stores/serverStore';

type TStreamEvent = TMobileStreamEvent;

interface IClosableEventSource {
    close: () => void;
}

const INITIAL_RECONNECT_DELAY_MS = 1_000;
const MAX_RECONNECT_DELAY_MS = 30_000;

export function useAclEventStream(): void {
    const queryClient = useQueryClient();
    const signedIn = useAuthStore((s) => Boolean(s.accessToken));
    const bootstrapped = useAuthStore((s) => s.bootstrapped);
    const serverUrl = useServerStore((s) => s.serverUrl);
    const foreground = useAppForeground();
    // The CMS Live Preview is a READ-ONLY, ephemeral session: there is no live
    // admin session to keep in sync, and its Bearer-scoped token cannot open the
    // Mercure auth-events stream (the `auth/events` route is outside the preview
    // allowlist and the web cookie transport carries no Mercure cookie). Trying
    // would only 403 in an exponential-backoff reconnect loop, so skip it.
    const isPreview = getWebPreviewRuntime().enabled;
    const ready = Boolean(bootstrapped && serverUrl);
    // A guest listens too (the public topic): the stream follows the app, not the sign-in.
    const streaming = shouldStream({ ready, preview: isPreview, foreground });

    const stateRef = useRef<{
        es: IClosableEventSource | null;
        reconnectTimer: ReturnType<typeof setTimeout> | null;
        cancelled: boolean;
        delay: number;
    }>({ es: null, reconnectTimer: null, cancelled: false, delay: INITIAL_RECONNECT_DELAY_MS });

    // What was in the background heard nothing: on return, everything on screen is read again.
    const wasBackgroundRef = useRef(false);
    useEffect(() => {
        if (!foreground) {
            wasBackgroundRef.current = true;
            return;
        }
        if (!needsCatchUp(wasBackgroundRef.current, foreground)) {
            return;
        }
        wasBackgroundRef.current = false;
        if (!ready || isPreview) {
            return;
        }
        const baseURL = useServerStore.getState().serverUrl;
        applySyncTags(['acl'], queryClient, { userDataKey: userDataKeyOf(baseURL, useAuthStore.getState().accessToken) });
    }, [foreground, ready, isPreview, queryClient]);

    useEffect(() => {
        if (!streaming) return undefined;

        const state = stateRef.current;
        state.cancelled = false;
        state.delay = INITIAL_RECONNECT_DELAY_MS;

        const cleanup = (): void => {
            if (state.reconnectTimer) {
                clearTimeout(state.reconnectTimer);
                state.reconnectTimer = null;
            }
            if (state.es) {
                try {
                    state.es.close();
                } catch {
                    /* ignore */
                }
                state.es = null;
            }
            setGrantedRealtimeTopics([]);
        };

        const scheduleReconnect = (): void => {
            if (state.cancelled) return;
            cleanup();
            const delay = state.delay;
            state.delay = Math.min(state.delay * 2, MAX_RECONNECT_DELAY_MS);
            debugLogger.info(`reconnect in ${delay}ms`, 'aclEvents');
            state.reconnectTimer = setTimeout(() => {
                void connect();
            }, delay);
        };

        const applyOptions = (): ISyncApplyOptions => ({
            userDataKey: userDataKeyOf(useServerStore.getState().serverUrl, useAuthStore.getState().accessToken),
        });

        // The topics follow the person's groups and roles: after an access change a new bootstrap is fetched.
        const reconnectNow = (): void => {
            if (state.cancelled) return;
            cleanup();
            state.delay = INITIAL_RECONNECT_DELAY_MS;
            void connect();
        };

        const dispatcher = createSyncDispatcher({
            apply: (tags) => {
                debugLogger.info(`changed: ${tags.join(', ')}`, 'aclEvents');
                return applySyncTags(tags, queryClient, applyOptions());
            },
            onRebootstrap: reconnectNow,
        });

        const attachBrowserSource = (url: string): void => {
            const BrowserEventSource = globalThis.EventSource;
            if (!BrowserEventSource) {
                throw new Error('Browser EventSource is not available');
            }

            const es = new BrowserEventSource(url, { withCredentials: true });
            state.es = es;

            es.addEventListener('open', () => {
                debugLogger.info('subscribed', 'aclEvents');
                state.delay = INITIAL_RECONNECT_DELAY_MS;
            });

            es.addEventListener(REALTIME_EVENTS.CHANGED, (event) => {
                const raw = String(event.data ?? '');
                dispatcher.receive(raw);
                dispatchChangedNotice(raw);
            });
            es.addEventListener(REALTIME_EVENTS.PLUGIN, (event) => {
                receivePlugin(String(event.data ?? ''));
            });
            es.addEventListener(REALTIME_EVENTS.IMPERSONATION_STATUS, (event) => {
                receiveImpersonation(String(event.data ?? ''), queryClient, applyOptions);
            });

            es.addEventListener('error', () => {
                debugLogger.warn('event source error', 'aclEvents');
                scheduleReconnect();
            });
        };

        const attachNativeSource = (url: string, token: string): void => {
            const es = new RNEventSource<TStreamEvent>(url, {
                headers: {
                    Authorization: `Bearer ${token}`,
                },
            });
            state.es = es;

            es.addEventListener('open', () => {
                debugLogger.info('subscribed', 'aclEvents');
                state.delay = INITIAL_RECONNECT_DELAY_MS;
            });

            es.addEventListener(REALTIME_EVENTS.CHANGED, (event) => {
                const raw = String(event.data ?? '');
                dispatcher.receive(raw);
                dispatchChangedNotice(raw);
            });
            es.addEventListener(REALTIME_EVENTS.PLUGIN, (event) => {
                receivePlugin(event.data ?? '');
            });
            es.addEventListener(REALTIME_EVENTS.IMPERSONATION_STATUS, (event) => {
                receiveImpersonation(event.data ?? '', queryClient, applyOptions);
            });

            es.addEventListener('error', (event) => {
                const message = (event as ErrorEvent).message;
                debugLogger.warn(`event source error${message ? `: ${message}` : ''}`, 'aclEvents');
                scheduleReconnect();
            });
        };

        const connect = async (): Promise<void> => {
            if (state.cancelled) return;

            const transport: TMercureTransport = Platform.OS === 'web' ? 'cookie' : 'header';
            const bootstrap = await fetchSyncBootstrap(transport);
            if (state.cancelled) return;
            if (bootstrap !== null && 'refused' in bootstrap) {
                // The effect runs again when the sign-in state changes; until then there is nothing to listen to.
                return;
            }
            if (!bootstrap) {
                scheduleReconnect();
                return;
            }

            debugLogger.info(
                `bootstrap ok (${transport})`,
                'aclEvents',
                transport === 'cookie'
                    ? {
                          note: 'mercureAuthorization is HttpOnly; check browser storage/network headers, not document.cookie',
                      }
                    : { hasToken: Boolean(bootstrap.token), topics: bootstrap.topics.length }
            );

            setGrantedRealtimeTopics(bootstrap.topics.map((item) => item.topic));
            const url = subscribeUrl(bootstrap);
            debugLogger.info(`subscribe ${url}`, 'aclEvents');

            try {
                if (transport === 'cookie') {
                    attachBrowserSource(url);
                } else {
                    if (!bootstrap.token) {
                        throw new Error('Mercure header transport requires a bootstrap token');
                    }
                    attachNativeSource(url, bootstrap.token);
                }
            } catch (e) {
                debugLogger.warn(`EventSource init failed: ${(e as Error).message}`, 'aclEvents');
                scheduleReconnect();
                return;
            }

            const refreshIn = Math.max((bootstrap.expiresIn - 30) * 1000, 60_000);
            state.reconnectTimer = setTimeout(() => {
                debugLogger.info('subscriber token nearing expiry -> renewing', 'aclEvents');
                scheduleReconnect();
            }, refreshIn);
        };

        void connect();

        return () => {
            state.cancelled = true;
            dispatcher.dispose();
            cleanup();
        };
        // A refreshed token of the same person keeps the stream; the sign-in state and the foreground decide.
    }, [streaming, signedIn, queryClient]);
}

function receivePlugin(raw: string): void {
    try {
        dispatchRealtimeEvent(REALTIME_EVENTS.PLUGIN, JSON.parse(raw) as unknown);
    } catch {
        /* ignore a payload that is not JSON */
    }
}

function receiveImpersonation(
    raw: string,
    queryClient: ReturnType<typeof useQueryClient>,
    applyOptions: () => ISyncApplyOptions,
): void {
    try {
        JSON.parse(raw);
    } catch {
        return;
    }
    const key = applyOptions().userDataKey;
    if (key !== null) {
        void queryClient.invalidateQueries({ queryKey: key });
    }
}

/** The key of the user data to read again; null for a guest (no user data). */
function userDataKeyOf(serverUrl: string | null, accessToken: string | null): readonly unknown[] | null {
    return serverUrl && accessToken ? userDataQueryKey(serverUrl) : null;
}
