/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/** The spoken name of a play button: what it does first (WCAG 2.5.3), then what it plays. */
export function playButtonName(action: string, alt: string | null | undefined): string {
    const description = alt?.trim();
    return description ? `${action}: ${description}` : action;
}
