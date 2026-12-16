/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Live plugin manifest for the mobile binary's version-drift check.
 * Rule 1.4c: network only through services/.
 */

import type { IPublicPluginManifest } from '@tpfwb/shared';

import { getApiClient } from '@/services/apiClient';

/** GET /cms-api/v1/plugins/manifest — enabled plugins and their host versions. */
export async function fetchPluginManifest(): Promise<IPublicPluginManifest> {
    const client = getApiClient();
    const res = await client.get<{ data?: IPublicPluginManifest }>('/cms-api/v1/plugins/manifest');
    return res.data?.data ?? { plugins: [] };
}
