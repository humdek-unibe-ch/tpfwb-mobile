/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Plugin realtime over the app's one live stream (`IHostRealtime`).
 *
 * `topic` is a full granted topic or a plugin topic path from `pluginTopicPath`
 * (no instance prefix): the granted `topics[].topic` that equals it or ends
 * with `'/' + topic`. An ungranted topic delivers nothing.
 */

import { REALTIME_EVENTS } from '@tpfwb/shared';
import type { IHostRealtime } from '@tpfwb/shared/plugin-sdk';

export interface IRealtimeListener {
    topic: string;
    event: string;
    listener: (data: unknown) => void;
}

let grantedTopics: string[] = [];
const listeners: IRealtimeListener[] = [];

/** The granted topic that matches `requested`, or null. */
export function matchGrantedTopic(requested: string, granted: readonly string[]): string | null {
    if (requested === '') {
        return null;
    }
    for (const topic of granted) {
        if (topic === requested || topic.endsWith(`/${requested}`)) {
            return topic;
        }
    }
    return null;
}

/** The stream bootstrap named these granted topics. */
export function setGrantedRealtimeTopics(topics: readonly string[]): void {
    grantedTopics = [...topics];
}

/** The one stream delivered an event. */
export function dispatchRealtimeEvent(event: string, data: unknown): void {
    for (const entry of listeners) {
        if (entry.event !== event) {
            continue;
        }
        entry.listener(data);
    }
}

/** Hand one `changed` notice (`{v, tags}`) to the plugin listeners of the event `changed`. Anything that is not JSON is ignored. */
export function dispatchChangedNotice(raw: string): void {
    try {
        dispatchRealtimeEvent(REALTIME_EVENTS.CHANGED, JSON.parse(raw) as unknown);
    } catch {
        /* not JSON */
    }
}

export const realtimeHost: IHostRealtime = {
    subscribe(topic, event, listener) {
        const entry: IRealtimeListener = { topic, event, listener };
        listeners.push(entry);
        return () => {
            const index = listeners.indexOf(entry);
            if (index >= 0) {
                listeners.splice(index, 1);
            }
        };
    },
};

/**
 * Like {@link realtimeHost}, but a listener is called only while its topic
 * matches a granted topic. Used by the host services object.
 */
export const gatedRealtimeHost: IHostRealtime = {
    subscribe(topic, event, listener) {
        const wrapped = (data: unknown): void => {
            if (matchGrantedTopic(topic, grantedTopics) === null) {
                return;
            }
            listener(data);
        };
        return realtimeHost.subscribe(topic, event, wrapped);
    },
};

/** Test helper: drop grants and listeners. */
export function resetRealtimeHost(): void {
    grantedTopics = [];
    listeners.length = 0;
}
