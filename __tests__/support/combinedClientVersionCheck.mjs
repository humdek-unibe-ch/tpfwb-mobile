/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * P3-A6 combined check against a running P2 backend on localhost:8000.
 * Run once; not part of the default npm test suite.
 */
import assert from 'node:assert/strict';
import axios from 'axios';
import { getClientUpdateRequired, HEADER_CLIENT_TYPE, HEADER_CLIENT_VERSION } from '@tpfwb/shared';

import { APP_RELEASE_VERSION, buildMobileClientHeaders } from '../../services/clientHeaders.ts';

const BASE = process.env.TPFWB_BACKEND_URL ?? 'http://localhost:8000';

async function main() {
    const headers = buildMobileClientHeaders();
    assert.equal(headers[HEADER_CLIENT_VERSION], APP_RELEASE_VERSION);

    const ok = await axios.get(`${BASE}/cms-api/v1/languages`, {
        headers: { Accept: 'application/json', ...headers },
        validateStatus: () => true,
    });
    console.info('with app version', APP_RELEASE_VERSION, '→', ok.status);
    assert.equal(ok.status, 200, `expected 200 for app version, got ${ok.status}: ${JSON.stringify(ok.data)}`);

    const blocked = await axios.get(`${BASE}/cms-api/v1/languages`, {
        headers: {
            Accept: 'application/json',
            [HEADER_CLIENT_TYPE]: headers[HEADER_CLIENT_TYPE],
            [HEADER_CLIENT_VERSION]: '0.0.1',
        },
        validateStatus: () => true,
    });
    console.info('with version 0.0.1 →', blocked.status, blocked.data?.error);
    assert.equal(blocked.status, 426);
    const info = getClientUpdateRequired({ response: { status: blocked.status, data: blocked.data } });
    assert.ok(info, 'getClientUpdateRequired must accept the 426 body');
    assert.equal(typeof info.texts?.update_required_title, 'string');
    assert.equal(typeof info.texts?.update_required_text, 'string');
    assert.equal(typeof info.texts?.update_required_checking, 'string');
    assert.equal(typeof info.texts?.update_required_store_button, 'string');
    assert.equal(typeof info.texts?.update_required_try_again_button, 'string');
    assert.equal(typeof info.texts?.update_available_title, 'string');
    assert.equal(typeof info.texts?.update_available_text, 'string');
    assert.equal(typeof info.texts?.update_available_store_button, 'string');
    assert.equal(typeof info.texts?.update_available_dismiss_button, 'string');
    console.info(
        'getClientUpdateRequired ok:',
        info.minimum_version,
        info.texts.update_required_title,
        info.texts.update_required_text
    );
    console.info('P3-A6 / F1-P3-A5 combined check passed');
}

main().catch((e) => {
    console.error(e);
    process.exit(1);
});
