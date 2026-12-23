/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * List state URLs carry a record as a public id (D313).
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { ENDPOINTS } from '@tpfwb/shared';

import { formListStateUrl } from '../../services/formListUrl.ts';
import { parseListFileHref } from '../../services/listFileLink.ts';

const RECORD = '3f2b8c1e-9d4a-4b7e-8f21-0c6d5a4e3b19';

test('public record id', () => {
    assert.equal(
        formListStateUrl(9, { pageId: 4, listQuery: '', route: { record_id: RECORD } }),
        `${ENDPOINTS.LISTS.STATE(9)}?page_id=4&route%5Brecord_id%5D=${RECORD}`,
    );
    const href = parseListFileHref(`/lists/12/records/${RECORD}/files/doc?page_id=5&index=1`);
    assert.equal(href?.recordId, RECORD);
    assert.equal(parseListFileHref('/lists/12/records/34/files/doc?page_id=5&index=1'), null);
});
