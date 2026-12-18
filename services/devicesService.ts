/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Register and remove this device's Firebase token with the backend, and
 * report a tapped push. Failures are logged, never swallowed without a line.
 */

import { debugLogger } from '@/services/debugLogger';
import {
    DEVICE_ROUTES,
    notificationOpenedBody,
    registerDeviceBody,
    removeDeviceBody,
    type IDeviceIdentity,
} from '@/services/devicesRequests';

export interface IDevicesHttp {
    post(url: string, body: unknown): Promise<unknown>;
}

async function defaultHttp(): Promise<IDevicesHttp> {
    const { getApiClient } = await import('@/services/apiClient');
    return {
        post: (url, body) => getApiClient().post(url, body),
    };
}

async function defaultIdentity(): Promise<IDeviceIdentity> {
    const Application = await import('expo-application');
    const Device = await import('expo-device');
    return {
        appId: Application.applicationId ?? 'com.tpfwb.dev',
        deviceName: Device.deviceName,
        osVersion: Device.osVersion,
    };
}

export async function registerDevice(
    token: string,
    platform: 'ios' | 'android',
    http?: IDevicesHttp,
    identity?: IDeviceIdentity,
): Promise<void> {
    try {
        const client = http ?? (await defaultHttp());
        const device = identity ?? (await defaultIdentity());
        await client.post(DEVICE_ROUTES.register, registerDeviceBody(token, platform, device));
    } catch (error) {
        debugLogger.warn(
            `device register failed: ${(error as Error).message}`,
            'devicesService',
        );
    }
}

export async function removeDevice(token: string, http?: IDevicesHttp): Promise<void> {
    try {
        const client = http ?? (await defaultHttp());
        await client.post(DEVICE_ROUTES.remove, removeDeviceBody(token));
    } catch (error) {
        debugLogger.warn(
            `device remove failed: ${(error as Error).message}`,
            'devicesService',
        );
    }
}

export async function reportNotificationOpened(job: string, http?: IDevicesHttp): Promise<void> {
    try {
        const client = http ?? (await defaultHttp());
        await client.post(DEVICE_ROUTES.opened, notificationOpenedBody(job));
    } catch (error) {
        debugLogger.warn(
            `notification opened report failed: ${(error as Error).message}`,
            'devicesService',
        );
    }
}
