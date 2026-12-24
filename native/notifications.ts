/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Native push: permission and the Android channel through expo-notifications,
 * then the Firebase Cloud Messaging token (`@react-native-firebase/messaging`).
 * Expo push tokens are not requested. Registration with the backend is
 * `services/devicesService.ts`.
 */

import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { currentSystemText } from '@/services/systemTexts';
import * as Device from 'expo-device';
import { Platform } from 'react-native';
import {
    getMessaging,
    getToken,
    onNotificationOpenedApp,
    onTokenRefresh,
    getInitialNotification,
    registerDeviceForRemoteMessages,
} from '@react-native-firebase/messaging';

import { debugLogger } from '@/services/debugLogger';
import {
    registerForPushNotificationsWith,
    type IPushRegistrationResult,
} from '@/native/pushRegistration';

Notifications.setNotificationHandler({
    handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: true,
    }),
});

export type { IPushRegistrationResult };

/**
 * The messaging instance. Firebase 27 exposes the modular API only
 * (`getMessaging()`, not a default `messaging()` factory).
 */
function messaging() {
    return getMessaging();
}

export async function registerForPushNotifications(): Promise<IPushRegistrationResult | null> {
    try {
        return await registerForPushNotificationsWith({
            platform: Platform.OS,
            isDevice: Device.isDevice,
            setAndroidChannel: async () => {
                await Notifications.setNotificationChannelAsync('default', {
                    name: currentSystemText('mobile.notifications.default'),
                    importance: AndroidImportance.DEFAULT,
                    vibrationPattern: [0, 250, 250, 250],
                    lightColor: '#228be6',
                });
            },
            getPermissionStatus: async () => (await Notifications.getPermissionsAsync()).status,
            requestPermission: async () => (await Notifications.requestPermissionsAsync()).status,
            registerDeviceForRemoteMessages: async () => {
                await registerDeviceForRemoteMessages(messaging());
            },
            getToken: async () => getToken(messaging()),
        });
    } catch (error) {
        debugLogger.warn(
            `push registration failed: ${(error as Error).message}`,
            'notifications',
        );
        return null;
    }
}

export function subscribeTokenRefresh(onToken: (token: string) => void): () => void {
    return onTokenRefresh(messaging(), onToken);
}

export function subscribeNotificationOpened(
    onOpened: (message: { data?: Record<string, string> }) => void,
): () => void {
    return onNotificationOpenedApp(messaging(), (message) => {
        onOpened({ data: message.data as Record<string, string> | undefined });
    });
}

export async function readInitialPush(): Promise<{ data?: Record<string, string> } | null> {
    const initial = await getInitialNotification(messaging());
    if (!initial) {
        return null;
    }
    return { data: initial.data as Record<string, string> | undefined };
}

export function addForegroundNotificationListener(
    fn: (n: Notifications.Notification) => void,
): () => void {
    const sub = Notifications.addNotificationReceivedListener(fn);
    return () => sub.remove();
}
