/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Which branches of the drawer menu are open. The branch of the current page opens on navigation;
 * after that every branch, this one included, opens and closes as the person taps it.
 */
export interface IDrawerExpansion {
    /** The navigation the trail was last opened for. */
    trailKey: string;
    expandedIds: ReadonlySet<number>;
}

/** Names one navigation: the path, and the trail (it can arrive after the path, with the menu). */
export function drawerTrailKey(pathname: string, trailIds: ReadonlySet<number>): string {
    return `${pathname}|${[...trailIds].join(',')}`;
}

export function openTrail(expandedIds: ReadonlySet<number>, trailIds: ReadonlySet<number>, trailKey: string): IDrawerExpansion {
    return { trailKey, expandedIds: new Set([...expandedIds, ...trailIds]) };
}

export function toggleBranch(expansion: IDrawerExpansion, id: number): IDrawerExpansion {
    const expandedIds = new Set(expansion.expandedIds);
    if (!expandedIds.delete(id)) {
        expandedIds.add(id);
    }
    return { ...expansion, expandedIds };
}
