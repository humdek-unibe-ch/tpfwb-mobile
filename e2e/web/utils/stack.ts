/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Where the mobile web specs find their app and their backend, and who they sign in as.
 *
 * `npm run test:dev` (`scripts/test-dev.mjs`) reads the state file of the kept-alive QA stack
 * (`npm run e2e:up` in `tpfwb-frontend`), starts the app's web build and hands the values to
 * Playwright as environment variables. Nothing here is typed by hand into a spec, and no password is
 * written to a file: the QA persona credentials come from the environment, whose defaults the launcher
 * takes from the frontend harness (`tpfwb-frontend/scripts/e2e-stack-shared.mjs`, `QA_DEFAULTS`).
 *
 * Docs: `docs/developer/web-e2e.md`.
 */

/** Key under which the app keeps the chosen backend in `localStorage` on the web (`constants/secureStore.ts`). */
export const SERVER_URL_STORAGE_KEY = 'tpfwb.server_url';

/**
 * Key of the dev flags (`stores/devModeStore.ts`). The dev build draws the app inside a phone bezel unless
 * `deviceFrameEnabled` is false; the specs switch it off so the app fills the 375 × 812 window, as on a phone.
 */
export const DEV_MODE_STORAGE_KEY = 'tpfwb.dev_mode';

/** The origin the mobile web app is served on. */
export function mobileBaseUrl(): string {
    return process.env.TPFWB_E2E_MOBILE_URL ?? 'http://localhost:8190';
}

/** The backend of the QA stack, or `null` when the specs run without `test:dev`. */
export function backendUrl(): string | null {
    const value = process.env.TPFWB_E2E_BACKEND_URL;
    return value ? value : null;
}

/**
 * Browser storage that selects the QA backend and switches the phone bezel off before the app boots, so
 * the server picker never shows and no manual step is needed. `null` when no backend is known.
 */
export function serverStorageState(): {
    cookies: [];
    origins: { origin: string; localStorage: { name: string; value: string }[] }[];
} | null {
    const backend = backendUrl();
    if (!backend) return null;
    return {
        cookies: [],
        origins: [
            {
                origin: new URL(mobileBaseUrl()).origin,
                localStorage: [
                    { name: SERVER_URL_STORAGE_KEY, value: backend },
                    { name: DEV_MODE_STORAGE_KEY, value: JSON.stringify({ deviceFrameEnabled: false }) },
                ],
            },
        ],
    };
}

export interface IQaCreds {
    email: string;
    password: string;
}

/**
 * What a journey that signs in needs: the QA backend and the `qa.user` credentials. Throws an error that
 * says what is missing and how to supply it, so a run without them fails loudly instead of skipping.
 */
export function requireSignInPreconditions(): { backend: string; creds: IQaCreds } {
    const backend = backendUrl();
    const creds = qaUserCreds();
    const missing: string[] = [];
    if (!backend) missing.push('TPFWB_E2E_BACKEND_URL (the QA stack\'s backend)');
    if (!creds) missing.push('QA_USER_EMAIL and QA_USER_PASSWORD (the qa.user persona)');
    if (!backend || !creds) {
        throw new Error(
            `This sign-in journey cannot run: ${missing.join(' and ')} ${missing.length > 1 ? 'are' : 'is'} not set. `
                + 'Run it through `npm run test:dev -- <spec>` with the QA stack up (`npm run e2e:up` in tpfwb-frontend), '
                + 'which supplies them, or export them yourself.',
        );
    }
    return { backend, creds };
}

/** The seeded QA persona `qa.user` (backend `QaBaselineFixture`); `null` when the environment names no password. */
export function qaUserCreds(): IQaCreds | null {
    const email = process.env.QA_USER_EMAIL;
    const password = process.env.QA_USER_PASSWORD;
    return email && password ? { email, password } : null;
}
