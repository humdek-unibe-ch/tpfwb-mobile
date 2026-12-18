/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * A click is a completed tap: the touch ends within 10 px of its start and is
 * not cancelled. A scroll or a cancelled touch is not a click.
 */

export const ACTIVITY_TAP_SLOP_PX = 10;

export interface IActivityTapPoint {
    x: number;
    y: number;
}

export function isCompletedActivityTap(
    start: IActivityTapPoint | null,
    end: IActivityTapPoint | null,
    cancelled: boolean,
): boolean {
    if (cancelled || start === null || end === null) {
        return false;
    }
    return (
        Math.abs(end.x - start.x) <= ACTIVITY_TAP_SLOP_PX &&
        Math.abs(end.y - start.y) <= ACTIVITY_TAP_SLOP_PX
    );
}

export function createActivityTapController(onClick: () => void) {
    let start: IActivityTapPoint | null = null;
    return {
        start(point: IActivityTapPoint): void {
            start = point;
        },
        end(point: IActivityTapPoint): void {
            if (isCompletedActivityTap(start, point, false)) {
                onClick();
            }
            start = null;
        },
        cancel(): void {
            start = null;
        },
    };
}

export function activitySwitchVisible(choice: string | null | undefined): boolean {
    return choice === 'opt_in' || choice === 'opt_out';
}
