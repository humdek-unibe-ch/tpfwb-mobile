/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
import { getRateLimitRetryAfter } from '@tpfwb/shared';

import { handleClientUpdateError } from '@/services/clientUpdate';

export type TAuthFailure =
    /** Backend 429 from the brute-force limiter; `retryAfter` in seconds. */
    | { kind: 'rate-limited'; retryAfter: number }
    /**
     * The server's `message` (empty when the answer carried none: the screen shows its own CMS fallback), and the
     * `data.errors[].message` of each input the server refused, by its `field`.
     */
    | { kind: 'error'; message: string; fieldErrors: Record<string, string> };

interface IErrorAnswer {
    message?: unknown;
    data?: { errors?: unknown } | null;
}

function errorAnswerOf(error: unknown): IErrorAnswer | null {
    const data = (error as { response?: { data?: unknown } } | null | undefined)?.response?.data;
    return typeof data === 'object' && data !== null ? data : null;
}

/**
 * The text to show for a refused request: the server's `message` (in the caller's language), else `fallback`.
 * Never the code in `error` and never Axios' "Request failed with status code ...".
 */
export function apiErrorText(error: unknown, fallback: string): string {
    const message = errorAnswerOf(error)?.message;
    return typeof message === 'string' && message !== '' ? message : fallback;
}

/** The `data.errors[].message` of a refused request by `field`; the first message of a field wins. */
export function apiFieldErrors(error: unknown): Record<string, string> {
    const errors = errorAnswerOf(error)?.data?.errors;
    const byField: Record<string, string> = {};
    if (!Array.isArray(errors)) return byField;
    for (const entry of errors as { field?: unknown; message?: unknown }[]) {
        if (typeof entry?.field !== 'string' || typeof entry.message !== 'string' || entry.message === '') continue;
        byField[entry.field] ??= entry.message;
    }
    return byField;
}

/**
 * Turn an error thrown by an auth request into the result the auth screens
 * render: a backend `429` becomes `rate-limited` (so the CMS
 * `alert_rate_limited` text is shown), anything else the server's message and field errors.
 * A 426 also enters the blocking update-required state.
 */
export function authFailure(e: unknown): TAuthFailure {
    handleClientUpdateError(e);
    const retryAfter = getRateLimitRetryAfter(e);
    if (retryAfter !== null) return { kind: 'rate-limited', retryAfter };

    return { kind: 'error', message: apiErrorText(e, ''), fieldErrors: apiFieldErrors(e) };
}
