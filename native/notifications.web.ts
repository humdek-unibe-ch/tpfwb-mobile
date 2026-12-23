/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Web no-op implementation for native push notifications.
 *
 * Keeping this module free of `expo-notifications` and Firebase is intentional:
 * importing those packages on web installs unsupported listeners as a module
 * side effect, even when the app never calls the registration helpers.
 */

export type TPushPlatform = 'ios' | 'android';

export interface IPushRegistrationResult {
    token: string;
    platform: TPushPlatform;
}

export async function registerForPushNotifications(): Promise<null> {
    return null;
}

export function subscribeTokenRefresh(_onToken: (token: string) => void): () => void {
    return () => undefined;
}

export function subscribeNotificationOpened(
    _onOpened: (message: { data?: Record<string, string> }) => void,
): () => void {
    return () => undefined;
}

export async function readInitialPush(): Promise<null> {
    return null;
}

export function addForegroundNotificationListener(
    _listener: (notification: unknown) => void,
): () => void {
    return () => undefined;
}

export function addNotificationResponseListener(
    _listener: (response: unknown) => void,
): () => void {
    return () => undefined;
}
