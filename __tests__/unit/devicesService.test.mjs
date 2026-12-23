/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Device register and remove (P10-A3). The HTTP client is a double.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { registerDevice, removeDevice } from '../../services/devicesService.ts';
import { DEVICE_ROUTES, registerDeviceBody } from '../../services/devicesRequests.ts';

test('register, remove', async () => {
    const posts = [];
    const http = {
        post: async (url, body) => {
            posts.push({ url, body });
            return {};
        },
    };
    const identity = {
        appId: 'com.tpfwb.dev',
        deviceName: 'qa-phone',
        osVersion: '17.0',
        appVersion: '0.1.0',
    };

    await registerDevice('fcm-qa', 'ios', http, identity);
    await removeDevice('fcm-qa', http);

    assert.equal(posts[0].url, DEVICE_ROUTES.register);
    assert.match(posts[0].url, /\/auth\/devices$/);
    assert.equal(posts[0].body.app_id, 'com.tpfwb.dev');
    assert.equal(posts[0].body.token, 'fcm-qa');
    assert.equal(posts[0].body.platform, 'ios');
    assert.equal(posts[1].url, DEVICE_ROUTES.remove);
    assert.match(posts[1].url, /\/auth\/devices\/remove$/);
    assert.deepEqual(posts[1].body, { token: 'fcm-qa' });

    const body = registerDeviceBody('fcm-qa', 'android', identity);
    assert.equal(body.app_id, identity.appId);
});
