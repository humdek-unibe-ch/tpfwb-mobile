/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * The app's built-in labels are system texts (task `2026-12-04-text-store`): the server answers every `mobile.*`
 * text in the request language (`GET /texts/mobile`, admin overrides included), and the generated English of
 * `@tpfwb/shared` (`SYSTEM_TEXT_DEFAULTS`) shows until that answer is there. A `texts` sync tag reads them again.
 *
 * Pure (no request, no React), so `node --test` covers the key, the options and the resolution; the request is
 * `fetchSystemTexts` (`systemTextsService.ts`), the context is `providers/SystemTextsProvider.tsx`.
 */
import { resolveSystemText, type ISystemTextsResponse, type TMobileSystemTextKey } from '@tpfwb/shared';

/** Root of the cached system texts; the `texts` sync tag invalidates it. */
export const SYSTEM_TEXTS_ROOT = 'system-texts';

/**
 * `['system-texts', 'mobile', languageId, server, locale]`. The server and the locale are in the key because the
 * cache is persisted: another server has other texts, and without a chosen language the server answers in the
 * locale's language (`Accept-Language`).
 */
export function systemTextsQueryKey(
    languageId: number | null,
    serverUrl: string | null,
    locale: string | null,
): readonly unknown[] {
    return [SYSTEM_TEXTS_ROOT, 'mobile', languageId, serverUrl ?? 'no-server', locale] as const;
}

/** The query of the system texts: read once per key and kept until a `texts` tag or a language change. */
export function systemTextsQueryOptions(
    languageId: number | null,
    serverUrl: string | null,
    locale: string | null,
    fetcher: (languageId: number | null) => Promise<ISystemTextsResponse>,
): {
    queryKey: readonly unknown[];
    queryFn: () => Promise<ISystemTextsResponse>;
    staleTime: number;
} {
    return {
        queryKey: systemTextsQueryKey(languageId, serverUrl, locale),
        queryFn: () => fetcher(languageId),
        staleTime: Infinity,
    };
}

/** The text of `key`: the server's, else the generated English, else the key; `{{name}}` filled from `params`. */
export type TSystemText = (key: TMobileSystemTextKey, params?: Readonly<Record<string, string | number>>) => string;

/** A {@link TSystemText} over the texts of one answer (none yet: the generated English). */
export function systemTextOf(texts: Readonly<Record<string, string>> | null | undefined): TSystemText {
    return (key, params) => resolveSystemText(texts, key, params);
}

let currentTexts: Readonly<Record<string, string>> | null = null;

/** The provider's current answer, for readers outside React (the plugin host's `text`). Not a second cache. */
export function setCurrentSystemTexts(texts: Readonly<Record<string, string>> | null): void {
    currentTexts = texts;
}

/**
 * Any key of the current answer, a plugin's `<pluginId>.<key>` included: the server's text, else the generated
 * English of a core key, else the key itself.
 */
export function currentSystemText(key: string, params?: Readonly<Record<string, string | number>>): string {
    return resolveSystemText(currentTexts, key, params);
}
