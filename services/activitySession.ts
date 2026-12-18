/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * One app-start activity session: page views and clicks are queued with this
 * session id. Visible time counts only while the app is `active`. Nothing is
 * queued while the person is not tracked.
 */

import type { IActivityEventInput, IUserActivity } from '@tpfwb/shared';

import {
    flushActivityQueue,
    prepareQueue,
    readActivityQueue,
    writeActivityQueue,
    type IActivityStorage,
    type TActivitySendResult,
} from '@/services/activityService';

export interface IActivityOpenPage {
    pageId: number;
    pageRef: string;
    track: boolean;
    job?: string | null;
}

export interface IActivitySessionDeps {
    sessionId: string;
    now: () => number;
    newId: () => string;
    storage: IActivityStorage;
    send: (events: IActivityEventInput[]) => Promise<TActivitySendResult>;
}

interface IOpenView {
    page: IActivityOpenPage;
    startedAt: number;
    visibleMs: number;
    lastTick: number;
    counting: boolean;
}

export function createActivitySession(deps: IActivitySessionDeps) {
    let policy: IUserActivity | null = null;
    let page: IActivityOpenPage | null = null;
    let view: IOpenView | null = null;
    let appActive = true;

    const iso = (ms: number): string => new Date(ms).toISOString();

    const canTrackPage = (): boolean =>
        Boolean(policy?.tracked && policy.kinds.page_view && page?.track);

    const pauseView = (): void => {
        if (!view || !view.counting) {
            return;
        }
        const now = deps.now();
        view.visibleMs += Math.max(0, now - view.lastTick);
        view.counting = false;
        view.lastTick = now;
    };

    const startView = (): void => {
        if (!canTrackPage() || !page) {
            view = null;
            return;
        }
        const now = deps.now();
        view = {
            page,
            startedAt: now,
            visibleMs: 0,
            lastTick: now,
            counting: appActive,
        };
    };

    const queue = async (event: IActivityEventInput): Promise<void> => {
        const stored = await readActivityQueue(deps.storage);
        const next = prepareQueue([...stored, event], deps.now());
        await writeActivityQueue(deps.storage, next);
    };

    const finishView = async (): Promise<void> => {
        if (!view) {
            return;
        }
        pauseView();
        const ended = deps.now();
        const event: IActivityEventInput = {
            client_event_id: deps.newId(),
            session_id: deps.sessionId,
            kind: 'page_view',
            page_id: view.page.pageId,
            page_ref: view.page.pageRef,
            started_at: iso(view.startedAt),
            ended_at: iso(ended),
            visible_ms: view.visibleMs,
        };
        if (view.page.job) {
            event.job = view.page.job;
        }
        view = null;
        await queue(event);
    };

    return {
        sessionId: deps.sessionId,
        setPolicy(next: IUserActivity | null): void {
            policy = next;
            if (!canTrackPage()) {
                view = null;
            } else if (!view) {
                startView();
            }
        },
        async setAppActive(active: boolean): Promise<void> {
            if (appActive === active) {
                return;
            }
            appActive = active;
            if (!active) {
                await finishView();
                return;
            }
            startView();
        },
        async showPage(next: IActivityOpenPage): Promise<void> {
            if (page && view && page.pageId === next.pageId && page.pageRef === next.pageRef) {
                page = next;
                return;
            }
            await finishView();
            page = next;
            startView();
        },
        async leavePage(): Promise<void> {
            await finishView();
            page = null;
        },
        async queueClick(sectionId: number): Promise<void> {
            if (!policy?.tracked || !policy.kinds.click || !page?.track) {
                return;
            }
            const now = deps.now();
            const event: IActivityEventInput = {
                client_event_id: deps.newId(),
                session_id: deps.sessionId,
                kind: 'click',
                page_id: page.pageId,
                page_ref: page.pageRef,
                section_id: sectionId,
                started_at: iso(now),
            };
            if (page.job) {
                event.job = page.job;
            }
            await queue(event);
        },
        async flush(): Promise<void> {
            await flushActivityQueue({
                storage: deps.storage,
                send: deps.send,
                nowMs: deps.now(),
            });
        },
        async pending(): Promise<IActivityEventInput[]> {
            return readActivityQueue(deps.storage);
        },
    };
}

export type TActivitySession = ReturnType<typeof createActivitySession>;

let current: TActivitySession | null = null;

export function setActivitySession(session: TActivitySession | null): void {
    current = session;
}

export function getActivitySession(): TActivitySession | null {
    return current;
}
