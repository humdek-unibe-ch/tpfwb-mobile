/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Native Firebase token (P10-A3, P10-A4). Messaging is a double: the unit
 * runner cannot load the native module.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { registerForPushNotificationsWith } from '../../native/pushRegistration.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const read = (path) => readFileSync(join(ROOT, path), 'utf8');

function deps(overrides = {}) {
    const calls = { channel: 0, registerIos: 0, getToken: 0, expo: 0 };
    const base = {
        platform: 'android',
        isDevice: true,
        setAndroidChannel: async () => {
            calls.channel += 1;
        },
        getPermissionStatus: async () => 'granted',
        requestPermission: async () => 'granted',
        registerDeviceForRemoteMessages: async () => {
            calls.registerIos += 1;
        },
        getToken: async () => {
            calls.getToken += 1;
            return 'fcm-qa';
        },
        getExpoPushTokenAsync: async () => {
            calls.expo += 1;
            return 'expo';
        },
        ...overrides,
    };
    return { deps: base, calls };
}

test('native token', async () => {
    const { deps: d, calls } = deps();
    const result = await registerForPushNotificationsWith(d);
    assert.deepEqual(result, { token: 'fcm-qa', platform: 'android' });
    assert.equal(calls.getToken, 1);
    assert.equal(calls.expo, 0);
    assert.equal(calls.channel, 1);
    assert.equal(calls.registerIos, 0);
});

test('iOS registers the device for remote messages before the token', async () => {
    const { deps: d, calls } = deps({ platform: 'ios' });
    const result = await registerForPushNotificationsWith(d);
    assert.deepEqual(result, { token: 'fcm-qa', platform: 'ios' });
    assert.equal(calls.registerIos, 1);
    assert.equal(calls.channel, 0);
});

test('a denied permission returns null and never asks Firebase', async () => {
    const { deps: d, calls } = deps({
        getPermissionStatus: async () => 'denied',
        requestPermission: async () => 'denied',
    });
    assert.equal(await registerForPushNotificationsWith(d), null);
    assert.equal(calls.getToken, 0);
});

test('the native notifications module asks Firebase, never an Expo push token', () => {
    const source = read('native/notifications.ts');
    assert.match(source, /getToken\(/);
    assert.match(source, /registerDeviceForRemoteMessages\(/);
    assert.doesNotMatch(source, /getExpoPushTokenAsync/);
    const bootstrap = read('providers/NativeBootstrap.tsx');
    assert.match(bootstrap, /subscribeTokenRefresh/);
    assert.match(bootstrap, /subscribeNotificationOpened/);
    assert.match(bootstrap, /readInitialPush/);
    assert.match(bootstrap, /registerDevice\(/);
});
