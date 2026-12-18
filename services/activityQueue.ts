/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Activity event queue rules (3h.6): drop events older than 7 days, keep at
 * most 1000 (the oldest go first), send at most 100. Pure, no storage import.
 */

import type { IActivityEventInput } from '@tpfwb/shared';

export const ACTIVITY_QUEUE_KEY = 'tpfwb.activity.queue';
export const ACTIVITY_QUEUE_MAX = 1000;
export const ACTIVITY_BATCH_MAX = 100;
export const ACTIVITY_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
export const ACTIVITY_FLUSH_MS = 30_000;

export function dropExpiredEvents(
    events: readonly IActivityEventInput[],
    nowMs: number,
): IActivityEventInput[] {
    return events.filter((event) => {
        const started = Date.parse(event.started_at);
        if (Number.isNaN(started)) {
            return false;
        }
        return nowMs - started <= ACTIVITY_MAX_AGE_MS;
    });
}

export function capQueue(events: readonly IActivityEventInput[]): IActivityEventInput[] {
    if (events.length <= ACTIVITY_QUEUE_MAX) {
        return [...events];
    }
    return events.slice(events.length - ACTIVITY_QUEUE_MAX);
}

export function nextBatch(events: readonly IActivityEventInput[]): IActivityEventInput[] {
    return events.slice(0, ACTIVITY_BATCH_MAX);
}
