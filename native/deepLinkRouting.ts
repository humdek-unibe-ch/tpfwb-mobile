/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Pure deep-link classification for the mobile app (issue #30).
 *
 * Kept free of any `expo-*` imports so it can be unit-tested under the repo's
 * `node --test` runner. `deepLinks.ts` parses the incoming URL with
 * `expo-linking` and feeds the resulting path here; this module decides how the
 * link should be routed:
 *
 *   - `auth`    → intentional **pre-auth** local parsing for the two seeded
 *                 activation/reset flows that must work before a session (and
 *                 often offline): `/validate/{token}` (32 hex) and
 *                 `/reset/{token}` (64 hex), plus the `/reset-password/{token}`
 *                 alias. This is NOT a general page router — patterns are
 *                 deliberately narrow (exact first segment + one token) so
 *                 arbitrary CMS parameterized routes (`/team/{record_id}`, …)
 *                 never classify as auth. The only captured value is `token`.
 *   - `keyword` → a single static segment (`/login`, `/home`): route straight
 *                 to the Expo Router screen for that keyword (no network).
 *   - `resolve` → anything deeper / parameterized (`/team/5`,
 *                 `/help/getting-started`): resolve the full path against the
 *                 DB-driven `page_routes` contract so the correct page keyword
 *                 and `route_params` are used instead of hardcoded slug parsing.
 *   - `none`    → empty path, nothing to route.
 */

export type DeepLinkPlan =
    | { kind: 'none' }
    | { kind: 'auth'; keyword: 'validate' | 'reset-password'; routeParams: { token: string } }
    | { kind: 'keyword'; keyword: string }
    | { kind: 'resolve'; path: string };

const VALIDATE_TOKEN = /^[0-9a-f]{32}$/i;
const RESET_TOKEN = /^[0-9a-f]{64}$/i;

/**
 * In `tpfwb://validate/<token>` the parser takes `validate` for the host; a web or Expo Go link has a real host.
 * Only Expo's own `exp`, `exps` and `exp+...`: a study's scheme may start with the same letters.
 */
export function deepLinkPath(link: { scheme: string | null; hostname: string | null; path: string | null }): string | null {
    const { scheme, hostname, path } = link;
    if (!scheme || !hostname || /^(https?|exps?|exp\+.*)$/i.test(scheme) || hostname === 'expo-development-client') {
        return path;
    }
    return path ? `${hostname}/${path}` : hostname;
}

/**
 * Classify an already-parsed deep-link path (the part after the scheme/host).
 * Leading slashes are tolerated; the function never throws.
 */
export function classifyDeepLink(rawPath: string | null | undefined): DeepLinkPlan {
    const segments = (rawPath ?? '').replace(/^\/+/, '').split('/').filter(Boolean);
    if (segments.length === 0) return { kind: 'none' };

    if (segments[0] === 'validate' && segments.length === 2 && VALIDATE_TOKEN.test(segments[1])) {
        return { kind: 'auth', keyword: 'validate', routeParams: { token: segments[1] } };
    }
    // Canonical reset link is `/reset/{token}`; `/reset-password/{token}` is an alias.
    if (
        (segments[0] === 'reset' || segments[0] === 'reset-password') &&
        segments.length === 2 &&
        RESET_TOKEN.test(segments[1])
    ) {
        return { kind: 'auth', keyword: 'reset-password', routeParams: { token: segments[1] } };
    }

    if (segments.length === 1) {
        return { kind: 'keyword', keyword: segments[0] };
    }

    return { kind: 'resolve', path: '/' + segments.join('/') };
}
