/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Guest language matching (F617). Kept free of the API client so Jest can load it
 * without React Native.
 */

import type { ILanguagePreference } from '@tpfwb/shared';

/** A language row of `GET /languages`: the preference fields plus `isDefault` (D261). */
type TLanguageRow = ILanguagePreference & { isDefault?: boolean };

/**
 * The language a locale should use: exact locale (case-insensitive), then the
 * first language with the same base (`de` of `de-CH`), else the `isDefault`
 * language, else `null`. Same order as the web SSR matcher.
 */
export function matchLanguage(locale: string, languages: readonly ILanguagePreference[]): ILanguagePreference | null {
    if (languages.length === 0) return null;
    const lower = locale.toLowerCase();
    const exact = languages.find((language) => language.locale.toLowerCase() === lower);
    if (exact) return exact;
    const base = lower.split('-')[0];
    const byBase = languages.find((language) => language.locale.toLowerCase().split('-')[0] === base);
    if (byBase) return byBase;
    return languages.find((language) => (language as TLanguageRow).isDefault === true) ?? null;
}
