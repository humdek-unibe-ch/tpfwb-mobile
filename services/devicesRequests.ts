/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Bodies of the device and notification-opened requests. Pure, so the unit
 * tests can assert the exact payload without the axios client.
 */

import {
    ENDPOINTS,
    type INotificationOpenedRequest,
    type IRegisterDeviceRequest,
    type IRemoveDeviceRequest,
} from '@tpfwb/shared';

import { APP_RELEASE_VERSION } from '@/services/clientHeaders';

export interface IDeviceIdentity {
    appId: string;
    deviceName?: string | null;
    osVersion?: string | null;
    appVersion?: string;
}

export function registerDeviceBody(
    token: string,
    platform: 'ios' | 'android',
    identity: IDeviceIdentity,
): IRegisterDeviceRequest {
    const body: IRegisterDeviceRequest = {
        token,
        platform,
        app_id: identity.appId,
        app_version: identity.appVersion ?? APP_RELEASE_VERSION,
    };
    if (identity.deviceName) {
        body.device_name = identity.deviceName;
    }
    if (identity.osVersion) {
        body.os_version = identity.osVersion;
    }
    return body;
}

export function removeDeviceBody(token: string): IRemoveDeviceRequest {
    return { token };
}

export function notificationOpenedBody(job: string): INotificationOpenedRequest {
    return { job };
}

export const DEVICE_ROUTES = {
    register: ENDPOINTS.AUTH.DEVICES,
    remove: ENDPOINTS.AUTH.DEVICES_REMOVE,
    opened: ENDPOINTS.NOTIFICATIONS.OPENED,
} as const;
