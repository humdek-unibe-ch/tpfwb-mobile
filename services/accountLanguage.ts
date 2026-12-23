/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * The account's language wins over the device's: a signed-in person reads the app in the language saved on
 * their account, as on the website. A guest's language follows the device (`matchLanguage`, F617).
 */

/** What `GET /auth/user-data` says about the person, as far as the language needs it. */
interface IAccountWithLanguage {
    id: string;
    language?: { id?: number | null; locale?: string | null } | null;
}

export interface IAccountLanguage {
    /** Person and language; the same key twice is the same answer, so it is applied once. */
    key: string;
    id: number;
    locale: string;
}

/**
 * The language to take over from a user-data answer, or `null` when there is none or it was applied before.
 * Applied once per person and saved language, so a language the person just picked in the app is never undone by
 * an answer that still names the old one, and a language saved on the website is taken over with the next answer.
 */
export function accountLanguageToAdopt(user: IAccountWithLanguage | null | undefined, appliedKey: string | null): IAccountLanguage | null {
    const id = user?.language?.id;
    const locale = user?.language?.locale;
    if (!user || typeof id !== 'number' || !locale) return null;
    const key = `${user.id}|${id}`;
    return key === appliedKey ? null : { key, id, locale };
}
