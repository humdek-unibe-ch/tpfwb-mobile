/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Section wrapper for activity clicks. Native: touch start/end/cancel.
 * Web: `onClickCapture`. Handlers never claim the touch.
 */

import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { Platform, View, type ViewInstance } from 'react-native';

import { createActivityTapController } from '@/components/renderer/activityTap';
import { getActivitySession } from '@/services/activitySession';

interface IActivityTapWrapperProps {
    sectionId: number;
    trackClicks: boolean;
    children: ReactNode;
}

export function ActivityTapWrapper({
    sectionId,
    trackClicks,
    children,
}: IActivityTapWrapperProps): React.ReactElement {
    const controller = useMemo(
        () =>
            createActivityTapController(() => {
                void getActivitySession()?.queueClick(sectionId);
            }),
        [sectionId],
    );
    const startRef = useRef(controller);
    const hostRef = useRef<ViewInstance | null>(null);

    // react-native-web View forwards `onClick` and drops `onClickCapture`
    // (`forwardedProps.clickProps`). A capture listener on the host node is the
    // browser click the brief names.
    useEffect(() => {
        if (Platform.OS !== 'web' || !trackClicks) {
            return undefined;
        }
        const node = hostRef.current as unknown as {
            addEventListener?: (type: string, listener: () => void, capture: boolean) => void;
            removeEventListener?: (type: string, listener: () => void, capture: boolean) => void;
        } | null;
        if (!node?.addEventListener || !node.removeEventListener) {
            return undefined;
        }
        const onClickCapture = (): void => {
            void getActivitySession()?.queueClick(sectionId);
        };
        node.addEventListener('click', onClickCapture, true);
        return () => {
            node.removeEventListener?.('click', onClickCapture, true);
        };
    }, [sectionId, trackClicks]);

    if (!trackClicks) {
        return <>{children}</>;
    }

    if (Platform.OS === 'web') {
        return (
            <View ref={hostRef}>
                {children}
            </View>
        );
    }

    return (
        <View
            onTouchStart={(event) => {
                startRef.current.start({
                    x: event.nativeEvent.pageX,
                    y: event.nativeEvent.pageY,
                });
            }}
            onTouchEnd={(event) => {
                startRef.current.end({
                    x: event.nativeEvent.pageX,
                    y: event.nativeEvent.pageY,
                });
            }}
            onTouchCancel={() => {
                startRef.current.cancel();
            }}
        >
            {children}
        </View>
    );
}
