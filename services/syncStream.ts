/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * The pure parts of the live-sync stream (`hooks/useAclEventStream.ts`):
 *
 * - `parseBootstrap` reads the answer of `GET /auth/events`. A guest gets the public sync topic only
 *   (contract C4), a signed-in person their own, their groups', their roles' and the public one.
 * - `subscribeUrl` builds the hub URL for exactly those topics.
 * - `createSyncDispatcher` receives the raw `changed` events, merges what arrives within the random delay
 *   (0 to 300 ms, decision "instant") and hands the tags to `apply` once.
 * - `streamPlan` says whether the stream runs and whether a return from the background needs a catch-up.
 *
 * No React Native imports, so `node --test` covers it.
 */
import { parseSyncMessageJson, REALTIME_EVENTS, syncRefetchDelayMs } from '@tpfwb/shared';

import type { ISyncApplyResult } from '@/services/syncApply';

/** Event names this app listens to on the one stream. */
export const MOBILE_STREAM_EVENTS = [
    REALTIME_EVENTS.CHANGED,
    REALTIME_EVENTS.IMPERSONATION_STATUS,
    REALTIME_EVENTS.PLUGIN,
] as const;

export type TMobileStreamEvent = (typeof MOBILE_STREAM_EVENTS)[number];

export interface IAuthEventsTopic {
    topic: string;
    events: string[];
}

export interface ISyncBootstrap {
    hubUrl: string;
    /** Sync topics to subscribe to: `[user, groups, roles, public]`, or `[public]` for a guest. */
    syncTopics: string[];
    /** Every topic the token grants, with the event names each carries. */
    topics: IAuthEventsTopic[];
    token: string | null;
    expiresIn: number;
}

const DEFAULT_EXPIRES_IN_S = 3_600;

function stringOrNull(value: unknown): string | null {
    return typeof value === 'string' && value !== '' ? value : null;
}

/** Read the data of the events bootstrap; null when it is unusable. */
export function parseBootstrap(data: unknown): ISyncBootstrap | null {
    if (typeof data !== 'object' || data === null) {
        return null;
    }
    const raw = data as Record<string, unknown>;
    const hubUrl = stringOrNull(raw.hubUrl);
    if (hubUrl === null) {
        return null;
    }
    if (!(typeof raw.token === 'string' || raw.token === null || raw.token === undefined)) {
        return null;
    }

    const syncTopics = Array.isArray(raw.syncTopics)
        ? [...new Set((raw.syncTopics as unknown[]).filter((t): t is string => typeof t === 'string' && t !== ''))]
        : [];
    const topics = parseTopics(raw.topics, syncTopics, raw);
    if (syncTopics.length === 0 && topics.length === 0) {
        return null;
    }

    return {
        hubUrl,
        syncTopics: syncTopics.length > 0 ? syncTopics : topics.map((item) => item.topic),
        topics,
        token: typeof raw.token === 'string' ? raw.token : null,
        expiresIn: typeof raw.expiresIn === 'number' && raw.expiresIn > 0 ? raw.expiresIn : DEFAULT_EXPIRES_IN_S,
    };
}

function parseTopics(
    rawTopics: unknown,
    syncTopics: string[],
    raw: Record<string, unknown>,
): IAuthEventsTopic[] {
    if (Array.isArray(rawTopics)) {
        const parsed: IAuthEventsTopic[] = [];
        for (const item of rawTopics) {
            if (typeof item !== 'object' || item === null) {
                continue;
            }
            const row = item as Record<string, unknown>;
            if (typeof row.topic !== 'string' || row.topic === '') {
                continue;
            }
            const events = Array.isArray(row.events)
                ? row.events.filter((name): name is string => typeof name === 'string' && name !== '')
                : [];
            parsed.push({ topic: row.topic, events });
        }
        if (parsed.length > 0) {
            return parsed;
        }
    }

    // Older answers name only the sync topics, the plugin topics and the impersonation topic.
    const derived: IAuthEventsTopic[] = syncTopics.map((topic) => ({
        topic,
        events: [REALTIME_EVENTS.CHANGED],
    }));
    const pluginTopics = Array.isArray(raw.pluginTopics)
        ? (raw.pluginTopics as unknown[]).filter((t): t is string => typeof t === 'string' && t !== '')
        : [];
    for (const topic of pluginTopics) {
        derived.push({ topic, events: [REALTIME_EVENTS.PLUGIN, REALTIME_EVENTS.CHANGED] });
    }
    if (typeof raw.impersonationTopic === 'string' && raw.impersonationTopic !== '') {
        derived.push({ topic: raw.impersonationTopic, events: [REALTIME_EVENTS.IMPERSONATION_STATUS] });
    }
    return derived;
}

/** Topics whose events this app handles: `changed`, `impersonation-status`, `plugin`. */
export function streamTopics(bootstrap: ISyncBootstrap): string[] {
    const handled = new Set<string>(MOBILE_STREAM_EVENTS);
    const seen = new Set<string>();
    const topics: string[] = [];
    for (const item of bootstrap.topics) {
        if (!item.events.some((name) => handled.has(name))) {
            continue;
        }
        if (seen.has(item.topic)) {
            continue;
        }
        seen.add(item.topic);
        topics.push(item.topic);
    }
    if (topics.length > 0) {
        return topics;
    }
    return bootstrap.syncTopics;
}

/** The hub URL with one `match` parameter per topic (Mercure 1.0: each names exactly one topic). */
export function subscribeUrl(bootstrap: ISyncBootstrap): string {
    const topics = streamTopics(bootstrap).map((topic) => `match=${encodeURIComponent(topic)}`);
    const separator = bootstrap.hubUrl.includes('?') ? '&' : '?';
    return `${bootstrap.hubUrl}${separator}${topics.join('&')}`;
}

export interface ISyncDispatcherDeps {
    /** Read again what the tags name; says whether the stream must fetch a new bootstrap. */
    apply: (tags: readonly string[]) => ISyncApplyResult;
    /** The stream must fetch a new bootstrap and reconnect (the person's groups or roles changed). */
    onRebootstrap: () => void;
    /** Injectable for tests; the default is a random 0 to 300 ms. */
    delayMs?: () => number;
    setTimer?: (callback: () => void, ms: number) => unknown;
    clearTimer?: (handle: unknown) => void;
}

export interface ISyncDispatcher {
    /** The raw `data` string of one `changed` event. Anything that is not a valid message is ignored. */
    receive: (raw: string) => void;
    /** Drop what waits for its delay (the stream closed). */
    dispose: () => void;
}

/**
 * Merge the messages that arrive within one delay into one call of `apply`. Several clients of one change
 * do not read at the same millisecond, and one change that reaches this client on two topics reads once.
 */
export function createSyncDispatcher(deps: ISyncDispatcherDeps): ISyncDispatcher {
    const delayMs = deps.delayMs ?? (() => syncRefetchDelayMs('changed'));
    const setTimer = deps.setTimer ?? ((callback, ms) => setTimeout(callback, ms));
    const clearTimer = deps.clearTimer ?? ((handle) => clearTimeout(handle as ReturnType<typeof setTimeout>));
    const pending = new Set<string>();
    let timer: unknown = null;

    const flush = (): void => {
        timer = null;
        const tags = [...pending];
        pending.clear();
        if (tags.length === 0) {
            return;
        }
        if (deps.apply(tags).rebootstrap) {
            deps.onRebootstrap();
        }
    };

    return {
        receive: (raw) => {
            const message = parseSyncMessageJson(raw);
            if (message === null) {
                return;
            }
            for (const tag of message.tags) {
                pending.add(tag);
            }
            if (timer === null) {
                timer = setTimer(flush, delayMs());
            }
        },
        dispose: () => {
            if (timer !== null) {
                clearTimer(timer);
                timer = null;
            }
            pending.clear();
        },
    };
}

export interface IStreamEligibility {
    /** The server is chosen and the app finished its first sign-in check. */
    ready: boolean;
    /** The live preview of the CMS (a read-only session that cannot open the stream). */
    preview: boolean;
    /** The app is in the foreground. */
    foreground: boolean;
}

/** The stream runs only while the app is open, for a guest as well as for a signed-in person. */
export function shouldStream(state: IStreamEligibility): boolean {
    return state.ready && !state.preview && state.foreground;
}

/**
 * True when the app comes back to the foreground after it had been in the background: it heard nothing in
 * between, so what is on screen is read again (the stream itself reconnects with a new bootstrap).
 */
export function needsCatchUp(wasBackground: boolean, nowForeground: boolean): boolean {
    return wasBackground && nowForeground;
}
