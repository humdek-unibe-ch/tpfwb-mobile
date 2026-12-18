/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * P3: getApiClient callers moved into services/; deep links and plugin host
 * no longer import from components/.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const read = (path) => readFileSync(join(here, '../..', path), 'utf8');

test('fetchPluginManifest uses getApiClient on /cms-api/v1/plugins/manifest', () => {
    const source = read('services/pluginManifestService.ts');
    assert.match(source, /getApiClient\s*\(/);
    assert.match(source, /['"]\/cms-api\/v1\/plugins\/manifest['"]/);
    assert.doesNotMatch(read('components/plugin-runtime/usePluginVersionWarnings.ts'), /getApiClient/);
    assert.match(
        read('components/plugin-runtime/usePluginVersionWarnings.ts'),
        /fetchPluginManifest/,
    );
});

test('fetchSyncBootstrap uses getApiClient on ENDPOINTS.AUTH.EVENTS', () => {
    const source = read('services/syncEventsService.ts');
    assert.match(source, /getApiClient\s*\(/);
    assert.match(source, /ENDPOINTS\.AUTH\.EVENTS/);
    assert.match(source, /transport === 'cookie'/);
    assert.doesNotMatch(read('hooks/useAclEventStream.ts'), /getApiClient/);
    assert.match(read('hooks/useAclEventStream.ts'), /fetchSyncBootstrap/);
});

test('registerDevice lives in services/devicesService and posts /auth/devices', () => {
    const source = read('services/devicesService.ts');
    assert.match(source, /getApiClient\s*\(/);
    assert.match(source, /DEVICE_ROUTES\.register/);
    assert.match(read('services/devicesRequests.ts'), /ENDPOINTS\.AUTH\.DEVICES/);
    assert.match(read('providers/NativeBootstrap.tsx'), /from '@\/services\/devicesService'/);
});

test('deepLinks and pluginHostServices import navigation from services/, not components/', () => {
    const deepLinks = read('native/deepLinks.ts');
    assert.match(deepLinks, /from '@\/services\/navigationUtils'/);
    assert.match(deepLinks, /from '@\/services\/pageNavigation'/);
    assert.doesNotMatch(deepLinks, /from '@\/components\//);
    assert.match(deepLinks, /navigateToResolvedPath\(plan\.path/);

    const host = read('services/pluginHostServices.ts');
    assert.match(host, /from '@\/services\/pageNavigation'/);
    assert.doesNotMatch(host, /from '@\/components\//);
    assert.match(host, /navigateToPage\(target\)/);
});

test('eslint.config.js has no F576 exception blocks', () => {
    const source = read('eslint.config.js');
    assert.doesNotMatch(source, /F576/);
});
