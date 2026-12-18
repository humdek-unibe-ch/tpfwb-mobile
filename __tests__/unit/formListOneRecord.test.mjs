/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * One-record data views on mobile: when to draw a single record and which not-found text to show (P6-A5).
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { notFoundText, showsOneRecord } from '../../components/styles/composite/FormList/FormList.logic.ts';

/** The state example of the brief (section 3), reduced to what `showsOneRecord` / `notFoundText` read. */
const recordState = {
    list: {
        section_id: 41,
        key: 'list',
        style: 'data-view',
        layout: 'custom',
        view_mode: 'record',
        has_template: true,
        labels: {
            empty: 'Nothing to show yet.',
            search: 'Search',
            not_found: 'This article is not available.',
            export: 'Export CSV',
        },
    },
    capabilities: {
        create: false,
        search: false,
        history: false,
        quick_actions: [],
        export: false,
        language_preview: false,
    },
    rows: [{ record_id: '3f2b8c1e-9d4a-4b7e-8f21-0c6d5a4e3b19', sections: [] }],
    pagination: { page: 1, page_size: 1, total: 1, total_pages: 1 },
    selected: null,
};

test('one record', () => {
    assert.equal(showsOneRecord(recordState), true);
    assert.equal(notFoundText(recordState), 'This article is not available.');
});

test('not there', () => {
    const missing = { ...recordState, rows: [] };
    assert.equal(showsOneRecord(missing), true);
    assert.equal(notFoundText(missing), 'This article is not available.');
});

test('a list', () => {
    const list = {
        ...recordState,
        list: { ...recordState.list, view_mode: 'list' },
    };
    assert.equal(showsOneRecord(list), false);
});
