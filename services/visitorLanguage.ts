/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Every visitor request carries the chosen `language_id`, so the server answers its texts and messages in the
 * person's language (task `2026-12-04-text-store`). Admin calls (`/admin/`) do not, and a request that already names
 * a language keeps it. Used by the shared API client's request interceptor and by the raw auth calls of
 * `authService` (sign-in, register, password reset), which do not go through that client.
 */
import { useLanguageStore } from '@/stores/languageStore';

/** `params` with the visitor's `language_id` added when the request to `url` needs it and a language is chosen. */
export function withVisitorLanguage<TParams extends object>(
    url: string | undefined,
    params: TParams | undefined,
): TParams | (TParams & { language_id: number }) | undefined {
    if (url?.includes('/admin/')) return params;
    if (url?.includes('language_id=')) return params;
    if ((params as { language_id?: unknown } | undefined)?.language_id !== undefined) return params;
    const languageId = useLanguageStore.getState().languageId;
    if (typeof languageId !== 'number') return params;
    return { ...(params ?? ({} as TParams)), language_id: languageId };
}
