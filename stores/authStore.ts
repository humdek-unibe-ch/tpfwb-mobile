/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Auth state. The access token is held in memory only; the refresh
 * token lives in `expo-secure-store` (mobile) or `localStorage` (web,
 * dev preview only). Logout clears both.
 */

import { create } from 'zustand';

import type { TSessionUser } from '@/services/authSessionPersistence';

interface IAuthState {
    accessToken: string | null;
    user: TSessionUser | null;
    bootstrapped: boolean;
    setSession: (accessToken: string, user: TSessionUser) => void;
    setUser: (user: TSessionUser | null) => void;
    setAccessToken: (accessToken: string | null) => void;
    setBootstrapped: (b: boolean) => void;
    clear: () => void;
}

export const useAuthStore = create<IAuthState>((set) => ({
    accessToken: null,
    user: null,
    bootstrapped: false,
    setSession: (accessToken, user) => set({ accessToken, user }),
    setUser: (user) => set({ user }),
    setAccessToken: (accessToken) => set({ accessToken }),
    setBootstrapped: (b) => set({ bootstrapped: b }),
    // Clear the session (access token + user) only. `bootstrapped` is the
    // one-shot "initial auth resolved for this server" lifecycle flag and is
    // deliberately preserved: a mid-session 401 / refresh failure must NOT
    // re-trigger the auth bootstrap, otherwise the gated Stack remounts and the
    // page query refetches in an infinite loop instead of the screen redirecting
    // to login. Only an explicit server switch resets it (see AuthProvider /
    // clearAuthSession({ resetBootstrap: true })).
    clear: () => set({ accessToken: null, user: null }),
}));
