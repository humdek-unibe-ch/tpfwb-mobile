/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Send a batch of activity events and keep the queue in AsyncStorage.
 *
 * `sendActivity` answers `settled` on 2xx and on a 4xx other than 401 and 429,
 * and `retry` on a network error, 5xx, 401 or 429.
 */

import {
    ENDPOINTS,
    type IActivityEventInput,
    type IActivityPreferenceRequest,
    type IUserActivity,
} from '@tpfwb/shared';

import {
    ACTIVITY_QUEUE_KEY,
    capQueue,
    dropExpiredEvents,
    nextBatch,
} from '@/services/activityQueue';
import { debugLogger } from '@/services/debugLogger';

export type TActivitySendResult = 'settled' | 'retry';

export interface IActivityHttp {
    post(url: string, body: unknown): Promise<{ status: number }>;
    put(url: string, body: unknown): Promise<{ data?: { data?: IUserActivity | null } }>;
}

export interface IActivityStorage {
    getItem(key: string): Promise<string | null>;
    setItem(key: string, value: string): Promise<void>;
    removeItem(key: string): Promise<void>;
}

async function defaultHttp(): Promise<IActivityHttp> {
    const { getApiClient } = await import('@/services/apiClient');
    const client = getApiClient();
    return {
        post: (url, body) => client.post(url, body),
        put: (url, body) => client.put(url, body),
    };
}

export function settleActivityStatus(status: number): TActivitySendResult {
    if (status >= 200 && status < 300) {
        return 'settled';
    }
    if (status >= 400 && status < 500 && status !== 401 && status !== 429) {
        return 'settled';
    }
    return 'retry';
}

export async function sendActivity(
    events: IActivityEventInput[],
    http?: IActivityHttp,
): Promise<TActivitySendResult> {
    if (events.length === 0) {
        return 'settled';
    }
    try {
        const client = http ?? (await defaultHttp());
        const response = await client.post(ENDPOINTS.ACTIVITY.EVENTS, { events });
        return settleActivityStatus(response.status);
    } catch (error) {
        const status = (error as { response?: { status?: number } }).response?.status;
        if (typeof status === 'number') {
            return settleActivityStatus(status);
        }
        debugLogger.warn(`activity send failed: ${(error as Error).message}`, 'activityService');
        return 'retry';
    }
}

export async function saveActivityPreference(
    share: boolean,
    http?: IActivityHttp,
): Promise<IUserActivity | null> {
    const client = http ?? (await defaultHttp());
    const body: IActivityPreferenceRequest = { share };
    const response = await client.put(ENDPOINTS.AUTH.ACTIVITY_PREFERENCE, body);
    return response.data?.data ?? null;
}

export async function readActivityQueue(storage: IActivityStorage): Promise<IActivityEventInput[]> {
    const raw = await storage.getItem(ACTIVITY_QUEUE_KEY);
    if (raw === null || raw === '') {
        return [];
    }
    try {
        const parsed = JSON.parse(raw) as unknown;
        return Array.isArray(parsed) ? (parsed as IActivityEventInput[]) : [];
    } catch {
        return [];
    }
}

export async function writeActivityQueue(
    storage: IActivityStorage,
    events: readonly IActivityEventInput[],
): Promise<void> {
    if (events.length === 0) {
        await storage.removeItem(ACTIVITY_QUEUE_KEY);
        return;
    }
    await storage.setItem(ACTIVITY_QUEUE_KEY, JSON.stringify(events));
}

export async function clearActivityQueue(storage: IActivityStorage): Promise<void> {
    await storage.removeItem(ACTIVITY_QUEUE_KEY);
}

export function prepareQueue(
    events: readonly IActivityEventInput[],
    nowMs: number,
): IActivityEventInput[] {
    return capQueue(dropExpiredEvents(events, nowMs));
}

export async function flushActivityQueue(options: {
    storage: IActivityStorage;
    send: (events: IActivityEventInput[]) => Promise<TActivitySendResult>;
    nowMs: number;
    exclusive: <T>(work: () => Promise<T>) => Promise<T>;
}): Promise<IActivityEventInput[]> {
    const batch = await options.exclusive(async () => {
        const queue = prepareQueue(await readActivityQueue(options.storage), options.nowMs);
        await writeActivityQueue(options.storage, queue);
        return nextBatch(queue);
    });
    if (batch.length === 0) {
        return options.exclusive(async () => prepareQueue(await readActivityQueue(options.storage), options.nowMs));
    }
    const result = await options.send(batch);
    return options.exclusive(async () => {
        const queue = prepareQueue(await readActivityQueue(options.storage), options.nowMs);
        if (result !== 'settled') {
            await writeActivityQueue(options.storage, queue);
            return queue;
        }
        const sent = new Set(batch.map((event) => event.client_event_id));
        const remaining = queue.filter((event) => !sent.has(event.client_event_id));
        await writeActivityQueue(options.storage, remaining);
        return remaining;
    });
}
