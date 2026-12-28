/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * A send whose answer is lost is tried again with the same submission key.
 * Values changed between the tries are then saved as a change of that record.
 * A successful submit starts a new key.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { buildSubmitRequest, buildUpdateRequest } from '../services/formRequests.ts';
import { failureOf } from '../services/formResults.ts';
import {
    changeOfCreated,
    keepAfterUnsure,
    shouldSaveAsChange,
    startAttempt,
    submissionFingerprint,
} from '../services/submissionKey.ts';

const RECORD_ID = '3f2b8c1e-9d4a-4b7e-8f21-0c6d5a4e3b19';
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function createBody(name, key) {
    return {
        section_id: 12,
        page_id: 4,
        form_data: { name },
        submission_key: key,
    };
}

test('keeps the key after a lost answer', () => {
    let attempt = startAttempt();
    assert.match(attempt.key, UUID_V4);
    const firstPayload = createBody('Ada', attempt.key);
    const first = buildSubmitRequest(firstPayload);
    const lost = failureOf(new Error('Network Error'));
    assert.equal(lost.kind, 'error');
    assert.equal(lost.unsure, true);
    attempt = keepAfterUnsure(attempt, submissionFingerprint(firstPayload));

    const second = buildSubmitRequest(createBody('Ada', attempt.key));
    assert.equal(first.body.kind, 'json');
    assert.equal(second.body.kind, 'json');
    assert.equal(first.body.data.submission_key, second.body.data.submission_key);
});

test('saves changed values as a change', () => {
    let attempt = startAttempt();
    const firstPayload = createBody('Ada', attempt.key);
    const lost = failureOf(new Error('Network Error'));
    assert.equal(lost.unsure, true);
    attempt = keepAfterUnsure(attempt, submissionFingerprint(firstPayload));

    const changed = createBody('Grace', attempt.key);
    const now = submissionFingerprint(changed);
    const repeated = { record_id: RECORD_ID, version: 1, repeated: true };
    assert.equal(shouldSaveAsChange(attempt, now, repeated), true);

    const update = buildUpdateRequest({
        section_id: 12,
        page_id: 4,
        form_data: { name: 'Grace' },
        update_based_on: { record_id: RECORD_ID },
        expected_version: 1,
    });
    assert.equal(update.method, 'put');
    assert.equal(update.body.kind, 'json');
    assert.equal(update.body.data.expected_version, 1);
    assert.equal(update.body.data.form_data.name, 'Grace');
});

test('a changed retry names the version the create wrote', () => {
    assert.deepEqual(changeOfCreated(RECORD_ID), {
        update_based_on: { record_id: RECORD_ID },
        expected_version: 1,
    });
});

test('makes a key without a global crypto, as in a native build', () => {
    const original = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
    Object.defineProperty(globalThis, 'crypto', { value: undefined, configurable: true });
    try {
        assert.match(startAttempt().key, UUID_V4);
    } finally {
        Object.defineProperty(globalThis, 'crypto', original);
    }
});

test('uses a new key after a success', () => {
    const first = startAttempt();
    const second = startAttempt();
    assert.match(first.key, UUID_V4);
    assert.match(second.key, UUID_V4);
    assert.notEqual(first.key, second.key);
    const one = buildSubmitRequest(createBody('Ada', first.key));
    const two = buildSubmitRequest(createBody('Grace', second.key));
    assert.notEqual(one.body.data.submission_key, two.body.data.submission_key);
});
