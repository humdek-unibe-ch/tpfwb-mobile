/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/** Utilities for the dev server picker. */

import axios from 'axios';
import { ENDPOINTS } from '@tpfwb/shared';

import { buildMobileClientHeaders } from '@/services/clientHeaders';
import { handleClientUpdateError } from '@/services/clientUpdate';

export interface IServerSelectionOption {
    label: string;
    url: string;
}

export function normalizeServerUrlInput(input: string): string {
    const trimmed = input.trim();
    if (!trimmed) return '';

    const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const parsed = new URL(withScheme);

    const cmsApiIndex = parsed.pathname.indexOf('/cms-api/v1');
    if (cmsApiIndex >= 0) {
        parsed.pathname = parsed.pathname.slice(0, cmsApiIndex) || '/';
        parsed.search = '';
        parsed.hash = '';
    }

    return parsed.toString().replace(/\/+$/, '');
}

export function canonicalizeLoopbackHost(url: string, preferredHost: 'localhost' | '127.0.0.1' = 'localhost'): string {
    const parsed = new URL(url);
    const normalizedHost = parsed.hostname.toLowerCase();
    if (!['localhost', '127.0.0.1', '::1', '[::1]'].includes(normalizedHost)) {
        return parsed.toString().replace(/\/+$/, '');
    }

    parsed.hostname = preferredHost;

    return parsed.toString().replace(/\/+$/, '');
}

export function looksLikeWebFrontendUrl(url: string): boolean {
    try {
        const parsed = new URL(normalizeServerUrlInput(url));
        return parsed.port === '3000';
    } catch {
        return false;
    }
}

export async function checkSelectedServer(baseURL: string): Promise<{ ok: true; baseURL: string }> {
    try {
        await axios.get(`${baseURL}${ENDPOINTS.LANGUAGES}`, {
            headers: {
                Accept: 'application/json',
                ...buildMobileClientHeaders(),
            },
            timeout: 7_000,
        });
    } catch (e) {
        handleClientUpdateError(e);
        throw e;
    }
    // Return a non-undefined value so TanStack Query v5 accepts it
    // (`useQuery` rejects `undefined` because it cannot tell "not loaded
    // yet" from "loaded a void value" otherwise).
    return { ok: true, baseURL };
}
