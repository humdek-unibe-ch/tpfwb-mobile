/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Starts the activity session for this app run: one `session_id`, the queue
 * flushed every 30 s and when the app goes to the background.
 */

import { useEffect, useRef, type ReactNode } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';

import { ACTIVITY_FLUSH_MS } from '@/services/activityQueue';
import { sendActivity } from '@/services/activityService';
import {
    createActivitySession,
    getActivitySession,
    setActivitySession,
    type TActivitySession,
} from '@/services/activitySession';
import { useAuthStore } from '@/stores/authStore';

interface IActivityProviderProps {
    children: ReactNode;
}

function ensureSession(): TActivitySession {
    const existing = getActivitySession();
    if (existing) {
        return existing;
    }
    const session = createActivitySession({
        sessionId: Crypto.randomUUID(),
        now: () => Date.now(),
        newId: () => Crypto.randomUUID(),
        storage: AsyncStorage,
        send: (events) => sendActivity(events),
    });
    setActivitySession(session);
    return session;
}

export function ActivityProvider({ children }: IActivityProviderProps): ReactNode {
    const sessionRef = useRef<TActivitySession | null>(null);
    if (sessionRef.current === null) {
        sessionRef.current = ensureSession();
    }
    const user = useAuthStore((s) => s.user);

    useEffect(() => {
        const session = sessionRef.current;
        if (!session) {
            return undefined;
        }
        void session.setAppActive(AppState.currentState === 'active');

        const sub = AppState.addEventListener('change', (state) => {
            const active = state === 'active';
            void session.setAppActive(active).then(() => {
                if (!active) {
                    void session.flush();
                }
            });
        });

        const timer = setInterval(() => {
            void session.flush();
        }, ACTIVITY_FLUSH_MS);

        return () => {
            sub.remove();
            clearInterval(timer);
            void session.leavePage();
            setActivitySession(null);
        };
    }, []);

    useEffect(() => {
        sessionRef.current?.setPolicy(user?.activity ?? null);
    }, [user]);

    return children;
}
