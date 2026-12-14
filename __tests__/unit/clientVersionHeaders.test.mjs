/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * P3-A1 / P3-A2: every mobile request carries X-Client-Version with the
 * package.json release, and app.config.ts has one home for that version.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    CLIENT_TYPE_MOBILE,
    HEADER_CLIENT_TYPE,
    HEADER_CLIENT_VERSION,
} from '@tpfwb/shared';

import {
    APP_RELEASE_VERSION,
    buildMobileClientHeaders,
} from '../../services/clientHeaders.ts';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '../..');
const require = createRequire(import.meta.url);
const packageJson = require('../../package.json');

const read = (rel) => readFileSync(join(root, rel), 'utf8');

const HEADER_CALL_SITES = [
    'services/apiClient.ts',
    'services/authService.ts',
    'services/tokenRefreshService.ts',
    'services/serverSelectionService.ts',
    'services/mobilePreviewSession.ts',
    'services/navigationService.ts',
];

test('buildMobileClientHeaders sends the package.json version (P3-A1)', () => {
    assert.equal(APP_RELEASE_VERSION, packageJson.version);
    assert.deepEqual(buildMobileClientHeaders(), {
        [HEADER_CLIENT_TYPE]: CLIENT_TYPE_MOBILE,
        [HEADER_CLIENT_VERSION]: packageJson.version,
    });
});

test('every listed mobile header call site uses buildMobileClientHeaders (P3-A1)', () => {
    for (const rel of HEADER_CALL_SITES) {
        const source = read(rel);
        assert.match(
            source,
            /buildMobileClientHeaders\s*\(/,
            `${rel} must call buildMobileClientHeaders()`
        );
    }
    // Direct CLIENT_TYPE_MOBILE pairing belongs only in the helper itself.
    const helper = read('services/clientHeaders.ts');
    assert.match(helper, /\[HEADER_CLIENT_TYPE\]:\s*CLIENT_TYPE_MOBILE/);
});

test('no stray X-Client-Type literals remain outside the helper and navigation override (P3-A1)', () => {
    const navigation = read('services/navigationService.ts');
    assert.match(navigation, /buildMobileClientHeaders\s*\(/);
    assert.match(navigation, /HEADER_CLIENT_TYPE/);

    for (const rel of [
        'services/apiClient.ts',
        'services/authService.ts',
        'services/tokenRefreshService.ts',
        'services/serverSelectionService.ts',
        'services/mobilePreviewSession.ts',
    ]) {
        const source = read(rel);
        assert.doesNotMatch(
            source,
            /['"]X-Client-Type['"]/,
            `${rel} must not hardcode X-Client-Type`
        );
    }
});

test('app.config.ts takes version from package.json and uses fingerprint (P3-A2)', () => {
    const source = read('app.config.ts');
    assert.match(source, /from ['"]\.\/package\.json['"]/);
    assert.match(source, /version:\s*packageJson\.version/);
    assert.match(source, /runtimeVersion:\s*\{\s*policy:\s*['"]fingerprint['"]\s*\}/);
    assert.doesNotMatch(source, /0\.1\.1/);
    assert.equal(source.includes("version: '0.1.1'"), false);
});
