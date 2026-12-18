/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Pure push registration: permission, Android channel, then a Firebase token.
 * Native modules are injected so `node --test` covers the result without
 * loading `@react-native-firebase/messaging`.
 */

export type TPushPlatform = 'ios' | 'android';

export interface IPushRegistrationResult {
    token: string;
    platform: TPushPlatform;
}

export interface IPushRegistrationDeps {
    platform: string;
    isDevice: boolean;
    setAndroidChannel: () => Promise<void>;
    getPermissionStatus: () => Promise<string>;
    requestPermission: () => Promise<string>;
    registerDeviceForRemoteMessages: () => Promise<void>;
    getToken: () => Promise<string>;
}

export async function registerForPushNotificationsWith(
    deps: IPushRegistrationDeps,
): Promise<IPushRegistrationResult | null> {
    if (deps.platform !== 'ios' && deps.platform !== 'android') {
        return null;
    }

    if (deps.platform === 'android') {
        await deps.setAndroidChannel();
    }

    if (!deps.isDevice) {
        return null;
    }

    let status = await deps.getPermissionStatus();
    if (status !== 'granted') {
        status = await deps.requestPermission();
    }
    if (status !== 'granted') {
        return null;
    }

    if (deps.platform === 'ios') {
        await deps.registerDeviceForRemoteMessages();
    }

    const token = await deps.getToken();
    if (typeof token !== 'string' || token === '') {
        return null;
    }

    return { token, platform: deps.platform };
}
