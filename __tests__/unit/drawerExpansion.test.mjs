/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
import test from 'node:test';
import assert from 'node:assert/strict';

import { drawerTrailKey, openTrail, toggleBranch } from '../../services/drawerExpansion.ts';

const trail = new Set([1, 2]);

test('the branch of the current page opens and can be closed again', () => {
    const opened = openTrail(new Set(), trail, drawerTrailKey('/team', trail));
    assert.deepEqual([...opened.expandedIds], [1, 2]);

    const closed = toggleBranch(opened, 1);
    assert.deepEqual([...closed.expandedIds], [2]);
    assert.equal(closed.trailKey, drawerTrailKey('/team', trail), 'no new navigation, so nothing opens it again');
    assert.deepEqual([...toggleBranch(closed, 1).expandedIds], [2, 1]);
});

test('another page of the same branch is a new navigation and keeps the other open branches', () => {
    assert.notEqual(drawerTrailKey('/team', trail), drawerTrailKey('/team/people', trail));
    const other = toggleBranch(openTrail(new Set(), trail, 'a'), 9);
    assert.deepEqual([...openTrail(other.expandedIds, new Set([5]), 'b').expandedIds], [1, 2, 9, 5]);
});
