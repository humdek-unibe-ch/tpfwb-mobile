/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * One app-start activity session: page views and clicks are queued with this
 * session id. Visible time counts only while the app is `active`. Nothing is
 * queued while the person is not tracked. The tracked page is the top open
 * screen: a sheet before the route under it.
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
import { createScreenStack, type TScreenLayer } from '@/services/screenStack';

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
    const screens = createScreenStack<IActivityOpenPage>();
    const openKeys = new Set<string>();
    let policy: IUserActivity | null = null;
    let page: IActivityOpenPage | null = null;
    let view: IOpenView | null = null;
    let appActive = true;
    let chain: Promise<unknown> = Promise.resolve();

    const iso = (ms: number): string => new Date(ms).toISOString();

    const exclusive = <T,>(work: () => Promise<T>): Promise<T> => {
        const run = chain.then(() => work(), () => work());
        chain = run.then(
            () => undefined,
            () => undefined,
        );
        return run;
    };

    const settled = (): Promise<void> => exclusive(async () => undefined);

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

    const takeView = (): IActivityEventInput | null => {
        if (!view) {
            return null;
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
        return event;
    };

    const queue = (event: IActivityEventInput): Promise<void> =>
        exclusive(async () => {
            const stored = await readActivityQueue(deps.storage);
            const next = prepareQueue([...stored, event], deps.now());
            await writeActivityQueue(deps.storage, next);
        });

    const follow = (): Promise<void> => {
        const next = screens.top();
        const same =
            page !== null &&
            next !== null &&
            page.pageId === next.pageId &&
            page.pageRef === next.pageRef &&
            page.track === next.track;
        if (same) {
            page = next;
            return settled();
        }
        const ended = takeView();
        page = next;
        startView();
        return ended === null ? settled() : queue(ended);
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
                const ended = takeView();
                if (ended !== null) {
                    await queue(ended);
                }
                return;
            }
            startView();
        },
        async showPage(screenKey: string, layer: TScreenLayer, next: IActivityOpenPage): Promise<void> {
            screens.set(screenKey, layer, next);
            openKeys.add(screenKey);
            await follow();
        },
        async leavePage(screenKey: string): Promise<void> {
            screens.remove(screenKey);
            openKeys.delete(screenKey);
            await follow();
        },
        async leaveAll(): Promise<void> {
            for (const key of [...openKeys]) {
                screens.remove(key);
            }
            openKeys.clear();
            await follow();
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
                exclusive,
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
