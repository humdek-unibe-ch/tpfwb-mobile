/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Shared mobile request headers for the version check (F424).
 *
 * Every outbound backend call that advertises `X-Client-Type: mobile` must
 * also send `X-Client-Version` with the JS release from `package.json`. One
 * helper builds both so a call site cannot forget the version. The value is
 * bundled with the JS so an over-the-air update changes it.
 */

import {
    CLIENT_TYPE_MOBILE,
    HEADER_CLIENT_TYPE,
    HEADER_CLIENT_VERSION,
} from '@tpfwb/shared';

import packageJson from '../package.json';

/** JS release version carried by this bundle (`package.json` `version`). */
export const APP_RELEASE_VERSION: string = packageJson.version;

/** Headers every mobile backend request must carry. */
export function buildMobileClientHeaders(): Record<string, string> {
    return {
        [HEADER_CLIENT_TYPE]: CLIENT_TYPE_MOBILE,
        [HEADER_CLIENT_VERSION]: APP_RELEASE_VERSION,
    };
}
