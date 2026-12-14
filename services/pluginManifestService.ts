/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Live plugin manifest for the mobile binary's version-drift check.
 * Rule 1.4c: network only through services/.
 */

import { getApiClient } from '@/services/apiClient';

export interface IPluginManifestEntry {
    id?: string;
    pluginId?: string;
    name?: string;
    version: string;
    enabled: boolean;
}

export interface IPluginManifestResponse {
    plugins: IPluginManifestEntry[];
}

/** GET /cms-api/v1/plugins/manifest — enabled plugins and their host versions. */
export async function fetchPluginManifest(): Promise<IPluginManifestResponse> {
    const client = getApiClient();
    const res = await client.get<{ data?: IPluginManifestResponse }>('/cms-api/v1/plugins/manifest');
    return res.data?.data ?? { plugins: [] };
}
