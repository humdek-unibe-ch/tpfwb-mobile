/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Open screens: a sheet is above a route; a later route is above an earlier one.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { createScreenStack } from '../../services/screenStack.ts';

test('a sheet is above a route, a later route above an earlier one', () => {
    const screens = createScreenStack();
    screens.set('home', 'route', 1);
    screens.set('b', 'sheet', 2);
    screens.set('c', 'route', 3);
    assert.equal(screens.top(), 2);
    screens.set('home', 'route', 4);
    assert.equal(screens.top(), 2);
    screens.remove('b');
    assert.equal(screens.top(), 3);
    screens.remove('c');
    assert.equal(screens.top(), 4);
});
