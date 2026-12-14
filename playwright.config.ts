/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
import { defineConfig, devices } from '@playwright/test';

import { mobileBaseUrl, serverStorageState } from './e2e/web/utils/stack';
import { SHOT_SIZES } from './e2e/web/utils/shots';

/**
 * Playwright config for the mobile app's web build (React Native Web), the quick screen proof of a
 * worker's task: `npm run test:dev -- e2e/web/<spec>.spec.ts` (`scripts/test-dev.mjs`).
 *
 * It runs against the kept-alive QA stack of `tpfwb-frontend` (`npm run e2e:up`); the launcher
 * passes the app's address and the stack's backend as environment variables and never resets anything.
 * Chromium only, at phone size. Native-only behaviour (camera, push, secure storage, a plugin's WebView)
 * is not proven here; see `docs/developer/web-e2e.md`. The Maestro flows of `e2e/golden/` are separate.
 */
const storageState = serverStorageState();

export default defineConfig({
    testDir: './e2e/web',
    testMatch: '**/*.spec.ts',
    outputDir: './test-results',
    fullyParallel: true,
    forbidOnly: !!process.env.CI,
    retries: 0,
    timeout: 60_000,
    expect: { timeout: 10_000 },
    reporter: [['list']],
    use: {
        ...devices['Desktop Chrome'],
        baseURL: mobileBaseUrl(),
        viewport: SHOT_SIZES.phone,
        ...(storageState ? { storageState } : {}),
        trace: 'off',
        screenshot: 'only-on-failure',
    },
    projects: [{ name: 'chromium' }],
});
