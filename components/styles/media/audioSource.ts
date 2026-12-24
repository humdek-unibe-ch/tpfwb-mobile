/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
interface ISource {
    /** The key the editor's help names. */
    source?: unknown;
    src?: unknown;
}

/**
 * The address of the first source of an `audio` section. The field arrives as the JSON text the editor
 * typed, or as a list; anything else has no source.
 */
export function firstAudioSource(content: unknown): string | undefined {
    let list: unknown = content;
    if (typeof content === 'string') {
        try {
            list = JSON.parse(content);
        } catch {
            return undefined;
        }
    }
    const first = Array.isArray(list) ? (list[0] as ISource | null | undefined) : undefined;
    const address = first?.source || first?.src;
    return typeof address === 'string' && address !== '' ? address : undefined;
}
