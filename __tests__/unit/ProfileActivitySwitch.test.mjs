/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Profile activity switch (P10-A7). Choice `none` hides it; `opt_in` shows it
 * and a press sends `{ share: true }`.
 *
 * Profile is a React Native screen; the visibility rule and the preference
 * request are tested here, and the screen source names the switch.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { activitySwitchVisible } from '../../components/renderer/activityTap.ts';
import { saveActivityPreference } from '../../services/activityService.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const read = (path) => readFileSync(join(ROOT, path), 'utf8');

test('the switch is hidden for choice none and shown for opt_in', () => {
    assert.equal(activitySwitchVisible('none'), false);
    assert.equal(activitySwitchVisible('opt_in'), true);
    assert.equal(activitySwitchVisible('opt_out'), true);
});

test('a press sends {share: true}', async () => {
    const puts = [];
    await saveActivityPreference(true, {
        post: async () => ({ status: 200 }),
        put: async (url, body) => {
            puts.push({ url, body });
            return { data: { data: { tracked: true, kinds: { page_view: true, click: false }, choice: 'opt_in', share: true } } };
        },
    });
    assert.equal(puts.length, 1);
    assert.match(puts[0].url, /\/auth\/user\/activity-preference$/);
    assert.deepEqual(puts[0].body, { share: true });
});

test('Profile shows the activity switch and reads the style fields', () => {
    const profile = read('components/styles/auth/Profile.tsx');
    assert.match(profile, /ProfileActivitySwitch/);
    assert.match(profile, /activity_share_label/);
    assert.match(profile, /activity_share_description/);
    const sw = read('components/styles/auth/ProfileActivitySwitch.tsx');
    assert.match(sw, /activitySwitchVisible/);
    assert.match(sw, /saveActivityPreference/);
});

test('the switch stands beside its label', () => {
    const sw = read('components/styles/auth/ProfileActivitySwitch.tsx');
    assert.match(sw, /flexDirection: 'row'/);
    assert.match(sw, /justifyContent: 'space-between'/);
});

