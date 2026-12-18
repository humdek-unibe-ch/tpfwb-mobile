/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Which open screen is on top. A sheet stands above every route; among screens
 * of the same layer the last one set is on top. Pure, no React import.
 */

export type TScreenLayer = 'route' | 'sheet';

export interface IScreenStack<T> {
    set(key: string, layer: TScreenLayer, value: T): void;
    remove(key: string): void;
    top(): T | null;
}

interface IScreenEntry<T> {
    layer: TScreenLayer;
    value: T;
}

export function createScreenStack<T>(): IScreenStack<T> {
    const entries = new Map<string, IScreenEntry<T>>();

    return {
        set(key: string, layer: TScreenLayer, value: T): void {
            const known = entries.get(key);
            if (known) {
                known.layer = layer;
                known.value = value;
                return;
            }
            entries.set(key, { layer, value });
        },
        remove(key: string): void {
            entries.delete(key);
        },
        top(): T | null {
            let lastSheet: T | undefined;
            let lastRoute: T | undefined;
            let hasSheet = false;
            let hasRoute = false;
            for (const entry of entries.values()) {
                if (entry.layer === 'sheet') {
                    lastSheet = entry.value;
                    hasSheet = true;
                } else {
                    lastRoute = entry.value;
                    hasRoute = true;
                }
            }
            if (hasSheet) {
                return lastSheet as T;
            }
            if (hasRoute) {
                return lastRoute as T;
            }
            return null;
        },
    };
}
