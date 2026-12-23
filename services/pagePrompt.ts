/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * The `prompt` query of the page that is on screen (F421). `pagePrompt()`
 * answers the prompt of the top screen when it is a public id; each page
 * screen sets its own key and layer.
 */

import { isPublicId } from '@tpfwb/shared';

import { createScreenStack, type TScreenLayer } from '@/services/screenStack';

let screens = createScreenStack<string | null>();

export function setPagePrompt(screenKey: string, layer: TScreenLayer, value: string | null | undefined): void {
    const prompt = typeof value === 'string' && isPublicId(value) ? value : null;
    screens.set(screenKey, layer, prompt);
}

export function clearPagePrompt(screenKey: string): void {
    screens.remove(screenKey);
}

export function pagePrompt(): string | null {
    return screens.top();
}

/** Test helper: forget every prompt. */
export function resetPagePrompt(): void {
    screens = createScreenStack<string | null>();
}
