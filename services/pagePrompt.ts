/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * The `prompt` query of the page that is on screen (F421). `pagePrompt()`
 * answers the current value when it is a public id; the page screen sets it.
 */

import { isPublicId } from '@tpfwb/shared';

let currentPrompt: string | null = null;

export function setCurrentPagePrompt(value: string | null | undefined): void {
    if (typeof value === 'string' && isPublicId(value)) {
        currentPrompt = value;
        return;
    }
    currentPrompt = null;
}

export function pagePrompt(): string | null {
    return currentPrompt;
}

/** Test helper: forget the last prompt. */
export function resetPagePrompt(): void {
    currentPrompt = null;
}
